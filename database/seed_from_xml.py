import os
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
import pymysql
import random

# ==============================
# Config
# ==============================
DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "user": os.getenv("DB_USER", "auction_user"),
    "password": os.getenv("DB_PASS", "auction123"),
    "database": os.getenv("DB_NAME", "auction_db"),
    "charset": "utf8mb4",
    "autocommit": False,
    "cursorclass": pymysql.cursors.Cursor,
}
XML_FOLDER = os.getenv("XML_FOLDER", "xml_files")

# ==============================
# Helpers (dates/formatting)
# ==============================
YEAR = 2025
YEAR_START = datetime(YEAR, 1, 1, 0, 0, 0)
YEAR_END = datetime(YEAR, 12, 31, 23, 59, 59)
ENDS_NOT_BEFORE = datetime(2025, 10, 11, 0, 0, 0)

def rand_dt_between(a: datetime, b: datetime) -> datetime:
    if a > b:
        a, b = b, a
    seconds = int((b - a).total_seconds())
    if seconds < 1:
        return a
    return a + timedelta(seconds=random.randint(0, seconds))

def log(*args):
    print(*args, flush=True)

def parse_xml_datetime(dt_str: str):
    if not dt_str:
        return None
    try:
        return datetime.strptime(dt_str, "%b-%d-%y %H:%M:%S")
    except Exception as e:
        log("⚠️ Date conversion error:", dt_str, "→", e)
        return None

def parse_money(m):
    if m is None:
        return None
    return m.replace("$", "").replace(",", "").strip()

def to_float_or_none(v):
    try:
        return float(v) if v not in (None, "") else None
    except Exception:
        return None

def to_int_or_none(v):
    try:
        return int(v) if v not in (None, "") else None
    except Exception:
        return None

# ==============================
# DB helpers
# ==============================
def get_connection():
    return pymysql.connect(**DB_CONFIG)

def safe_insert_or_update_user(cur, username, role, loc_id=None, feedback_score=None, set_only_if_null=True):
    """
    Creates a user if not present. Upgrades role if the new one is higher.
    Location: same logic as before (see set_only_if_null).
    Feedback (XML Rating): if provided, sets to max(existing, new).
    """
    if not username:
        return None

    # Create user if not present (feedback_score will be set with UPDATE to cover pre-existing users)
    cur.execute("""
        INSERT IGNORE INTO users (
            username, password_hash, email, first_name, last_name,
            phone, afm, role, approved
        ) VALUES (%s, '', NULL, NULL, NULL, NULL, NULL, %s, 1)
    """, (username, role))

    # Read current user state
    cur.execute("SELECT id, role, location_id, feedback_score FROM users WHERE username=%s", (username,))
    row = cur.fetchone()
    if not row:
        return None
    uid, existing_role, existing_loc, existing_feedback = row

    # Upgrade role if needed
    priority = {"admin":3, "seller":2, "bidder":1, "visitor":0}
    if priority.get(role,0) > priority.get(existing_role,0):
        cur.execute("UPDATE users SET role=%s WHERE id=%s", (role, uid))

    # Set location if requested
    if loc_id is not None:
        if set_only_if_null:
            if existing_loc is None:
                cur.execute("UPDATE users SET location_id=%s WHERE id=%s", (loc_id, uid))
        else:
            if existing_loc != loc_id:
                cur.execute("UPDATE users SET location_id=%s WHERE id=%s", (loc_id, uid))

    # Set/upgrade feedback_score (Rating from XML)
    if feedback_score is not None:
        cur.execute(
            "UPDATE users SET feedback_score = GREATEST(COALESCE(feedback_score,0), %s) WHERE id=%s",
            (feedback_score, uid)
        )

    return uid

def _normalize_location_inputs(country, city, address, lat, lon):
    ctry = (country or "").strip()
    cty  = (city or "").strip()
    addr = (address or "").strip()
    if addr == "":
        addr = cty  # If address is empty, use city
    lat_v = to_float_or_none(lat)
    lon_v = to_float_or_none(lon)
    return ctry, cty, addr, lat_v, lon_v

def get_or_create_location(cur, country, city, address, lat, lon):
    ctry, cty, addr, lat_v, lon_v = _normalize_location_inputs(country, city, address, lat, lon)

    if cty == "" and addr == "":
        return None  # No location info

    cur.execute("""
        SELECT id FROM locations
        WHERE country = %s AND city = %s AND address = %s
          AND ((latitude IS NULL AND %s IS NULL) OR (latitude <=> %s))
          AND ((longitude IS NULL AND %s IS NULL) OR (longitude <=> %s))
        LIMIT 1
    """, (ctry, cty, addr, lat_v, lat_v, lon_v, lon_v))
    row = cur.fetchone()
    if row:
        return row[0]

    cur.execute("""
        INSERT INTO locations (country, city, address, latitude, longitude)
        VALUES (%s, %s, %s, %s, %s)
    """, (ctry, cty, addr, lat_v, lon_v))
    return cur.lastrowid

