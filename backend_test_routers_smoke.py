"""Smoke-test for the newly extracted routers: weekly_goals and notifications.

Tests against the external URL, using the test credentials in /app/memory/test_credentials.md.
Cleans up created goals + reminders at the end.
"""
import os
import sys
import json
import time
import requests
from pymongo import MongoClient

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}
USER_ID = "test-user-fitpulse"

# Direct mongo cleanup
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017/fitkeep_db")
# Try to read backend .env if no env var
if "MONGO_URL" not in os.environ:
    try:
        with open("/app/backend/.env") as f:
            for line in f:
                if line.startswith("MONGO_URL"):
                    MONGO_URL = line.split("=", 1)[1].strip().strip('"').strip("'")
                if line.startswith("DB_NAME"):
                    DB_NAME = line.split("=", 1)[1].strip().strip('"').strip("'")
    except Exception:
        pass

results = []
def report(name, ok, detail=""):
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}  {detail}")
    results.append((name, ok, detail))

def jget(path, params=None):
    r = requests.get(f"{BASE}{path}", headers=HEADERS, params=params, timeout=30)
    return r

def jpost(path, body=None):
    r = requests.post(f"{BASE}{path}", headers=HEADERS, data=json.dumps(body or {}), timeout=30)
    return r

def jput(path, body=None):
    r = requests.put(f"{BASE}{path}", headers=HEADERS, data=json.dumps(body or {}), timeout=30)
    return r

def jpatch(path, body=None):
    r = requests.patch(f"{BASE}{path}", headers=HEADERS, data=json.dumps(body or {}), timeout=30)
    return r

def jdelete(path):
    r = requests.delete(f"{BASE}{path}", headers=HEADERS, timeout=30)
    return r


# ============================================================
# Pre-cleanup via Mongo: ensure user.is_pro=false and no existing
# active goals/reminders so the limit edge case is deterministic.
# ============================================================
mongo = MongoClient("mongodb://localhost:27017")
db_name = "fitpulse_db"
mdb = mongo[db_name]
print(f"Using mongo db: {db_name}")

# Pre-state: make sure user exists and is free, clear weekly_goals + custom_reminders
mdb.users.update_one({"user_id": USER_ID}, {"$set": {"is_pro": False, "pro_expiry_date": None}})
del_goals = mdb.weekly_goals.delete_many({"user_id": USER_ID})
del_reminders = mdb.custom_reminders.delete_many({"user_id": USER_ID})
print(f"Pre-cleanup: deleted {del_goals.deleted_count} goals, {del_reminders.deleted_count} reminders, user reset to free")


# ============================================================
# 1. AUTH
# ============================================================
print("\n=== 1) AUTH ===")
r = jget("/auth/me")
ok = r.status_code == 200 and r.json().get("user_id") == USER_ID
report("GET /api/auth/me", ok, f"status={r.status_code}")
me = r.json() if r.status_code == 200 else {}
report("auth/me is_pro=false", me.get("is_pro") is False, f"is_pro={me.get('is_pro')}")


# ============================================================
# 2. WEEKLY GOALS
# ============================================================
print("\n=== 2) WEEKLY GOALS ===")

# 2a) GET /weekly-goals/types
r = jget("/weekly-goals/types")
ok = r.status_code == 200
data = r.json() if ok else {}
types_list = data.get("types", [])
report("GET /weekly-goals/types → 200 with types list",
       ok and isinstance(types_list, list) and len(types_list) > 0,
       f"status={r.status_code} len={len(types_list)}")

# 2b) GET /weekly-goals (empty)
r = jget("/weekly-goals")
ok = r.status_code == 200
g = r.json() if ok else {}
keys_ok = all(k in g for k in ("goals", "completed_goals", "week_start", "week_end", "limit", "is_pro"))
report("GET /weekly-goals → 200 with full shape", ok and keys_ok,
       f"status={r.status_code} keys={list(g.keys())}")
report("Free user limit=1 and is_pro=false",
       g.get("limit") == 1 and g.get("is_pro") is False,
       f"limit={g.get('limit')} is_pro={g.get('is_pro')}")

# 2c) POST /weekly-goals (1st goal)
r = jpost("/weekly-goals", {"name": "Test goal smoke 1"})
ok = r.status_code == 200
goal1 = r.json() if ok else {}
gid1 = goal1.get("goal_id")
report("POST /weekly-goals (1st) → 200 with goal_id",
       ok and gid1 and gid1.startswith("wg_"),
       f"status={r.status_code} goal_id={gid1}")

# 2d) Edge: Free user 2nd active goal → 403 WEEKLY_GOAL_LIMIT_REACHED
r = jpost("/weekly-goals", {"name": "Test goal smoke 2 should fail"})
ok = r.status_code == 403 and (r.json().get("detail") == "WEEKLY_GOAL_LIMIT_REACHED")
report("POST /weekly-goals 2nd active for free → 403 WEEKLY_GOAL_LIMIT_REACHED",
       ok, f"status={r.status_code} detail={r.text[:120]}")

# 2e) POST /weekly-goals/{id}/complete
r = jpost(f"/weekly-goals/{gid1}/complete")
ok = r.status_code == 200 and r.json().get("ok") is True
report("POST /weekly-goals/{id}/complete → 200 ok=true",
       ok, f"status={r.status_code} body={r.text[:120]}")

# Verify goal appears in completed_goals via GET
r = jget("/weekly-goals")
g_after = r.json() if r.status_code == 200 else {}
completed_ids = [c.get("goal_id") for c in g_after.get("completed_goals", [])]
report("Completed goal appears in completed_goals[]", gid1 in completed_ids,
       f"completed_ids={completed_ids}")

