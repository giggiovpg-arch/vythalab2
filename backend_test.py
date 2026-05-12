"""Backend tests for GET /api/insights/history (Dashboard sparklines feed).

Covers:
1) Auth — 401 without Bearer.
2) Happy path with days=7 — shape, lengths, date alignment, readiness range.
3) Boundary clamps — days=1, 30, 100 (clamped to 30), 0 (clamped to 1).
4) Seeded data — workout-session, run, meal contribute to today's bucket.
5) Fresh user with no data — zeros + readiness=75.

Cleanup: all seeded docs (workout-sessions, runs, meals) and the secondary
test user are removed at the end.
"""
import asyncio
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List

import httpx
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
PRIMARY_USER_ID = "test-user-fitpulse"
PRIMARY_TOKEN = "test_session_fitpulse_123"

# Secondary user for the "no data" case
SECONDARY_USER_ID = f"test-user-insights-empty-{uuid.uuid4().hex[:6]}"
SECONDARY_EMAIL = f"empty-{uuid.uuid4().hex[:6]}@fitpulse.test"
SECONDARY_TOKEN = f"test_session_insights_empty_{uuid.uuid4().hex[:8]}"

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

results: List[Dict[str, Any]] = []


def record(test_id: str, ok: bool, detail: str = ""):
    status = "PASS" if ok else "FAIL"
    results.append({"id": test_id, "ok": ok, "detail": detail})
    print(f"  [{status}] {test_id}  {detail}")


async def seed_secondary_user(db) -> None:
    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"user_id": SECONDARY_USER_ID},
        {"$set": {
            "user_id": SECONDARY_USER_ID,
            "email": SECONDARY_EMAIL,
            "name": "Empty Insights User",
            "is_pro": False,
            "created_at": now.isoformat(),
            "streak": 0,
            "level": 1,
            "xp": 0,
        }},
        upsert=True,
    )
    await db.user_sessions.update_one(
        {"session_token": SECONDARY_TOKEN},
        {"$set": {
            "session_token": SECONDARY_TOKEN,
            "user_id": SECONDARY_USER_ID,
            "expires_at": (now + timedelta(days=7)).isoformat(),
            "created_at": now.isoformat(),
        }},
        upsert=True,
    )


async def cleanup_secondary_user(db) -> None:
    await db.user_sessions.delete_many({"session_token": SECONDARY_TOKEN})
    await db.users.delete_many({"user_id": SECONDARY_USER_ID})
    await db.workout_sessions.delete_many({"user_id": SECONDARY_USER_ID})
    await db.run_sessions.delete_many({"user_id": SECONDARY_USER_ID})
    await db.meals.delete_many({"user_id": SECONDARY_USER_ID})


def auth_headers(token: str = PRIMARY_TOKEN) -> Dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def shape_check(j: Dict[str, Any], expected_len: int) -> List[str]:
    """Return list of error messages — empty list == perfect shape."""
    errors = []
    required_keys = {
        "dates", "workouts", "volume_kg", "kcal_burned",
        "sleep_min", "resting_hr", "readiness", "protein_g", "calories",
    }
    missing = required_keys - set(j.keys())
    if missing:
        errors.append(f"missing keys: {missing}")
        return errors
    for k in required_keys:
        v = j[k]
        if not isinstance(v, list):
            errors.append(f"{k} not list (got {type(v).__name__})")
            continue
        if len(v) != expected_len:
            errors.append(f"{k} length {len(v)} != {expected_len}")
    for r in j.get("readiness", []):
        if not isinstance(r, int) or r < 0 or r > 100:
            errors.append(f"readiness out-of-range: {r}")
            break
    for d in j.get("dates", []):
        try:
            datetime.strptime(d, "%Y-%m-%d")
        except Exception:
            errors.append(f"bad date format: {d}")
            break
    return errors


