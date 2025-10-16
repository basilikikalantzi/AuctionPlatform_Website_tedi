#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
generate_views.py
-----------------
Generate realistic synthetic data for the `views` table of the e-auction DB.
- Works independently from your XML importer.
- Uses existing users/auctions/bids to create plausible browsing histories.
- Two generators:
  A) Bid-driven views (1–3 views per bid before the bid time, plus optional similar-auction peeks).
  B) Random browsing sessions for a subset of users.
Tune behavior with environment variables (see CONFIG below).

Requirements:
    pip install pymysql

Run:
    export DB_HOST=localhost DB_USER=auction_user DB_PASS=auction123 DB_NAME=auction_db
    python3 generate_views.py
"""
import os
import sys
import math
import random
from datetime import datetime, timedelta
import pymysql
from collections import defaultdict, Counter

# ---------------------------
# CONFIG (override via env)
# ---------------------------
SEED = int(os.getenv("SEED", "42"))

# A) Bid-driven
ENABLE_BID_VIEWS = os.getenv("ENABLE_BID_VIEWS", "1") == "1"
VIEWS_PER_BID_MIN = int(os.getenv("VIEWS_PER_BID_MIN", "1"))
VIEWS_PER_BID_MAX = int(os.getenv("VIEWS_PER_BID_MAX", "3"))
OTHER_SAME_CAT_MIN = int(os.getenv("OTHER_SAME_CAT_MIN", "0"))
OTHER_SAME_CAT_MAX = int(os.getenv("OTHER_SAME_CAT_MAX", "2"))

# B) Random sessions
ENABLE_RANDOM_SESSIONS = os.getenv("ENABLE_RANDOM_SESSIONS", "1") == "1"
SESSION_USERS_FRACTION = float(os.getenv("SESSION_USERS_FRACTION", "0.40"))  # ~40% users
SESSIONS_PER_USER_MIN = int(os.getenv("SESSIONS_PER_USER_MIN", "1"))
SESSIONS_PER_USER_MAX = int(os.getenv("SESSIONS_PER_USER_MAX", "4"))
SESSION_VIEWS_MIN = int(os.getenv("SESSION_VIEWS_MIN", "2"))
SESSION_VIEWS_MAX = int(os.getenv("SESSION_VIEWS_MAX", "8"))

# General
DEBOUNCE_MINUTES = int(os.getenv("DEBOUNCE_MINUTES", "20"))  # min spacing between two views by same user on same auction
BATCH_SIZE = int(os.getenv("BATCH_SIZE", "5000"))
DRY_RUN = os.getenv("DRY_RUN", "0") == "1"

DB = dict(
    host=os.getenv("DB_HOST", "localhost"),
    user=os.getenv("DB_USER", "auction_user"),
    password=os.getenv("DB_PASS", "auction123"),
    database=os.getenv("DB_NAME", "auction_db"),
    charset="utf8mb4",
    cursorclass=pymysql.cursors.DictCursor,
    autocommit=False,
)

random.seed(SEED)

def log(*a):
    print(*a, flush=True)

def db_conn():
    return pymysql.connect(**DB)

# ---------------------------
# Load data
# ---------------------------
def load_users(cur):
    cur.execute("SELECT id, role FROM users WHERE role <> 'admin'")
    return cur.fetchall()

def load_auctions(cur):
    cur.execute("""
        SELECT id, seller_id, started, ends
        FROM auctions
    """)
    auctions = {}
    for r in cur.fetchall():
        auctions[r["id"]] = {
            "seller_id": r["seller_id"],
            "started": r["started"],
            "ends": r["ends"],
            "cats": set(),
        }
    # categories
    cur.execute("SELECT auction_id, category_id FROM auction_categories")
    for r in cur.fetchall():
        aid = r["auction_id"]
        cid = r["category_id"]
        if aid in auctions:
            auctions[aid]["cats"].add(cid)
    return auctions

def load_bids(cur):
    cur.execute("""
        SELECT auction_id, bidder_id, time
        FROM bids
        ORDER BY time ASC
    """)
    return cur.fetchall()

# ---------------------------
# Helpers
# ---------------------------
def clamp_time(t, start, end):
    if t < start: return start
    if t > end: return end
    return t

def random_time_between(a, b):
    if a >= b: return a
    delta = int((b - a).total_seconds())
    return a + timedelta(seconds=random.randint(0, max(delta, 1)))

def auction_active_at(auction, t):
    return auction["started"] <= t <= auction["ends"]

def choose_similar_auctions(auctions, target_id, k=2):
    base = auctions[target_id]
    # collect candidates sharing at least one category and overlapping time window
    cats = base["cats"]
    if not cats:
        return []
    # naive scan is fine for moderate data
    cands = []
    for aid, a in auctions.items():
        if aid == target_id: continue
        if not (a["cats"] & cats): continue
        # time overlap check (loose)
        if (a["started"] <= base["ends"]) and (base["started"] <= a["ends"]):
            cands.append(aid)
    random.shuffle(cands)
    return cands[:k]

def insert_batch(cur, rows):
    if not rows:
        return 0
    # rows: list of (user_id, auction_id, viewed_at)
    sql = "INSERT INTO views (user_id, auction_id, viewed_at) VALUES (%s, %s, %s)"
    cur.executemany(sql, rows)
    return len(rows)

# ---------------------------
# Generators
# ---------------------------
def gen_bid_driven_views(auctions, bids, cur):
    total = 0
    rows = []
    last_by_pair = {}  # (u,a) -> last view time for debounce
    for b in bids:
        aid = b["auction_id"]
        uid = b["bidder_id"]
        bid_t = b["time"]
        if aid not in auctions: 
            continue
        a = auctions[aid]
        # avoid nonsense: bidder viewing their own auction (rare)
        if a["seller_id"] == uid:
            continue
        # 1) same auction before bid
        vcount = random.randint(VIEWS_PER_BID_MIN, VIEWS_PER_BID_MAX)
        for _ in range(vcount):
            # 10' to 4h before bid
            vt = bid_t - timedelta(minutes=random.randint(10, 240), seconds=random.randint(0, 59))
            vt = clamp_time(vt, a["started"], bid_t - timedelta(seconds=30))
            # debounce
            key = (uid, aid)
            last = last_by_pair.get(key)
            if last and (vt - last).total_seconds() < DEBOUNCE_MINUTES * 60:
                vt = last - timedelta(minutes=DEBOUNCE_MINUTES)
                vt = clamp_time(vt, a["started"], bid_t - timedelta(seconds=30))
            rows.append((uid, aid, vt.strftime("%Y-%m-%d %H:%M:%S")))
            last_by_pair[key] = vt
            if len(rows) >= BATCH_SIZE:
                total += insert_batch(cur, rows); rows.clear()

        # 2) peeks to similar auctions
        other_k = random.randint(OTHER_SAME_CAT_MIN, OTHER_SAME_CAT_MAX)
        if other_k > 0:
            others = choose_similar_auctions(auctions, aid, k=other_k)
            for aid2 in others:
                a2 = auctions[aid2]
                # pick a time before bid, within a2 window
                vt2 = bid_t - timedelta(minutes=random.randint(20, 360))
                vt2 = clamp_time(vt2, a2["started"], min(a2["ends"], bid_t - timedelta(seconds=30)))
                rows.append((uid, aid2, vt2.strftime("%Y-%m-%d %H:%M:%S")))
                if len(rows) >= BATCH_SIZE:
                    total += insert_batch(cur, rows); rows.clear()

    total += insert_batch(cur, rows)
    return total

def gen_random_sessions(users, auctions, cur):
    total = 0
    rows = []
    # Build category -> auction list for sampling
    cat_to_auctions = defaultdict(list)
    for aid, a in auctions.items():
        for c in a["cats"]:
            cat_to_auctions[c].append(aid)
    if not cat_to_auctions:
        return 0
    # category popularity weights
    cat_weights = {c: len(v) for c, v in cat_to_auctions.items()}
    cats = list(cat_to_auctions.keys())
    weight_sum = sum(cat_weights.values())

    def weighted_choice():
        r = random.uniform(0, weight_sum)
        s = 0.0
        for c in cats:
            s += cat_weights[c]
            if r <= s:
                return c
        return cats[-1]

    # sample subset of users
    candidates = [u for u in users if u["role"] in ("visitor", "bidder", "seller")]
    random.shuffle(candidates)
    take_n = max(1, int(len(candidates) * SESSION_USERS_FRACTION))
    selected = candidates[:take_n]

    for u in selected:
        sessions = random.randint(SESSIONS_PER_USER_MIN, SESSIONS_PER_USER_MAX)
        for _ in range(sessions):
            cat = weighted_choice()
            auc_list = cat_to_auctions.get(cat, [])
            if not auc_list:
                continue
            views_in_session = random.randint(SESSION_VIEWS_MIN, SESSION_VIEWS_MAX)
            # pick distinct auctions for the session
            sample = random.sample(auc_list, k=min(views_in_session, len(auc_list)))
            for aid in sample:
                a = auctions[aid]
                if a["seller_id"] == u["id"]:
                    continue  # avoid self-views for session noise
                # random time within auction window
                vt = random_time_between(a["started"], a["ends"])
                rows.append((u["id"], aid, vt.strftime("%Y-%m-%d %H:%M:%S")))
                if len(rows) >= BATCH_SIZE:
                    total += insert_batch(cur, rows); rows.clear()

    total += insert_batch(cur, rows)
    return total

# ---------------------------
# Main
# ---------------------------
def main():
    log("🔗 Connecting to DB...")
    con = db_conn()
    try:
        cur = con.cursor()
        log("📥 Loading users/auctions/bids...")
        users = load_users(cur)
        auctions = load_auctions(cur)
        bids = load_bids(cur)
        log(f"   users={len(users)} auctions={len(auctions)} bids={len(bids)}")
        if not auctions or not users:
            log("❌ Not enough data to generate views."); return

        total_inserted = 0

        if ENABLE_BID_VIEWS and bids:
            log("🧩 Generating bid-driven views...")
            added = gen_bid_driven_views(auctions, bids, cur)
            total_inserted += added
            log(f"   +{added} rows (bid-driven)")

        if ENABLE_RANDOM_SESSIONS:
            log("🧩 Generating random browsing sessions...")
            added = gen_random_sessions(users, auctions, cur)
            total_inserted += added
            log(f"   +{added} rows (sessions)")

        if DRY_RUN:
            log(f"🔎 DRY_RUN: would insert {total_inserted} views. Rolling back.")
            con.rollback()
            return

        con.commit()
        log(f"✅ Done. Inserted {total_inserted} rows into `views`.")

        # quick stats
        cur.execute("SELECT COUNT(*) AS c FROM views")
        log("📊 views total:", cur.fetchone()["c"])
        cur.execute("""
            SELECT user_id, auction_id, COUNT(*) AS c
            FROM views
            GROUP BY user_id, auction_id
            ORDER BY c DESC LIMIT 10
        """)
        top = cur.fetchall()
        log("🏁 Top user–auction pairs by views:")
        for r in top:
            log(f"   user={r['user_id']} auction={r['auction_id']} views={r['c']}")
    finally:
        try:
            con.close()
        except Exception:
            pass

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("Interrupted.")