# 2f) Create another goal for delete test (allowed because previous is completed not active)
r = jpost("/weekly-goals", {"name": "Goal to delete"})
ok = r.status_code == 200
goal2 = r.json() if ok else {}
gid2 = goal2.get("goal_id")
report("POST /weekly-goals (after completing 1st) → 200",
       ok and gid2, f"status={r.status_code} goal_id={gid2}")

# 2g) PATCH (update target)
if gid2:
    r = jpatch(f"/weekly-goals/{gid2}", {"target": 5})
    report("PATCH /weekly-goals/{id} target=5 → 200",
           r.status_code == 200, f"status={r.status_code} body={r.text[:120]}")

# 2h) DELETE
if gid2:
    r = jdelete(f"/weekly-goals/{gid2}")
    report("DELETE /weekly-goals/{id} → 200",
           r.status_code == 200, f"status={r.status_code}")

# Also delete the completed goal for cleanup
if gid1:
    r = jdelete(f"/weekly-goals/{gid1}")
    report("DELETE completed goal cleanup",
           r.status_code in (200, 404), f"status={r.status_code}")


# ============================================================
# 3. NOTIFICATIONS
# ============================================================
print("\n=== 3) NOTIFICATIONS ===")

# 3a) GET /notifications/preferences
r = jget("/notifications/preferences")
ok = r.status_code == 200
prefs = r.json() if ok else {}
report("GET /notifications/preferences → 200",
       ok and "workout_reminder" in prefs,
       f"status={r.status_code} keys={list(prefs.keys())[:5]}")

# 3b) PUT /notifications/preferences with valid payload
new_prefs = {
    "workout_reminder": True,
    "workout_time": "06:30",
    "workout_dismissed": False,
    "meal_reminder": True,
    "meal_times": ["07:30", "12:00", "19:30"],
    "meal_dismissed": False,
    "streak_reminder": False,
    "streak_time": "21:00",
    "streak_dismissed": True,
}
r = jput("/notifications/preferences", new_prefs)
ok = r.status_code == 200
report("PUT /notifications/preferences → 200",
       ok and r.json().get("workout_time") == "06:30",
       f"status={r.status_code}")

# 3c) POST /notifications/restore-defaults
r = jpost("/notifications/restore-defaults")
ok = r.status_code == 200
data = r.json() if ok else {}
report("POST /notifications/restore-defaults → 200 (all dismissed=False)",
       ok and data.get("workout_dismissed") is False
          and data.get("meal_dismissed") is False
          and data.get("streak_dismissed") is False,
       f"status={r.status_code}")

# 3d) GET /notifications/reminders (list)
r = jget("/notifications/reminders")
ok = r.status_code == 200 and isinstance(r.json(), list)
report("GET /notifications/reminders → 200 list",
       ok, f"status={r.status_code} type={type(r.json()).__name__ if r.status_code==200 else 'n/a'}")

# 3e) POST /notifications/reminders
r = jpost("/notifications/reminders", {"name": "Morning workout reminder", "time": "08:00", "days": [0, 1]})
ok = r.status_code == 200
data = r.json() if ok else {}
rid = data.get("reminder_id")
report("POST /notifications/reminders → 200 with reminder_id",
       ok and rid and rid.startswith("rem_"),
       f"status={r.status_code} reminder_id={rid}")

# 3f) PUT /notifications/reminders/{rid} {enabled:false}
if rid:
    r = jput(f"/notifications/reminders/{rid}", {"enabled": False})
    ok = r.status_code == 200 and r.json().get("enabled") is False
    report("PUT /notifications/reminders/{rid} enabled=false → 200",
           ok, f"status={r.status_code} enabled={r.json().get('enabled') if r.status_code==200 else 'n/a'}")

# 3g) Edge: POST with invalid time "25:00" → 400
r = jpost("/notifications/reminders", {"name": "Bad", "time": "25:00", "days": [0]})
ok = r.status_code == 400
report("POST /notifications/reminders invalid time '25:00' → 400",
       ok, f"status={r.status_code} body={r.text[:120]}")

# 3h) DELETE /notifications/reminders/{rid}
if rid:
    r = jdelete(f"/notifications/reminders/{rid}")
    ok = r.status_code == 200 and r.json().get("deleted") is True
    report("DELETE /notifications/reminders/{rid} → 200 deleted=true",
           ok, f"status={r.status_code}")


# ============================================================
# 4. REGRESSION
# ============================================================
print("\n=== 4) REGRESSION ===")

for path in ["/water", "/runs", "/schedule", "/dashboard"]:
    r = jget(path)
    report(f"GET /api{path} → 200", r.status_code == 200, f"status={r.status_code}")


# ============================================================
# Final cleanup
# ============================================================
print("\n=== FINAL CLEANUP ===")
del1 = mdb.weekly_goals.delete_many({"user_id": USER_ID})
del2 = mdb.custom_reminders.delete_many({"user_id": USER_ID})
print(f"Cleaned: {del1.deleted_count} goals, {del2.deleted_count} reminders")


# ============================================================
# SUMMARY
# ============================================================
print("\n========== SUMMARY ==========")
passed = sum(1 for _, ok, _ in results if ok)
total = len(results)
print(f"{passed}/{total} assertions passed")
for name, ok, detail in results:
    if not ok:
        print(f"  FAIL: {name}  {detail}")
sys.exit(0 if passed == total else 1)