async def run_tests():
    db_client = AsyncIOMotorClient(MONGO_URL)
    db = db_client[DB_NAME]

    print("\n=== SETUP ===")
    await seed_secondary_user(db)
    print(f"  seeded secondary user {SECONDARY_USER_ID}")

    seeded_workout_ids: List[str] = []
    seeded_run_ids: List[str] = []
    seeded_meal_ids: List[str] = []

    async with httpx.AsyncClient(timeout=30.0) as client:
        # ---- 1. AUTH ----
        print("\n=== 1) AUTH ===")
        r = await client.get(f"{BASE_URL}/insights/history?days=7")
        record("1.1 no_token_401", r.status_code == 401,
               f"status={r.status_code}")

        # ---- 2. HAPPY PATH days=7 ----
        print("\n=== 2) HAPPY PATH days=7 ===")
        r = await client.get(f"{BASE_URL}/insights/history?days=7",
                             headers=auth_headers())
        record("2.1 status_200", r.status_code == 200,
               f"status={r.status_code}")
        if r.status_code == 200:
            j = r.json()
            errors = shape_check(j, 7)
            record("2.2 shape_lengths_7", len(errors) == 0,
                   "; ".join(errors) if errors
                   else "all 9 arrays len=7, readiness 0..100")
            today = datetime.now(timezone.utc).date()
            expected_first = (today - timedelta(days=6)).isoformat()
            expected_last = today.isoformat()
            record("2.3 dates_first_is_today_minus_6",
                   j["dates"][0] == expected_first,
                   f"got {j['dates'][0]} expected {expected_first}")
            record("2.4 dates_last_is_today",
                   j["dates"][6] == expected_last,
                   f"got {j['dates'][6]} expected {expected_last}")
            record("2.5 dates_strictly_increasing",
                   all(j["dates"][i] < j["dates"][i + 1] for i in range(6)),
                   f"dates={j['dates']}")
            rh_ok = all(v is None or isinstance(v, int)
                        for v in j["resting_hr"])
            record("2.6 resting_hr_int_or_null", rh_ok,
                   f"resting_hr={j['resting_hr']}")

        # ---- 3. BOUNDARY CLAMPS ----
        print("\n=== 3) BOUNDARY CLAMPS ===")
        for days_query, expected_len, tid in [
            (1, 1, "3.1 days=1"),
            (30, 30, "3.2 days=30"),
            (100, 30, "3.3 days=100_clamped_to_30"),
            (0, 1, "3.4 days=0_clamped_to_1"),
        ]:
            r = await client.get(
                f"{BASE_URL}/insights/history?days={days_query}",
                headers=auth_headers(),
            )
            ok = r.status_code == 200
            detail = f"status={r.status_code}"
            if ok:
                j = r.json()
                keys = ("dates", "workouts", "volume_kg", "kcal_burned",
                        "sleep_min", "resting_hr", "readiness",
                        "protein_g", "calories")
                lengths = {k: len(j.get(k, [])) for k in keys}
                ok = all(v == expected_len for v in lengths.values())
                detail = (f"all arrays len={expected_len}" if ok
                          else f"lengths={lengths}")
            record(tid, ok, detail)

        # ---- 4. SEEDED DATA ----
        print("\n=== 4) SEEDED DATA ===")
        r = await client.get(f"{BASE_URL}/insights/history?days=7",
                             headers=auth_headers())
        baseline = r.json()
        b_workouts = baseline["workouts"][6]
        b_volume = baseline["volume_kg"][6]
        b_kcal = baseline["kcal_burned"][6]
        b_calories = baseline["calories"][6]
        b_protein = baseline["protein_g"][6]
        print(f"  baseline today: workouts={b_workouts}, vol={b_volume}, "
              f"kcal={b_kcal}, food_cal={b_calories}, prot={b_protein}")

        # 4a) workout-session
        ws_payload = {
            "workout_id": f"wk_test_{uuid.uuid4().hex[:6]}",
            "workout_name": "Insights Test Push Day",
            "exercises": [{
                "exercise_name": "Insights Test Bench Press",
                "sets": [
                    {"set_number": 1, "reps": 10, "weight": 80.0,
                     "completed": True},
                    {"set_number": 2, "reps": 10, "weight": 80.0,
                     "completed": True},
                    {"set_number": 3, "reps": 10, "weight": 80.0,
                     "completed": True},
                ],
            }],
            "total_volume": 4000.0,
            "duration_minutes": 45,
        }
        r = await client.post(f"{BASE_URL}/workout-sessions",
                              json=ws_payload, headers=auth_headers())
        if r.status_code == 200:
            seeded_workout_ids.append(r.json()["session_id"])
            record("4.0a workout_session_created", True,
                   f"session_id={r.json()['session_id']}")
        else:
            record("4.0a workout_session_created", False,
                   f"status={r.status_code} body={r.text[:200]}")

        await asyncio.sleep(0.3)
        r = await client.get(f"{BASE_URL}/insights/history?days=7",
                             headers=auth_headers())
        j1 = r.json()
        record("4a.1 workouts_today_bumped_by_1",
               j1["workouts"][6] == b_workouts + 1,
               f"baseline={b_workouts} got={j1['workouts'][6]}")
        delta_vol = j1["volume_kg"][6] - b_volume
        record("4a.2 volume_today_bumped_by_4000",
               abs(delta_vol - 4000.0) < 0.5,
               f"delta_volume={delta_vol}")
        delta_kcal = j1["kcal_burned"][6] - b_kcal
        record("4a.3 kcal_today_bumped_by_at_least_225",
               delta_kcal >= 225.0 - 0.5,
               f"delta_kcal={delta_kcal}")

        # 4b) run
        run_payload = {
            "distance_km": 5.0,
            "duration_seconds": 1800,
            "calories_burned": 300.0,
            "route_points": [],
        }
        r = await client.post(f"{BASE_URL}/runs", json=run_payload,
                              headers=auth_headers())
        if r.status_code == 200:
            seeded_run_ids.append(r.json()["run_id"])
            record("4.0b run_created", True,
                   f"run_id={r.json()['run_id']}")
        else:
            record("4.0b run_created", False,
                   f"status={r.status_code} body={r.text[:200]}")

        await asyncio.sleep(0.3)
        r = await client.get(f"{BASE_URL}/insights/history?days=7",
                             headers=auth_headers())
        j2 = r.json()
        delta_kcal_after_run = j2["kcal_burned"][6] - j1["kcal_burned"][6]
        record("4b.1 kcal_bumped_by_300_after_run",
               abs(delta_kcal_after_run - 300.0) < 0.5,
               f"delta_kcal_after_run={delta_kcal_after_run}")

        # 4c) meal
        meal_payload = {
            "meal_type": "lunch",
            "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "items": [{
                "name": "Insights Test Chicken Bowl",
                "calories": 600.0,
                "protein": 40.0,
                "carbs": 50.0,
                "fat": 20.0,
            }],
        }
        r = await client.post(f"{BASE_URL}/meals", json=meal_payload,
                              headers=auth_headers())
        if r.status_code == 200:
            seeded_meal_ids.append(r.json()["meal_id"])
            record("4.0c meal_created", True,
                   f"meal_id={r.json()['meal_id']}")
        else:
            record("4.0c meal_created", False,
                   f"status={r.status_code} body={r.text[:200]}")

        await asyncio.sleep(0.3)
        r = await client.get(f"{BASE_URL}/insights/history?days=7",
                             headers=auth_headers())
        j3 = r.json()
        delta_cal = j3["calories"][6] - b_calories
        record("4c.1 calories_today_bumped_by_600",
               abs(delta_cal - 600.0) < 0.5,
               f"delta_calories={delta_cal}")
        delta_prot = j3["protein_g"][6] - b_protein
        record("4c.2 protein_today_bumped_by_40",
               abs(delta_prot - 40.0) < 0.5,
               f"delta_protein={delta_prot}")

        # ---- 5. FRESH USER, NO DATA ----
        print("\n=== 5) FRESH USER (NO DATA) ===")
        r = await client.get(f"{BASE_URL}/insights/history?days=7",
                             headers=auth_headers(SECONDARY_TOKEN))
        record("5.1 status_200_fresh", r.status_code == 200,
               f"status={r.status_code}")
        if r.status_code == 200:
            j = r.json()
            errors = shape_check(j, 7)
            record("5.2 shape_lengths_7_fresh", len(errors) == 0,
                   "; ".join(errors) if errors else "shape ok")
            record("5.3 workouts_all_zero", j["workouts"] == [0] * 7,
                   f"workouts={j['workouts']}")
            record("5.4 volume_all_zero",
                   all(v == 0 for v in j["volume_kg"]),
                   f"volume_kg={j['volume_kg']}")
            record("5.5 kcal_all_zero",
                   all(v == 0 for v in j["kcal_burned"]),
                   f"kcal_burned={j['kcal_burned']}")
            record("5.6 sleep_all_zero", j["sleep_min"] == [0] * 7,
                   f"sleep_min={j['sleep_min']}")
            record("5.7 resting_hr_all_null",
                   all(v is None for v in j["resting_hr"]),
                   f"resting_hr={j['resting_hr']}")
            record("5.8 protein_all_zero",
                   all(v == 0 for v in j["protein_g"]),
                   f"protein_g={j['protein_g']}")
            record("5.9 calories_all_zero",
                   all(v == 0 for v in j["calories"]),
                   f"calories={j['calories']}")
            record("5.10 readiness_default_75",
                   j["readiness"] == [75] * 7,
                   f"readiness={j['readiness']}")

        # ---- CLEANUP ----
        print("\n=== CLEANUP ===")
        for sid in seeded_workout_ids:
            await db.workout_sessions.delete_many({"session_id": sid})
        for rid in seeded_run_ids:
            await db.run_sessions.delete_many({"run_id": rid})
        for mid in seeded_meal_ids:
            r = await client.delete(f"{BASE_URL}/meals/{mid}",
                                    headers=auth_headers())
            if r.status_code != 200:
                await db.meals.delete_many({"meal_id": mid})
        await db.personal_records.delete_many({
            "user_id": PRIMARY_USER_ID,
            "exercise_name": "Insights Test Bench Press",
        })
        print(f"  deleted {len(seeded_workout_ids)} session(s), "
              f"{len(seeded_run_ids)} run(s), "
              f"{len(seeded_meal_ids)} meal(s)")

        await cleanup_secondary_user(db)
        print(f"  removed secondary user {SECONDARY_USER_ID}")

    db_client.close()

    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    passed = sum(1 for x in results if x["ok"])
    total = len(results)
    print(f"PASSED: {passed}/{total}")
    failed = [x for x in results if not x["ok"]]
    if failed:
        print("\nFAILED:")
        for f in failed:
            print(f"  - {f['id']}: {f['detail']}")
    return passed, total, failed


if __name__ == "__main__":
    p, t, failed = asyncio.run(run_tests())
    sys.exit(0 if not failed else 1)