def get_or_create_category(cur, name):
    if not name:
        return None
    name = name.strip()
    if not name:
        return None
    cur.execute("INSERT IGNORE INTO categories (name) VALUES (%s)", (name,))
    cur.execute("SELECT id FROM categories WHERE name=%s", (name,))
    row = cur.fetchone()
    return row[0] if row else None

# ==============================
# Main importer
# ==============================
def import_xml_folder():
    if not os.path.exists(XML_FOLDER):
        log("❌ XML folder not found:", XML_FOLDER)
        sys.exit(1)

    conn = get_connection()
    cur = conn.cursor()

    totals = {"files":0, "items":0, "auctions":0, "bids":0, "categories":0, "links":0, "skipped":0}  # Track import stats
    log("🔗 Connected to database... OK")

    for filename in sorted(os.listdir(XML_FOLDER)):
        if not filename.lower().endswith(".xml"):
            continue
        totals["files"] += 1
        path = os.path.join(XML_FOLDER, filename)
        log(f"📂 Processing file: {filename}")
        try:
            tree = ET.parse(path)
            root = tree.getroot()
        except Exception as e:
            log(f"❌ Failed to parse {filename}: {e}")
            continue

        for item in root.findall("Item"):
            totals["items"] += 1
            try:
                external_item_id = item.attrib.get("ItemID")
                title = item.findtext("Name")
                description = item.findtext("Description")

                currently = parse_money(item.findtext("Currently"))
                buy_price = parse_money(item.findtext("Buy_Price"))
                first_bid = parse_money(item.findtext("First_Bid"))
                number_of_bids = item.findtext("Number_of_Bids") or "0"

                started = parse_xml_datetime(item.findtext("Started"))
                ends = parse_xml_datetime(item.findtext("Ends"))
                if not started or not ends:
                    totals["skipped"] += 1
                    continue

                # --- Move auction dates to 2025 ---
                orig_duration = ends - started
                if orig_duration.total_seconds() <= 0:
                    orig_duration = timedelta(days=7)

                new_started_dt = rand_dt_between(YEAR_START, YEAR_END - timedelta(days=1))

                min_days = max(1, int(orig_duration.total_seconds() // 86400) or 1)
                max_days = max(min_days + 1, min_days * 6)
                duration_days = random.randint(min_days, max_days)
                duration = timedelta(days=duration_days, seconds=random.randint(0, 86399))

                tentative_end = new_started_dt + duration

                if tentative_end < ENDS_NOT_BEFORE:
                    new_ends_dt = ENDS_NOT_BEFORE + timedelta(days=random.randint(0, 60),
                                                              seconds=random.randint(0, 86399))
                    new_started_dt = new_ends_dt - duration
                else:
                    new_ends_dt = tentative_end

                if new_ends_dt > YEAR_END:
                    new_ends_dt = YEAR_END
                    if new_started_dt >= new_ends_dt:
                        new_started_dt = new_ends_dt - duration
                        if new_started_dt < YEAR_START:
                            new_started_dt = YEAR_START

                started_str = new_started_dt.strftime("%Y-%m-%d %H:%M:%S")
                ends_str    = new_ends_dt.strftime("%Y-%m-%d %H:%M:%S")

                # ---- Auction Location (required for auctions) ----
                item_loc_elem = item.find("Location")
                item_city = (item_loc_elem.text or "").strip() if item_loc_elem is not None else ""
                item_lat = item_loc_elem.attrib.get("Latitude") if item_loc_elem is not None else None
                item_lon = item_loc_elem.attrib.get("Longitude") if item_loc_elem is not None else None
                item_country = (item.findtext("Country") or "").strip()
                item_address = item_city

                auction_loc_id = get_or_create_location(cur, item_country, item_city, item_address, item_lat, item_lon)
                if auction_loc_id is None:
                    totals["skipped"] += 1
                    continue

                # ---- Seller (with feedback_score from Rating attribute) ----
                seller = item.find("Seller")
                seller_username = seller.attrib.get("UserID") if seller is not None else None
                seller_rating = to_int_or_none(seller.attrib.get("Rating")) if seller is not None else None
                if not seller_username:
                    totals["skipped"] += 1
                    continue
                seller_id = safe_insert_or_update_user(
                    cur, seller_username, "seller", loc_id=None, feedback_score=seller_rating
                )

                current_price = currently if currently not in (None, "",) else first_bid

                # ---- Insert or update auction ----
                cur.execute("""
                    INSERT INTO auctions (
                        external_item_id, title, description, current_price, buy_price,
                        first_bid, number_of_bids, started, ends, seller_id, location_id
                    ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                    ON DUPLICATE KEY UPDATE
                        title=VALUES(title),
                        description=VALUES(description),
                        current_price=VALUES(current_price),
                        buy_price=VALUES(buy_price),
                        first_bid=VALUES(first_bid),
                        number_of_bids=VALUES(number_of_bids),
                        started=VALUES(started),
                        ends=VALUES(ends),
                        seller_id=VALUES(seller_id),
                        location_id=VALUES(location_id)
                """, (
                    external_item_id, title, description, current_price, buy_price,
                    first_bid, number_of_bids, started_str, ends_str, seller_id, auction_loc_id
                ))

                if cur.lastrowid:
                    auction_id = cur.lastrowid
                    totals["auctions"] += 1
                else:
                    cur.execute("SELECT id FROM auctions WHERE external_item_id=%s", (external_item_id,))
                    auction_id = cur.fetchone()[0]

                # ---- Categories ----
                for cat in item.findall("Category"):
                    cat_name = (cat.text or "").strip()
                    if not cat_name:
                        continue
                    cat_id = get_or_create_category(cur, cat_name)
                    if cat_id:
                        cur.execute("""
                            INSERT IGNORE INTO auction_categories (auction_id, category_id)
                            VALUES (%s, %s)
                        """, (auction_id, cat_id))
                        totals["links"] += cur.rowcount

                # ---- Bids / Bidders (with feedback_score from Rating attribute) ----
                bids_elem = item.find("Bids")
                if bids_elem is not None:
                    for bid in bids_elem.findall("Bid"):
                        bidder = bid.find("Bidder")
                        if bidder is None:
                            continue

                        bidder_username = bidder.attrib.get("UserID")
                        bidder_rating = to_int_or_none(bidder.attrib.get("Rating"))
                        if not bidder_username:
                            continue

                        # If bidder has their own location info, assign it
                        b_loc_elem = bidder.find("Location")
                        b_city_raw = (b_loc_elem.text if b_loc_elem is not None else None)
                        b_city = (b_city_raw or "").strip() if b_city_raw is not None else ""
                        b_country = (bidder.findtext("Country") or "").strip()

                        b_loc_id = None
                        if b_city != "" or b_country != "":
                            b_loc_id = get_or_create_location(cur, b_country, b_city, b_city, None, None)

                        # Set location for bidder ONLY if we have loc_id AND user does not already have a location
                        bidder_id = safe_insert_or_update_user(
                            cur, bidder_username, "bidder",
                            loc_id=b_loc_id, feedback_score=bidder_rating, set_only_if_null=True
                        )

                        # Adjust bid timestamp to new auction window
                        time_dt = parse_xml_datetime(bid.findtext("Time"))
                        amount_val = parse_money(bid.findtext("Amount"))
                        if not time_dt or amount_val in (None, "",):
                            continue

                        orig_total = (ends - started).total_seconds()
                        rel = 0.0
                        if orig_total > 0:
                            rel = (time_dt - started).total_seconds() / orig_total
                            rel = max(0.0, min(1.0, rel))

                        new_window = (new_ends_dt - new_started_dt).total_seconds()
                        new_time_dt = new_started_dt + timedelta(seconds=int(rel * new_window))
                        time_str = new_time_dt.strftime("%Y-%m-%d %H:%M:%S")

                        cur.execute("""
                            INSERT INTO bids (auction_id, bidder_id, time, amount)
                            VALUES (%s, %s, %s, %s)
                        """, (auction_id, bidder_id, time_str, amount_val))
                        totals["bids"] += 1

            except Exception as e:
                conn.rollback()
                log(f"⚠️ Error writing item {item.attrib.get('ItemID')}: ({getattr(e, 'args', [''])[0]}) {e}")
                conn.begin()

        conn.commit()
        log(f"✅ Finished file {filename}.")

    # Stats
    cur.execute("SELECT COUNT(*) FROM users")
    log("👤 Users:", cur.fetchone()[0])
    cur.execute("SELECT COUNT(*) FROM auctions")
    log("📦 Auctions:", cur.fetchone()[0])
    cur.execute("SELECT COUNT(*) FROM bids")
    log("💰 Bids:", cur.fetchone()[0])
    try:
        cur.close()
        conn.close()
    except Exception:
        pass

if __name__ == "__main__":
    log("🔁 Starting XML import from folder:", XML_FOLDER)
    import_xml_folder()
