"""
Backend tests for Health Connect (wearable sync) endpoints.
Mounted at /api/health/* via build_health_router() in server.py.

Test credentials per /app/memory/test_credentials.md:
  user_id=test-user-fitpulse, session_token=test_session_fitpulse_123

We additionally seed a 2nd user directly in Mongo to test cross-user isolation.
"""
import os
import sys
import uuid
import requests
from datetime import datetime, timezone, timedelta
from pymongo import MongoClient

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
PRIMARY_TOKEN = "test_session_fitpulse_123"
PRIMARY_UID = "test-user-fitpulse"

# 2nd user we'll seed for isolation testing
SECOND_UID = "test-user-fitpulse-2"
SECOND_TOKEN = "test_session_fitpulse_user2"

mongo = MongoClient("mongodb://localhost:27017")
db = mongo["fitpulse_db"]


def H(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def assert_eq(actual, expected, label):
    if actual == expected:
        print(f"  ✅ {label} == {expected!r}")
    else:
        print(f"  ❌ {label}: expected {expected!r} got {actual!r}")
        FAILS.append(label)


def assert_true(cond, label):
    if cond:
        print(f"  ✅ {label}")
    else:
        print(f"  ❌ {label}")
        FAILS.append(label)


FAILS = []


def setup_second_user():
    """Make sure 2nd user exists and has valid session."""
    db.users.update_one(
        {"user_id": SECOND_UID},
        {"$set": {
            "user_id": SECOND_UID,
            "email": "second@fitpulse.com",
            "name": "Maria Santos",
            "picture": "",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "is_pro": False,
        }},
        upsert=True,
    )
    db.user_sessions.update_one(
        {"session_token": SECOND_TOKEN},
        {"$set": {
            "user_id": SECOND_UID,
            "session_token": SECOND_TOKEN,
            "expires_at": datetime.now(timezone.utc) + timedelta(days=30),
            "created_at": datetime.now(timezone.utc),
        }},
        upsert=True,
    )


def cleanup():
    db.health_metrics.delete_many({"user_id": PRIMARY_UID})
    db.health_metrics.delete_many({"user_id": SECOND_UID})
    # reset step_goal back to default for primary
    db.users.update_one({"user_id": PRIMARY_UID}, {"$unset": {"step_goal": ""}})
    db.users.update_one({"user_id": SECOND_UID}, {"$unset": {"step_goal": ""}})


def section(title):
    print(f"\n=== {title} ===")


def main():
    setup_second_user()
    cleanup()

    today = datetime.now(timezone.utc).date().isoformat()

    # ---------- 1. Auth ----------
    section("1. AUTH (no token → 401)")
    for path, method in [
        ("/health/sync", "POST"),
        ("/health/today", "GET"),
        ("/health/history?days=7", "GET"),
        ("/health/sleep?days=7", "GET"),
        ("/health/step-goal", "PUT"),
        ("/health/clear", "DELETE"),
    ]:
        r = requests.request(method, f"{BASE}{path}", json={"metrics": []} if method == "POST" else None)
        assert_eq(r.status_code, 401, f"{method} {path} no-auth → 401")

    # ---------- 2. Empty state /today ----------
    section("2. /today on empty state → zeros + step_goal=10000")
    r = requests.get(f"{BASE}/health/today", headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "GET /today (empty) status")
    data = r.json()
    assert_eq(data.get("steps"), 0, "today.steps")
    assert_eq(data.get("active_kcal"), 0, "today.active_kcal")
    assert_eq(data.get("sleep_total_min"), None, "today.sleep_total_min is None")
    assert_eq(data.get("step_goal"), 10000, "today.step_goal default 10000")
    assert_eq(data.get("date"), today, "today.date")
    assert_eq(data.get("sleep_score"), None, "today.sleep_score is None")

    # ---------- 3. POST /sync ----------
    section("3. POST /sync (idempotent upsert)")
    metric = {
        "date": today,
        "steps": 7234,
        "active_kcal": 320,
        "distance_m": 5400,
        "resting_hr": 58,
        "avg_hr": 92,
        "hrv_ms": 47.5,
        "spo2": 97.5,
        "sleep_total_min": 423,
        "sleep_light_min": 240,
        "sleep_deep_min": 90,
        "sleep_rem_min": 80,
        "sleep_awake_min": 13,
        "source": "Mi Fitness",
    }
    r = requests.post(f"{BASE}/health/sync", json={"metrics": [metric]}, headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "POST /sync first → 200")
    assert_eq(r.json().get("updated"), 1, "first sync updated=1")
    cnt = db.health_metrics.count_documents({"user_id": PRIMARY_UID, "date": today})
    assert_eq(cnt, 1, "1 doc after 1st sync")

    # Run again — must be idempotent
    r = requests.post(f"{BASE}/health/sync", json={"metrics": [metric]}, headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "POST /sync 2nd → 200")
    assert_eq(r.json().get("updated"), 1, "2nd sync updated=1")
    cnt = db.health_metrics.count_documents({"user_id": PRIMARY_UID, "date": today})
    assert_eq(cnt, 1, "still 1 doc after 2nd sync (idempotent upsert)")

    # ---------- 4. GET /today reflects synced data ----------
    section("4. /today reflects synced values")
    r = requests.get(f"{BASE}/health/today", headers=H(PRIMARY_TOKEN))
    data = r.json()
    assert_eq(data.get("steps"), 7234, "today.steps")
    assert_eq(data.get("active_kcal"), 320, "today.active_kcal")
    assert_eq(data.get("distance_m"), 5400, "today.distance_m")
    assert_eq(data.get("resting_hr"), 58, "today.resting_hr")
    assert_eq(data.get("hrv_ms"), 47.5, "today.hrv_ms")
    assert_eq(data.get("spo2"), 97.5, "today.spo2")
    assert_eq(data.get("sleep_total_min"), 423, "today.sleep_total_min")
    assert_eq(data.get("source"), "Mi Fitness", "today.source")
    ss = data.get("sleep_score")
    assert_true(isinstance(ss, int) and 0 <= ss <= 100, f"sleep_score is 0-100 int (got {ss})")
    last_synced = data.get("last_synced")
    assert_true(isinstance(last_synced, str) and last_synced.startswith("20"), f"last_synced is recent ISO ({last_synced})")
    # Verify last_synced is recent (within last 60s)
    try:
        ts = datetime.fromisoformat(last_synced.replace("Z", "+00:00"))
        delta = abs((datetime.now(timezone.utc) - ts).total_seconds())
        assert_true(delta < 120, f"last_synced within last 120s (delta={delta:.1f}s)")
    except Exception as e:
        FAILS.append(f"last_synced parse error: {e}")

    # ---------- 5. Update steps via /sync (same date) ----------
    section("5. /sync updates existing date (steps changed)")
    metric2 = {**metric, "steps": 9999}
    r = requests.post(f"{BASE}/health/sync", json={"metrics": [metric2]}, headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "sync update steps → 200")
    r = requests.get(f"{BASE}/health/today", headers=H(PRIMARY_TOKEN))
    assert_eq(r.json().get("steps"), 9999, "today.steps reflects updated value")

    # ---------- 6. GET /history?days=7 ----------
    section("6. /history?days=7")
    # First seed yesterday + 3 days ago to exercise mixed data
    yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    three_days_ago = (datetime.now(timezone.utc).date() - timedelta(days=3)).isoformat()
    requests.post(f"{BASE}/health/sync", json={"metrics": [
        {"date": yesterday, "steps": 5000, "active_kcal": 200,
         "sleep_total_min": 480, "sleep_deep_min": 100, "sleep_rem_min": 110, "source": "Mi Fitness"},
        {"date": three_days_ago, "steps": 3000, "active_kcal": 100,
         "source": "Mi Fitness"},
    ]}, headers=H(PRIMARY_TOKEN))

    r = requests.get(f"{BASE}/health/history?days=7", headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "GET /history → 200")
    body = r.json()
    assert_eq(body.get("days"), 7, "history.days=7")
    series = body.get("series", [])
    assert_eq(len(series), 7, "series length=7")
    # Chronological oldest first
    dates_in_series = [row["date"] for row in series]
    assert_eq(dates_in_series, sorted(dates_in_series), "series chronological (oldest first)")
    assert_eq(series[-1]["date"], today, "last entry is today")
    # Today's row reflects the latest synced steps (9999)
    assert_eq(series[-1]["steps"], 9999, "today row.steps=9999")
    # Yesterday row
    yrow = [r2 for r2 in series if r2["date"] == yesterday][0]
    assert_eq(yrow["steps"], 5000, "yesterday row.steps=5000")
    assert_true(isinstance(yrow.get("sleep_score"), int) and 0 <= yrow["sleep_score"] <= 100,
                f"yesterday sleep_score 0-100 (got {yrow.get('sleep_score')})")
    # Days with no sync should still be present (zeros), sleep_total_min None
    no_data_rows = [r2 for r2 in series if r2["date"] not in (today, yesterday, three_days_ago)]
    assert_true(len(no_data_rows) == 4, f"4 days with no data (got {len(no_data_rows)})")
    for row in no_data_rows:
        assert_eq(row["steps"], 0, f"no-data {row['date']}.steps=0")
        assert_eq(row["sleep_total_min"], None, f"no-data {row['date']}.sleep_total_min None")
        assert_eq(row["sleep_score"], None, f"no-data {row['date']}.sleep_score None")
    # 3 days ago: had steps but no sleep → sleep_score None
    threerow = [r2 for r2 in series if r2["date"] == three_days_ago][0]
    assert_eq(threerow["steps"], 3000, "3-days-ago row.steps=3000")
    assert_eq(threerow["sleep_score"], None, "3-days-ago row.sleep_score None (no sleep data)")

    # ---------- 7. /sleep alias ----------
    section("7. /sleep is alias of /history")
    r1 = requests.get(f"{BASE}/health/history?days=7", headers=H(PRIMARY_TOKEN)).json()
    r2 = requests.get(f"{BASE}/health/sleep?days=7", headers=H(PRIMARY_TOKEN)).json()
    assert_eq(r2.get("days"), r1.get("days"), "sleep.days == history.days")
    assert_eq(len(r2.get("series", [])), len(r1.get("series", [])), "sleep series length == history")
    assert_eq([x["date"] for x in r2["series"]], [x["date"] for x in r1["series"]], "sleep dates match history")

    # ---------- 8. PUT /step-goal ----------
    section("8. PUT /step-goal w/ clamping")
    r = requests.put(f"{BASE}/health/step-goal", json={"step_goal": 12000}, headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "step-goal 12000 → 200")
    assert_eq(r.json().get("step_goal"), 12000, "step-goal returned 12000")
    r = requests.get(f"{BASE}/health/today", headers=H(PRIMARY_TOKEN))
    assert_eq(r.json().get("step_goal"), 12000, "/today step_goal=12000")
    # Min clamp
    r = requests.put(f"{BASE}/health/step-goal", json={"step_goal": 500}, headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "step-goal 500 → 200")
    assert_eq(r.json().get("step_goal"), 1000, "step-goal 500 clamped to 1000")
    # Max clamp
    r = requests.put(f"{BASE}/health/step-goal", json={"step_goal": 999999}, headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "step-goal 999999 → 200")
    assert_eq(r.json().get("step_goal"), 50000, "step-goal 999999 clamped to 50000")

    # restore to a sane value
    requests.put(f"{BASE}/health/step-goal", json={"step_goal": 10000}, headers=H(PRIMARY_TOKEN))

    # ---------- 9. Isolation ----------
    section("9. Per-user isolation")
    # 2nd user has no data initially
    r = requests.get(f"{BASE}/health/today", headers=H(SECOND_TOKEN))
    assert_eq(r.status_code, 200, "user2 /today → 200")
    assert_eq(r.json().get("steps"), 0, "user2 /today.steps=0 (no leak)")
    # Sync some data for user2
    requests.post(f"{BASE}/health/sync", json={"metrics": [
        {"date": today, "steps": 1234, "active_kcal": 50, "source": "Apple Health"},
    ]}, headers=H(SECOND_TOKEN))
    # User2 sees their data
    r = requests.get(f"{BASE}/health/today", headers=H(SECOND_TOKEN))
    assert_eq(r.json().get("steps"), 1234, "user2 sees own steps=1234")
    assert_eq(r.json().get("source"), "Apple Health", "user2 sees own source")
    # User1 still sees their own data, NOT user2's
    r = requests.get(f"{BASE}/health/today", headers=H(PRIMARY_TOKEN))
    assert_eq(r.json().get("steps"), 9999, "user1 still sees own steps=9999")
    assert_eq(r.json().get("source"), "Mi Fitness", "user1 still sees own source")
    # User1 history excludes user2
    r = requests.get(f"{BASE}/health/history?days=7", headers=H(PRIMARY_TOKEN))
    today_row = [x for x in r.json()["series"] if x["date"] == today][0]
    assert_eq(today_row["steps"], 9999, "user1 history today.steps=9999 (no leak from user2)")

    # ---------- 10. DELETE /clear ----------
    section("10. DELETE /clear")
    cnt_before = db.health_metrics.count_documents({"user_id": PRIMARY_UID})
    r = requests.delete(f"{BASE}/health/clear", headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "DELETE /clear → 200")
    deleted = r.json().get("deleted")
    assert_eq(deleted, cnt_before, f"clear deleted == {cnt_before} (the user1 docs)")
    # User1 /today returns zeros again
    r = requests.get(f"{BASE}/health/today", headers=H(PRIMARY_TOKEN))
    assert_eq(r.json().get("steps"), 0, "after clear: user1 today.steps=0")
    assert_eq(r.json().get("sleep_total_min"), None, "after clear: user1 sleep None")
    # User2 data still present
    cnt2 = db.health_metrics.count_documents({"user_id": SECOND_UID})
    assert_true(cnt2 >= 1, f"user2 data preserved after user1 clear (count={cnt2})")
    r = requests.get(f"{BASE}/health/today", headers=H(SECOND_TOKEN))
    assert_eq(r.json().get("steps"), 1234, "user2 still has steps=1234 after user1 clear")

    # ---------- 11. Smoke test of unrelated existing endpoints ----------
    section("11. Regression: existing endpoints still work")
    r = requests.get(f"{BASE}/dashboard", headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "GET /dashboard → 200")
    r = requests.get(f"{BASE}/auth/me", headers=H(PRIMARY_TOKEN))
    assert_eq(r.status_code, 200, "GET /auth/me → 200")
    me = r.json()
    assert_eq(me.get("user_id"), PRIMARY_UID, "/auth/me user_id matches")

    # final cleanup
    cleanup()

    # ---------- Summary ----------
    section("RESULT")
    if FAILS:
        print(f"❌ FAILURES ({len(FAILS)}):")
        for f in FAILS:
            print(f"  - {f}")
        sys.exit(1)
    print("✅ ALL HEALTH-CONNECT ASSERTIONS PASSED")


if __name__ == "__main__":
    main()
