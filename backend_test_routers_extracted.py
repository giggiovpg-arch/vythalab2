"""Smoke test for auth, workouts, nutrition router extractions.

Tests external URL with Bearer token for test-user-fitpulse.
"""
import os
import sys
import time
import json
import asyncio
from datetime import datetime, timezone

import requests
from motor.motor_asyncio import AsyncIOMotorClient

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

passed = []
failed = []

def assert_eq(name, cond, detail=""):
    if cond:
        passed.append(name)
        print(f"  ✅ {name}")
    else:
        failed.append((name, detail))
        print(f"  ❌ {name}  -- {detail}")

def section(t):
    print(f"\n=== {t} ===")


async def reset_user_to_free():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    await db.users.update_one(
        {"user_id": "test-user-fitpulse"},
        {"$set": {"is_pro": False}, "$unset": {"pro_expiry_date": ""}}
    )
    client.close()


async def cleanup_test_data(workout_ids=None, session_ids=None, meal_ids=None, pr_names=None):
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    if workout_ids:
        for wid in workout_ids:
            await db.workouts.delete_many({"workout_id": wid})
    if session_ids:
        for sid in session_ids:
            await db.workout_sessions.delete_many({"session_id": sid})
    if meal_ids:
        for mid in meal_ids:
            await db.meals.delete_many({"meal_id": mid})
    if pr_names:
        for pn in pr_names:
            await db.personal_records.delete_many({"user_id": "test-user-fitpulse", "exercise_name": pn})
    client.close()


