#!/usr/bin/env python3
"""
Assigns a single temporary password to all users who do not have one, saving the bcrypt hash in the database.

IMPORTANT:
 - The plaintext DEFAULT_PASSWORD is hardcoded in this script on purpose.
 - Do NOT upload or store this script in a public repository.
 - Delete this script and the generated CSV file after use.

Dependencies:
    pip install mysql-connector-python bcrypt

How to run (example):
    DB_HOST=127.0.0.1 DB_USER=root DB_PASS=secret DB_NAME=auction_db DRY_RUN=1 python3 set_same_password_for_missing.py
    (DRY_RUN=1 => no updates will be made)

Customization:
    - Change DEFAULT_PASSWORD in the script (see below).
    - If you prefer, you can use the DEFAULT_TEMP environment variable instead of a static password.
"""

import os
# import sys
import csv
from datetime import datetime
import bcrypt
try:
    import mysql.connector as mysql
except Exception:
    print("Install dependency: pip install mysql-connector-python")
    raise


# ----------------- EDIT THIS SECTION -----------------
# This is the static password that will be set for ALL users missing a password.
# Example value — change it to your own before running.
DEFAULT_PASSWORD = "ChangeMe123!"   # <-- Change this as needed (plaintext is visible here)
# -----------------------------------------------------

# You can override DEFAULT_PASSWORD with the DEFAULT_TEMP environment variable if you prefer:
DEFAULT_PASSWORD = os.environ.get('DEFAULT_TEMP', DEFAULT_PASSWORD)

# DB connection settings from environment variables
DB_HOST = os.environ.get('DB_HOST', '127.0.0.1')
DB_USER = os.environ.get('DB_USER', 'root')
DB_PASS = os.environ.get('DB_PASS', '')
DB_NAME = os.environ.get('DB_NAME', 'auction_db')

# bcrypt cost (number of rounds)
SALT_ROUNDS = int(os.environ.get('SALT_ROUNDS', '12'))

# Dry run (no updates will be made if true)
DRY_RUN = os.environ.get('DRY_RUN', '0').lower() in ('1','true','yes')

# Where the CSV with temporary passwords will be saved
OUTPUT_DIR = os.getcwd()

# SQL condition for users with missing password
MISSING_CONDITION = "(password_hash IS NULL OR password_hash = '' OR password_hash IN ('NO-PASS','NULL','null'))"

def connect_db():
    try:
        return mysql.connect(host=DB_HOST, user=DB_USER, password=DB_PASS, database=DB_NAME)
    except Exception as e:
        print("ERROR: cannot connect to DB. Check DB_HOST, DB_USER, DB_PASS, DB_NAME.")
        raise

def main():
    print("SET SAME PASSWORD FOR MISSING USERS")
    print("DB:", DB_HOST, DB_NAME, "DRY_RUN:", DRY_RUN)
    print("DEFAULT_PASSWORD (visible in script):", DEFAULT_PASSWORD)

    conn = connect_db()
    cur = conn.cursor(dictionary=True)

    # Preview candidates
    preview_sql = f"SELECT id, username, email, password_hash FROM users WHERE {MISSING_CONDITION}"
    cur.execute(preview_sql)
    rows = cur.fetchall()
    print("Candidates count:", len(rows))
    if len(rows) == 0:
        print("No missing-password users found. Exiting.")
        cur.close()
        conn.close()
        return

    for r in rows[:50]:
        print(" -", r['id'], r.get('username'), r.get('email'))

    if not DRY_RUN:
        confirm = input(f"About to set the SAME password for {len(rows)} users. Type YES to continue: ")
        if confirm.strip() != "YES":
            print("Aborted by user.")
            cur.close()
            conn.close()
            return
    else:
        print("DRY_RUN is ON: no DB updates will be performed.")

    # Prepare CSV file
    ts = datetime.utcnow().strftime('%Y%m%dT%H%M%SZ')
    csv_path = os.path.join(OUTPUT_DIR, f"same-temp-passwords-{ts}.csv")
    csv_file = open(csv_path, 'w', newline='', encoding='utf-8')
    writer = csv.writer(csv_file)
    writer.writerow(['id','username','email','temp_password','action'])

    # Compute bcrypt hash ONCE (same hash for everyone is possible, but we generate a fresh hash here)
    # Note: Hash DEFAULT_PASSWORD once and reuse the same hash for all updates.
    hashed = bcrypt.hashpw(DEFAULT_PASSWORD.encode('utf-8'), bcrypt.gensalt(SALT_ROUNDS)).decode('utf-8')
    print("Generated bcrypt hash (first 60 chars):", hashed[:60])

    # For each candidate, update only if password is still missing
    for r in rows:
        uid = r['id']
        username = r.get('username') or ''
        email = r.get('email') or ''

        if not DRY_RUN:
            update_sql = f"UPDATE users SET password_hash = %s WHERE id = %s AND {MISSING_CONDITION}"
            cur.execute(update_sql, (hashed, uid))
            conn.commit()
            if cur.rowcount == 0:
                writer.writerow([uid, username, email, '', 'skipped - concurrent change'])
                print(f"Skipped id={uid} (password changed by another process)")
                continue
            else:
                writer.writerow([uid, username, email, DEFAULT_PASSWORD, 'updated'])
                print(f"Updated id={uid} username={username}")
        else:
            writer.writerow([uid, username, email, DEFAULT_PASSWORD, 'dry-run'])
            print(f"[DRY] would update id={uid} username={username}")

    csv_file.close()
    cur.close()
    conn.close()

    print("Done. CSV saved to:", csv_path)
    print("** SECURITY: delete the CSV and this script after use. **")

if __name__ == "__main__":
    main()
