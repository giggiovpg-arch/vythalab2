#!/usr/bin/env python3
"""Test suite for /api/achievements endpoint after legacy route removal."""
import os
import sys
import requests
import time
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}

MONGO_URL = os.environ.get("MONGO_URL")
DB_NAME = os.environ.get("DB_NAME", "test_database")
mc = MongoClient(MONGO_URL)
db = mc[DB_NAME]

PASS = 0
FAIL = 0
results = []

def assert_eq(label, actual, expected):
    global PASS, FAIL
    if actual == expected:
        PASS += 1
        results.append(f"  ✓ {label} == {expected!r}")
    else:
        FAIL += 1
        results.append(f"  ✗ {label}: expected {expected!r}, got {actual!r}")

def assert_true(label, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        results.append(f"  ✓ {label}{(' — ' + detail) if detail else ''}")
    else:
        FAIL += 1
        results.append(f"  ✗ {label}{(' — ' + detail) if detail else ''}")

def section(title):
    results.append("")
    results.append(f"=== {title} ===")


# ---------- Setup: ensure clean state ----------
section("SETUP")
db.users.update_one({"user_id": USER_ID}, {"$set": {"is_pro": False}, "$unset": {"pro_expiry_date": ""}}, upsert=False)
# Don't touch existing data — we want sparse data tolerance.
results.append(f"  · user_id={USER_ID}, is_pro forced false")


# ---------- Test 1: GET /api/achievements (free) ----------
section("TEST 1 — GET /api/achievements (free user)")
r = requests.get(f"{BASE}/achievements", headers=HEADERS, timeout=30)
assert_eq("HTTP status", r.status_code, 200)
assert_true("not 500", r.status_code != 500, f"status={r.status_code}")

if r.status_code == 200:
    data = r.json()
    assert_true("response is dict (not list)", isinstance(data, dict),
                f"type={type(data).__name__}")
    # Top-level keys
    for key in ["achievements", "categories", "total", "unlocked_count", "is_pro"]:
        assert_true(f"top-level key '{key}' present", key in data)

    achievements = data.get("achievements", [])
    categories = data.get("categories", [])
    total = data.get("total", 0)
    unlocked_count = data.get("unlocked_count", -1)
    is_pro = data.get("is_pro", None)

    assert_true("achievements is list", isinstance(achievements, list))
    assert_true("categories is list", isinstance(categories, list))
    assert_true("total is int", isinstance(total, int))
    assert_true(f"total >= 110 (got {total})", total >= 110)
    assert_true("unlocked_count is int", isinstance(unlocked_count, int))
    assert_true(f"unlocked_count >= 0 (got {unlocked_count})", unlocked_count >= 0)
    assert_eq("is_pro for free user", is_pro, False)

    # Categories shape
    assert_eq("categories length == 5", len(categories), 5)
    cat_ids = {c.get("id") for c in categories}
    expected_cats = {"treino", "nutricao", "corrida", "consistencia", "especiais"}
    assert_eq("categories ids set", cat_ids, expected_cats)

    # Achievement item shape
    if achievements:
        sample = achievements[0]
        for f in ["id", "name", "desc", "icon", "category", "trigger", "threshold",
                  "pro_only", "progress", "progress_ratio", "is_unlocked",
                  "is_pro_locked", "is_free_preview"]:
            assert_true(f"achievement item has field '{f}'", f in sample,
                        f"sample id={sample.get('id')}")

    # Specific IDs exist
    ids_set = {a.get("id") for a in achievements}
    for needed in ["w_first", "n_first", "r_first", "c_streak_3", "s_profile"]:
        assert_true(f"contains id '{needed}'", needed in ids_set)

    # save unlocked_count baseline for test 4
    free_unlocked_baseline = unlocked_count
    free_total = total
else:
    results.append(f"  raw body: {r.text[:500]}")
    free_unlocked_baseline = None
    free_total = None


# ---------- Test 2: category filter ----------
section("TEST 2 — GET /api/achievements?category=treino")
r2 = requests.get(f"{BASE}/achievements", headers=HEADERS, params={"category": "treino"}, timeout=30)
assert_eq("HTTP status", r2.status_code, 200)
if r2.status_code == 200:
    d2 = r2.json()
    items = d2.get("achievements", [])
    assert_true(f"items returned (count={len(items)})", len(items) > 0)
    bad = [a.get("id") for a in items if a.get("category") != "treino"]
    assert_eq(f"all items have category=treino (bad ids: {bad[:5]})", len(bad), 0)


# ---------- Test 3: trigger w_first via workout_session ----------
section("TEST 3 — Insert workout_session(completed=true) → w_first unlocks")
import uuid
from datetime import datetime, timezone

# Capture current w_first state
def get_ach(items, _id):
    for a in items:
        if a.get("id") == _id:
            return a
    return None

# Insert a completed workout session
session_doc = {
    "session_id": f"wsess_test_{uuid.uuid4().hex[:8]}",
    "user_id": USER_ID,
    "workout_name": "Achievement Trigger Test Workout",
    "type": "strength",
    "exercises": [],
    "completed": True,
    "completed_at": datetime.now(timezone.utc).isoformat(),
    "created_at": datetime.now(timezone.utc).isoformat(),
}
ins = db.workout_sessions.insert_one(session_doc)
inserted_id = ins.inserted_id

try:
    r3 = requests.get(f"{BASE}/achievements", headers=HEADERS, timeout=30)
    assert_eq("HTTP status (after insert)", r3.status_code, 200)
    if r3.status_code == 200:
        d3 = r3.json()
        items3 = d3.get("achievements", [])
        w_first = get_ach(items3, "w_first")
        assert_true("w_first found", w_first is not None)
        if w_first:
            assert_eq("w_first.is_unlocked", w_first.get("is_unlocked"), True)
            assert_true(f"w_first.progress >= 1 (got {w_first.get('progress')})",
                        (w_first.get("progress") or 0) >= 1)
            assert_eq("w_first.progress_ratio", w_first.get("progress_ratio"), 1.0)
        if free_unlocked_baseline is not None:
            new_count = d3.get("unlocked_count", -1)
            assert_true(
                f"unlocked_count incremented ({free_unlocked_baseline} → {new_count})",
                new_count > free_unlocked_baseline,
            )
finally:
    db.workout_sessions.delete_one({"_id": inserted_id})


# ---------- Test 4: pro_only gating ----------
section("TEST 4 — Pro-only is_pro_locked toggling")

# Free user: find a pro_only=True achievement
r4a = requests.get(f"{BASE}/achievements", headers=HEADERS, timeout=30)
assert_eq("HTTP status (free, pre-upgrade)", r4a.status_code, 200)
pro_ach_id = None
if r4a.status_code == 200:
    d4a = r4a.json()
    for a in d4a.get("achievements", []):
        if a.get("pro_only") is True:
            pro_ach_id = a.get("id")
            assert_eq(f"free user: {pro_ach_id} is_pro_locked",
                      a.get("is_pro_locked"), True)
            break
    assert_true("found a pro_only achievement", pro_ach_id is not None)

# Upgrade user to pro in DB
db.users.update_one({"user_id": USER_ID}, {"$set": {"is_pro": True}})

try:
    r4b = requests.get(f"{BASE}/achievements", headers=HEADERS, timeout=30)
    assert_eq("HTTP status (pro)", r4b.status_code, 200)
    if r4b.status_code == 200:
        d4b = r4b.json()
        assert_eq("is_pro top-level (after upgrade)", d4b.get("is_pro"), True)
        if pro_ach_id:
            same = get_ach(d4b.get("achievements", []), pro_ach_id)
            assert_true(f"{pro_ach_id} found after upgrade", same is not None)
            if same:
                assert_eq(f"pro user: {pro_ach_id} is_pro_locked",
                          same.get("is_pro_locked"), False)
finally:
    db.users.update_one({"user_id": USER_ID}, {"$set": {"is_pro": False}})


# ---------- Test 5: is_pro reflects user state ----------
section("TEST 5 — is_pro top-level matches user state")
r5 = requests.get(f"{BASE}/achievements", headers=HEADERS, timeout=30)
if r5.status_code == 200:
    assert_eq("is_pro after revert to free", r5.json().get("is_pro"), False)


# ---------- Test 6: no 500s on sparse data ----------
section("TEST 6 — no 500s on sparse data")
# Already executed multiple GETs; verify last one didn't 500
assert_true("no 500 on free GET", r5.status_code != 500, f"status={r5.status_code}")
# Also try with random category
r6 = requests.get(f"{BASE}/achievements", headers=HEADERS, params={"category": "nonexistent"}, timeout=30)
assert_eq("unknown category status", r6.status_code, 200)
if r6.status_code == 200:
    assert_eq("unknown category returns empty achievements", len(r6.json().get("achievements", [])), 0)


# ---------- Cleanup ----------
section("CLEANUP")
db.users.update_one({"user_id": USER_ID}, {"$set": {"is_pro": False}, "$unset": {"pro_expiry_date": ""}})
results.append("  · user reset to is_pro=false")


# ---------- Summary ----------
print("\n".join(results))
print()
print(f"=== RESULT: {PASS} PASS / {FAIL} FAIL (total {PASS+FAIL}) ===")
sys.exit(0 if FAIL == 0 else 1)