def main():
    asyncio.run(reset_user_to_free())

    created_workout_id = None
    created_session_id = None
    created_meal_id = None
    test_exercise_name = f"TestExercise_{int(time.time())}"

    # 1) AUTH
    section("1. AUTH ROUTER")
    r = requests.get(f"{BASE}/auth/me", headers=H, timeout=15)
    assert_eq("GET /auth/me → 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    me = r.json() if r.status_code == 200 else {}
    assert_eq("GET /auth/me has user_id", me.get("user_id") == "test-user-fitpulse", f"got={me.get('user_id')}")
    assert_eq("GET /auth/me has is_pro=False", me.get("is_pro") is False)

    r = requests.post(f"{BASE}/auth/logout", headers=H, timeout=15)
    assert_eq("POST /auth/logout → 200", r.status_code == 200, f"status={r.status_code}")

    # auth/me should still work via Bearer token (logout only clears cookie)
    r = requests.get(f"{BASE}/auth/me", headers=H, timeout=15)
    assert_eq("GET /auth/me after logout still 200 (Bearer)", r.status_code == 200)

    # 2) WORKOUTS
    section("2. WORKOUTS ROUTER")
    # First clean existing workouts to make 4th-workout-403 test deterministic
    asyncio.run(_clean_all_workouts())

    payload = {
        "name": "Smoke Test Push Day",
        "exercises": [
            {"name": "Supino Reto", "sets": 4, "reps": 8, "weight": 60, "rest_seconds": 90},
            {"name": test_exercise_name, "sets": 3, "reps": 10, "weight": 50, "rest_seconds": 60},
        ],
        "day_of_week": "mon",
    }
    r = requests.post(f"{BASE}/workouts", headers=H, json=payload, timeout=15)
    assert_eq("POST /workouts → 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    w = r.json() if r.status_code == 200 else {}
    created_workout_id = w.get("workout_id")
    assert_eq("POST /workouts returns workout_id", bool(created_workout_id) and created_workout_id.startswith("wk_"))

    r = requests.get(f"{BASE}/workouts", headers=H, timeout=15)
    assert_eq("GET /workouts → 200", r.status_code == 200)
    wlist = r.json() if r.status_code == 200 else []
    assert_eq("GET /workouts includes created", any(w.get("workout_id") == created_workout_id for w in wlist))

    # PUT
    upd = {**payload, "name": "Smoke Test Push Day v2"}
    r = requests.put(f"{BASE}/workouts/{created_workout_id}", headers=H, json=upd, timeout=15)
    assert_eq("PUT /workouts/{id} → 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    if r.status_code == 200:
        assert_eq("PUT renamed correctly", r.json().get("name") == "Smoke Test Push Day v2")

    # Workout session with PR
    asyncio.run(cleanup_test_data(pr_names=[test_exercise_name]))
    session_payload = {
        "workout_id": created_workout_id,
        "workout_name": "Smoke Test Push Day v2",
        "exercises": [
            {
                "exercise_name": test_exercise_name,
                "sets": [
                    {"set_number": 1, "reps": 10, "weight": 50, "completed": True}
                ],
            }
        ],
        "total_volume": 500,
        "duration_minutes": 10,
    }
    r = requests.post(f"{BASE}/workout-sessions", headers=H, json=session_payload, timeout=20)
    assert_eq("POST /workout-sessions → 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    s = r.json() if r.status_code == 200 else {}
    created_session_id = s.get("session_id")
    assert_eq("POST /workout-sessions returns session_id (ws_)", bool(created_session_id) and created_session_id.startswith("ws_"))
    prs = s.get("prs_hit", [])
    assert_eq(
        "PR detection populated prs_hit",
        isinstance(prs, list) and len(prs) >= 1 and any(p.get("exercise_name") == test_exercise_name for p in prs),
        f"prs_hit={prs}",
    )

    r = requests.get(f"{BASE}/workout-sessions", headers=H, timeout=15)
    assert_eq("GET /workout-sessions → 200", r.status_code == 200)
    slist = r.json() if r.status_code == 200 else []
    assert_eq("GET /workout-sessions includes created", any(s.get("session_id") == created_session_id for s in slist))

    r = requests.get(f"{BASE}/exercise-history/{test_exercise_name}", headers=H, timeout=15)
    assert_eq("GET /exercise-history/{name} → 200", r.status_code == 200)
    hist = r.json() if r.status_code == 200 else []
    assert_eq("exercise-history returns list with entry", isinstance(hist, list) and len(hist) >= 1)

    r = requests.get(f"{BASE}/personal-records", headers=H, timeout=15)
    assert_eq("GET /personal-records → 200", r.status_code == 200)
    plist = r.json() if r.status_code == 200 else []
    assert_eq(
        "personal-records includes test exercise",
        any(p.get("exercise_name") == test_exercise_name for p in plist),
        f"records exercise_names={[p.get('exercise_name') for p in plist[:5]]}",
    )

    # FREE 4th-workout limit
    # We already have 1 saved workout. Add 2 more, then attempt 4th.
    workout_ids_extra = []
    for i in range(2):
        r = requests.post(f"{BASE}/workouts", headers=H, json={**payload, "name": f"Smoke W{i+2}"}, timeout=15)
        if r.status_code == 200:
            workout_ids_extra.append(r.json().get("workout_id"))
    # 4th attempt
    r = requests.post(f"{BASE}/workouts", headers=H, json={**payload, "name": "Smoke W4"}, timeout=15)
    assert_eq(
        "Free user 4th workout → 403 WORKOUT_LIMIT_REACHED",
        r.status_code == 403 and "WORKOUT_LIMIT_REACHED" in r.text,
        f"status={r.status_code} body={r.text[:200]}",
    )

    # DELETE primary workout
    r = requests.delete(f"{BASE}/workouts/{created_workout_id}", headers=H, timeout=15)
    assert_eq("DELETE /workouts/{id} → 200", r.status_code == 200, f"status={r.status_code}")

    # 3) NUTRITION + DASHBOARD
    section("3. NUTRITION + DASHBOARD ROUTER")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    meal_payload = {
        "meal_type": "snack",
        "items": [
            {"name": "Smoke Test Snack", "calories": 100, "protein": 10, "carbs": 5, "fat": 3}
        ],
        "date": today,
    }
    r = requests.post(f"{BASE}/meals", headers=H, json=meal_payload, timeout=15)
    assert_eq("POST /meals → 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    m = r.json() if r.status_code == 200 else {}
    created_meal_id = m.get("meal_id")
    assert_eq("POST /meals returns meal_id (ml_)", bool(created_meal_id) and created_meal_id.startswith("ml_"))
    assert_eq("POST /meals total_calories=100", m.get("total_calories") == 100)

    r = requests.get(f"{BASE}/meals", headers=H, timeout=15)
    assert_eq("GET /meals → 200", r.status_code == 200)
    mlist = r.json() if r.status_code == 200 else []
    assert_eq("GET /meals includes created", any(m.get("meal_id") == created_meal_id for m in mlist))

    r = requests.get(f"{BASE}/nutrition/daily", headers=H, timeout=15)
    assert_eq("GET /nutrition/daily → 200", r.status_code == 200)
    nd = r.json() if r.status_code == 200 else {}
    assert_eq(
        "nutrition/daily shape (totals/goals/date/meals)",
        all(k in nd for k in ("totals", "goals", "date", "meals")),
        f"keys={list(nd.keys())}",
    )
    if "totals" in nd:
        assert_eq("nutrition/daily totals has all 4 macros", all(k in nd["totals"] for k in ("calories", "protein", "carbs", "fat")))

    goals_payload = {"calories": 2200, "protein": 160, "carbs": 240, "fat": 75}
    r = requests.put(f"{BASE}/nutrition/goals", headers=H, json=goals_payload, timeout=15)
    assert_eq("PUT /nutrition/goals → 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    if r.status_code == 200:
        g = r.json()
        assert_eq("PUT /nutrition/goals echoes calories=2200", g.get("calories") == 2200)

    r = requests.get(f"{BASE}/dashboard", headers=H, timeout=15)
    assert_eq("GET /dashboard → 200", r.status_code == 200)
    d = r.json() if r.status_code == 200 else {}
    required = ["workouts_this_week", "today_calories", "streak", "level", "xp", "level_name"]
    missing = [k for k in required if k not in d]
    assert_eq("/dashboard has expected keys", not missing, f"missing={missing}")

    # DELETE meal
    r = requests.delete(f"{BASE}/meals/{created_meal_id}", headers=H, timeout=15)
    assert_eq("DELETE /meals/{id} → 200", r.status_code == 200)

    # 4) REGRESSION (previously extracted routers)
    section("4. REGRESSION — water/runs/schedule/weekly-goals")
    for endpoint in ["/water", "/runs", "/schedule", "/weekly-goals"]:
        r = requests.get(f"{BASE}{endpoint}", headers=H, timeout=15)
        assert_eq(f"GET {endpoint} → 200", r.status_code == 200, f"status={r.status_code} body={r.text[:120]}")

    # CLEANUP
    section("CLEANUP")
    asyncio.run(cleanup_test_data(
        workout_ids=[created_workout_id] + workout_ids_extra if created_workout_id else workout_ids_extra,
        session_ids=[created_session_id] if created_session_id else None,
        meal_ids=[created_meal_id] if created_meal_id else None,
        pr_names=[test_exercise_name],
    ))
    # reset goals to default
    requests.put(f"{BASE}/nutrition/goals", headers=H, json={"calories": 2000, "protein": 150, "carbs": 250, "fat": 70}, timeout=15)
    print("  cleanup done")

    # SUMMARY
    print(f"\n=== RESULTS: {len(passed)} passed, {len(failed)} failed ===")
    if failed:
        for n, d in failed:
            print(f"  ❌ {n}  -- {d}")
        sys.exit(1)
    print("All assertions PASS")


async def _clean_all_workouts():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    await db.workouts.delete_many({"user_id": "test-user-fitpulse"})
    client.close()


if __name__ == "__main__":
    main()
