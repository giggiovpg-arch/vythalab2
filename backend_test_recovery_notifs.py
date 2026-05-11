"""
Tests for 3 new endpoints:
  GET  /api/recovery
  GET  /api/notifications/unread-count
  POST /api/notifications/mark-all-read

Plus auth, isolation, and regression checks.
"""
import asyncio
import os
import sys
import json
from datetime import datetime, timezone, timedelta

import requests
from motor.motor_asyncio import AsyncIOMotorClient

BACKEND_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com"
API = f"{BACKEND_URL}/api"

# User A (existing)
USER_A_ID = "test-user-fitpulse"
USER_A_TOKEN = "test_session_fitpulse_123"

# User B (created for isolation tests)
USER_B_ID = "test-user-recov-b"
USER_B_EMAIL = "userb_recovery@fitpulse.test"
USER_B_TOKEN = "test_session_recovery_userb_456"

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

passed = []
failed = []


def ok(name):
    passed.append(name)
    print(f"  PASS  {name}")


def fail(name, detail=""):
    failed.append((name, detail))
    print(f"  FAIL  {name}  -- {detail}")


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


async def seed_user_b():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    # Insert user
    await db.users.update_one(
        {"user_id": USER_B_ID},
        {
            "$set": {
                "user_id": USER_B_ID,
                "email": USER_B_EMAIL,
                "name": "Maria Recovery",
                "picture": "",
                "created_at": datetime.now(timezone.utc).isoformat(),
                "is_pro": False,
                "nutrition_goals": {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70},
                "last_seen_unlocked_count": 0,
            }
        },
        upsert=True,
    )
    # Session
    await db.user_sessions.update_one(
        {"session_token": USER_B_TOKEN},
        {
            "$set": {
                "user_id": USER_B_ID,
                "session_token": USER_B_TOKEN,
                "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        },
        upsert=True,
    )
    # Wipe user B data to ensure no sessions
    for col in [db.workout_sessions, db.workouts, db.meals, db.runs, db.weight_logs, db.water_logs, db.user_recipes, db.weekly_goals]:
        await col.delete_many({"user_id": USER_B_ID})
    client.close()


async def reset_user_a_to_clean_state():
    """Reset user A's last_seen_unlocked_count to 0 for predictable testing.
    Also wipe workout_sessions for user A so we can test fresh-recovery path then seed a session."""
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    await db.users.update_one(
        {"user_id": USER_A_ID},
        {"$set": {"last_seen_unlocked_count": 0, "is_pro": False}},
    )
    # Snapshot existing sessions count for restoration purposes
    existing = await db.workout_sessions.count_documents({"user_id": USER_A_ID})
    print(f"  [seed] User A had {existing} existing workout sessions; clearing for test.")
    await db.workout_sessions.delete_many({"user_id": USER_A_ID})
    client.close()


async def seed_user_a_supino_session():
    """Insert a recent workout session targeting Supino (chest, triceps, shoulders) for user A."""
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    now = datetime.now(timezone.utc)
    sess = {
        "session_id": f"ws_recov_{now.strftime('%Y%m%d%H%M%S')}",
        "user_id": USER_A_ID,
        "workout_id": "wk_test_recov",
        "workout_name": "Peito (test)",
        "exercises": [
            {
                "exercise_name": "Supino Reto",
                "sets": [
                    {"weight": 80, "reps": 10, "completed": True},
                    {"weight": 80, "reps": 8, "completed": True},
                ],
            }
        ],
        "total_volume": 80 * 18,
        "duration_minutes": 45,
        "date": now.strftime("%Y-%m-%d"),
        "created_at": now.isoformat(),
        "completed": True,
        "type": "strength",
    }
    await db.workout_sessions.insert_one(sess)
    client.close()
    return sess["session_id"]


async def cleanup():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    # Remove test sessions for user A inserted by us
    await db.workout_sessions.delete_many({"user_id": USER_A_ID, "session_id": {"$regex": "^ws_recov_"}})
    # Reset user A
    await db.users.update_one(
        {"user_id": USER_A_ID},
        {"$set": {"last_seen_unlocked_count": 0, "is_pro": False}},
    )
    # Drop user B + session + data
    await db.users.delete_one({"user_id": USER_B_ID})
    await db.user_sessions.delete_one({"session_token": USER_B_TOKEN})
    for col in [db.workout_sessions, db.workouts, db.meals, db.runs, db.weight_logs, db.water_logs, db.user_recipes, db.weekly_goals]:
        await col.delete_many({"user_id": USER_B_ID})
    client.close()


def test_auth_missing_and_invalid():
    print("\n=== AUTH TESTS (A1, A2) ===")
    endpoints = [
        ("GET", f"{API}/recovery"),
        ("GET", f"{API}/notifications/unread-count"),
        ("POST", f"{API}/notifications/mark-all-read"),
    ]
    for method, url in endpoints:
        # No bearer
        r = requests.request(method, url, timeout=20)
        if r.status_code == 401:
            ok(f"A1 {method} {url.split('/api')[-1]} no-token -> 401")
        else:
            fail(f"A1 {method} {url} no-token", f"expected 401, got {r.status_code}: {r.text[:200]}")
        # Invalid bearer
        r = requests.request(method, url, headers={"Authorization": "Bearer total_garbage_token_xyz"}, timeout=20)
        if r.status_code == 401:
            ok(f"A2 {method} {url.split('/api')[-1]} bad-token -> 401")
        else:
            fail(f"A2 {method} {url} bad-token", f"expected 401, got {r.status_code}: {r.text[:200]}")


def test_recovery_user_a_no_history():
    print("\n=== /api/recovery — fresh user (B1, B2, B3, B4) ===")
    r = requests.get(f"{API}/recovery", headers=auth_headers(USER_A_TOKEN), timeout=20)
    if r.status_code != 200:
        fail("B1 status 200 no-history", f"got {r.status_code}: {r.text[:300]}")
        return None
    data = r.json()
    if not isinstance(data, dict) or "muscles" not in data:
        fail("B1 shape {muscles:[]}", f"got: {json.dumps(data)[:300]}")
        return None
    ok("B1 shape {muscles:[...]}")
    muscles = data["muscles"]
    if not isinstance(muscles, list) or len(muscles) < 1:
        fail("B1 muscles non-empty list", f"len={len(muscles) if isinstance(muscles, list) else 'N/A'}")
        return None
    ok(f"B1 muscles list has {len(muscles)} entries")

    required_keys = {"muscle", "name", "label", "status", "recovery_hours", "ready_in_hours"}
    for m in muscles:
        missing = required_keys - set(m.keys())
        if missing:
            fail("B2 keys present", f"muscle={m.get('muscle')} missing: {missing}")
            return None
    ok("B2 every muscle has {muscle,name,label,status,recovery_hours,ready_in_hours}")

    statuses_set = {m["status"] for m in muscles}
    if statuses_set <= {"ready", "resting"}:
        ok(f"B3 status in {{ready,resting}} (saw {statuses_set})")
    else:
        fail("B3 status valid", f"saw statuses: {statuses_set}")

    # B4: fresh user (we wiped sessions) -> all ready, hours_ago=null
    if all(m["status"] == "ready" for m in muscles):
        ok("B4 all muscles status=ready when no sessions")
    else:
        not_ready = [(m["muscle"], m["status"]) for m in muscles if m["status"] != "ready"]
        fail("B4 all ready", f"unexpected: {not_ready}")

    if all(m["hours_ago"] is None for m in muscles):
        ok("B4 hours_ago=None for fresh user")
    else:
        fail("B4 hours_ago=None", f"some had: {[(m['muscle'], m['hours_ago']) for m in muscles if m['hours_ago'] is not None]}")

    return data


def test_recovery_user_a_after_supino():
    print("\n=== /api/recovery — after supino session (B5, B6) ===")
    r = requests.get(f"{API}/recovery", headers=auth_headers(USER_A_TOKEN), timeout=20)
    if r.status_code != 200:
        fail("B5 status 200 after seed", f"got {r.status_code}: {r.text[:300]}")
        return None
    data = r.json()
    muscles = data.get("muscles", [])

    by_muscle = {m["muscle"]: m for m in muscles}
    expected_resting = {"chest", "triceps", "shoulders"}  # supino reto
    for em in expected_resting:
        if em not in by_muscle:
            fail(f"B5 muscle {em} present", f"keys={list(by_muscle.keys())}")
            continue
        m = by_muscle[em]
        if m["status"] != "resting":
            fail(f"B5 {em} status=resting", f"got status={m['status']} hours_ago={m['hours_ago']}")
        elif not isinstance(m["ready_in_hours"], (int, float)) or m["ready_in_hours"] <= 0:
            fail(f"B5 {em} ready_in_hours>0", f"got {m['ready_in_hours']}")
        else:
            ok(f"B5 {em} status=resting, ready_in_hours={m['ready_in_hours']}")

    # Other muscles (back, quads, hamstrings, etc.) should still be ready (we only did supino)
    untouched = ["back", "quads", "hamstrings", "calves"]
    for em in untouched:
        if em in by_muscle and by_muscle[em]["status"] != "ready":
            fail(f"B5 {em} still ready", f"got status={by_muscle[em]['status']}")
        elif em in by_muscle:
            ok(f"B5 untouched muscle {em} status=ready")

    # B6: sort - resting first then ready
    statuses_in_order = [m["status"] for m in muscles]
    # Find first ready position
    first_ready = next((i for i, s in enumerate(statuses_in_order) if s == "ready"), len(statuses_in_order))
    last_resting = max((i for i, s in enumerate(statuses_in_order) if s == "resting"), default=-1)
    if last_resting == -1 or last_resting < first_ready:
        ok(f"B6 resting before ready (resting indices end at {last_resting}, ready starts at {first_ready})")
    else:
        fail("B6 resting before ready", f"order: {statuses_in_order}")

    # B6: among resting items, sorted by ready_in_hours ascending
    resting_items = [m for m in muscles if m["status"] == "resting"]
    rih = [m["ready_in_hours"] for m in resting_items]
    if rih == sorted(rih):
        ok(f"B6 resting subgroup sorted ascending by ready_in_hours: {rih}")
    else:
        fail("B6 resting sub-sort", f"got {rih}, expected sorted")

    return data


def test_unread_count_initial():
    print("\n=== /api/notifications/unread-count (C1, C2, C3) ===")
    r = requests.get(f"{API}/notifications/unread-count", headers=auth_headers(USER_A_TOKEN), timeout=20)
    if r.status_code != 200:
        fail("C1 status 200", f"got {r.status_code}: {r.text[:300]}")
        return None
    data = r.json()
    needed = {"unread", "unlocked_total", "last_seen"}
    if needed - set(data.keys()):
        fail("C1 keys", f"missing: {needed - set(data.keys())}, got: {list(data.keys())}")
        return None
    ok(f"C1 shape {{unread, unlocked_total, last_seen}} -> {data}")
    if not all(isinstance(data[k], int) for k in needed):
        fail("C1 ints", f"types: {[(k, type(data[k]).__name__) for k in needed]}")
        return None
    ok("C1 all values are int")

    # C2: last_seen=0 (we reset it) → unread should equal unlocked_total
    if data["last_seen"] == 0:
        if data["unread"] == data["unlocked_total"]:
            ok(f"C2 unread==unlocked_total when last_seen=0 ({data['unread']})")
        else:
            fail("C2 unread==unlocked_total", f"unread={data['unread']} unlocked_total={data['unlocked_total']}")
    else:
        fail("C2 last_seen=0 precondition", f"got last_seen={data['last_seen']}")

    # C3: unread >= 0
    if data["unread"] >= 0:
        ok(f"C3 unread >= 0 (={data['unread']})")
    else:
        fail("C3 unread>=0", f"got {data['unread']}")

    return data


def test_mark_all_read_then_unread_zero():
    print("\n=== POST /notifications/mark-all-read (D1, D2, D3) ===")
    r = requests.post(f"{API}/notifications/mark-all-read", headers=auth_headers(USER_A_TOKEN), timeout=20)
    if r.status_code != 200:
        fail("D1 status 200", f"got {r.status_code}: {r.text[:300]}")
        return None
    data = r.json()
    needed = {"unread", "last_seen"}
    if needed - set(data.keys()):
        fail("D1 shape", f"missing: {needed - set(data.keys())}, got {list(data.keys())}")
        return None
    if data["unread"] != 0:
        fail("D1 unread=0", f"got {data['unread']}")
        return None
    if not isinstance(data["last_seen"], int) or data["last_seen"] < 0:
        fail("D1 last_seen >=0 int", f"got {data['last_seen']} type={type(data['last_seen']).__name__}")
        return None
    ok(f"D1 shape {{unread:0, last_seen:{data['last_seen']}}}")
    new_last_seen = data["last_seen"]

    # D2: unread-count returns 0
    r2 = requests.get(f"{API}/notifications/unread-count", headers=auth_headers(USER_A_TOKEN), timeout=20)
    if r2.status_code != 200:
        fail("D2 unread-count 200 after mark-all-read", f"got {r2.status_code}")
        return None
    data2 = r2.json()
    if data2.get("unread") == 0:
        ok(f"D2 unread=0 after mark-all-read (last_seen={data2.get('last_seen')})")
    else:
        fail("D2 unread=0", f"got {data2}")

    # D3: persistence — verify directly in Mongo
    async def check_db_persist():
        client = AsyncIOMotorClient(MONGO_URL)
        db = client[DB_NAME]
        u = await db.users.find_one({"user_id": USER_A_ID}, {"_id": 0, "last_seen_unlocked_count": 1})
        client.close()
        return u

    u = asyncio.run(check_db_persist())
    if u and u.get("last_seen_unlocked_count") == new_last_seen:
        ok(f"D3 last_seen persisted to user document ({new_last_seen})")
    else:
        fail("D3 persistence", f"db has: {u}")

    return data


def test_isolation_user_b():
    print("\n=== ISOLATION (E1, E2) ===")
    # E1: user B has no sessions; user A has supino session
    r = requests.get(f"{API}/recovery", headers=auth_headers(USER_B_TOKEN), timeout=20)
    if r.status_code != 200:
        fail("E1 user B /recovery 200", f"got {r.status_code}: {r.text[:300]}")
        return
    data = r.json()
    muscles = data.get("muscles", [])
    if all(m["status"] == "ready" and m["hours_ago"] is None for m in muscles):
        ok(f"E1 user B all muscles ready, no history (despite user A having supino)")
    else:
        bad = [(m["muscle"], m["status"], m["hours_ago"]) for m in muscles if m["status"] != "ready" or m["hours_ago"] is not None]
        fail("E1 user B isolation", f"contaminated entries: {bad}")

    # E2: user B's unread-count should not be affected by user A's mark-all-read
    r2 = requests.get(f"{API}/notifications/unread-count", headers=auth_headers(USER_B_TOKEN), timeout=20)
    if r2.status_code != 200:
        fail("E2 user B unread-count 200", f"got {r2.status_code}")
        return
    data_b = r2.json()
    # User B's last_seen should be 0 (default), and unread should be its own unlocked_total
    if data_b["last_seen"] == 0:
        ok(f"E2 user B last_seen=0 (independent of user A) — unread={data_b['unread']}")
    else:
        fail("E2 user B last_seen=0", f"got {data_b}")
    if data_b["unread"] == data_b["unlocked_total"]:
        ok("E2 user B unread==unlocked_total (own state)")
    else:
        fail("E2 user B own unread state", f"got {data_b}")


def test_regression():
    print("\n=== REGRESSION (F1) ===")
    headers = auth_headers(USER_A_TOKEN)

    r = requests.get(f"{API}/dashboard", headers=headers, timeout=20)
    if r.status_code == 200 and isinstance(r.json(), dict):
        ok(f"F1 GET /api/dashboard 200 (keys: {len(r.json().keys())})")
    else:
        fail("F1 /api/dashboard", f"status={r.status_code} body={r.text[:300]}")

    r = requests.get(f"{API}/achievements", headers=headers, timeout=20)
    if r.status_code == 200:
        body = r.json()
        if isinstance(body, dict) and "achievements" in body:
            ok(f"F1 GET /api/achievements 200 (total={body.get('total')})")
        else:
            ok(f"F1 GET /api/achievements 200 (legacy shape: {type(body).__name__} len={len(body) if isinstance(body, list) else 'N/A'})")
    else:
        fail("F1 /api/achievements", f"status={r.status_code} body={r.text[:300]}")

    r = requests.get(f"{API}/notifications/reminders", headers=headers, timeout=20)
    if r.status_code == 200:
        ok(f"F1 GET /api/notifications/reminders 200")
    else:
        fail("F1 /api/notifications/reminders", f"status={r.status_code} body={r.text[:300]}")


def main():
    print(f"Testing against: {API}")
    print(f"User A: {USER_A_ID} (token={USER_A_TOKEN[:20]}...)")
    print(f"User B: {USER_B_ID} (will be seeded)")

    # Seed user B + reset user A
    asyncio.run(seed_user_b())
    asyncio.run(reset_user_a_to_clean_state())

    try:
        # 1. Auth tests (no/invalid bearer)
        test_auth_missing_and_invalid()

        # 2. Recovery tests — fresh user A (no sessions)
        test_recovery_user_a_no_history()

        # 3. Seed supino session for user A then re-test
        asyncio.run(seed_user_a_supino_session())
        test_recovery_user_a_after_supino()

        # 4. Notifications unread-count + mark-all-read
        test_unread_count_initial()
        test_mark_all_read_then_unread_zero()

        # 5. Isolation
        test_isolation_user_b()

        # 6. Regression
        test_regression()
    finally:
        # 7. Cleanup
        print("\n=== CLEANUP ===")
        asyncio.run(cleanup())
        print("  Cleanup done.")

    # Summary
    print("\n" + "=" * 70)
    print(f"PASSED: {len(passed)}")
    print(f"FAILED: {len(failed)}")
    if failed:
        print("\nFailures:")
        for name, detail in failed:
            print(f"  - {name}: {detail}")
        sys.exit(1)
    print("\nALL TESTS PASSED")


if __name__ == "__main__":
    main()
