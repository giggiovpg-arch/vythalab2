"""
Test DELETE /api/auth/delete-account endpoint.
- Creates a disposable test user (separate from main test user)
- Seeds dummy data across multiple collections
- Calls DELETE /api/auth/delete-account
- Validates response shape + cascade-delete in MongoDB
- Verifies original test user (test_session_fitpulse_123) is untouched
"""
import asyncio
import os
import sys
import time
from datetime import datetime, timezone, timedelta

import httpx
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
BACKEND_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"

ORIGINAL_TOKEN = "test_session_fitpulse_123"

# Disposable user
ts = int(time.time())
DISPOSABLE_USER_ID = f"delete-test-user-{ts}"
DISPOSABLE_TOKEN = f"disposable_test_token_{ts}"
DISPOSABLE_EMAIL = f"deletetest+{ts}@fitpulse.test"


async def main() -> int:
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]

    failures: list[str] = []
    passes: list[str] = []

    def check(cond: bool, label: str):
        if cond:
            passes.append(label)
            print(f"  PASS: {label}")
        else:
            failures.append(label)
            print(f"  FAIL: {label}")

    try:
        # ---- 0) Sanity: original user works BEFORE we touch anything ----
        print("\n[0] Pre-flight: Original test user /auth/me")
        async with httpx.AsyncClient(timeout=30) as hc:
            r = await hc.get(
                f"{BACKEND_URL}/auth/me",
                headers={"Authorization": f"Bearer {ORIGINAL_TOKEN}"},
            )
        check(
            r.status_code == 200,
            f"Original test user /auth/me returns 200 BEFORE test (got {r.status_code})",
        )

        # ---- 1) Create disposable user + session in MongoDB ----
        print("\n[1] Seeding disposable user + session in MongoDB")
        now = datetime.now(timezone.utc)
        await db.users.insert_one({
            "user_id": DISPOSABLE_USER_ID,
            "email": DISPOSABLE_EMAIL,
            "name": "Disposable Test User",
            "picture": "",
            "created_at": now.isoformat(),
            "nutrition_goals": {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70},
            "streak": 0,
            "level": 1,
            "xp": 0,
            "achievements": [],
        })
        await db.user_sessions.insert_one({
            "user_id": DISPOSABLE_USER_ID,
            "session_token": DISPOSABLE_TOKEN,
            "expires_at": now + timedelta(days=7),
            "created_at": now,
        })
        print(f"  Created user_id={DISPOSABLE_USER_ID}")
        print(f"  Created session_token={DISPOSABLE_TOKEN}")

        # ---- 2) Seed dummy data across collections ----
        print("\n[2] Seeding dummy data across collections")
        await db.workouts.insert_many([
            {
                "workout_id": f"wk_disp_{ts}_a",
                "user_id": DISPOSABLE_USER_ID,
                "name": "Disposable Push Day",
                "exercises": [{"name": "Bench Press", "sets": 3, "reps": 10}],
                "created_at": now.isoformat(),
            },
            {
                "workout_id": f"wk_disp_{ts}_b",
                "user_id": DISPOSABLE_USER_ID,
                "name": "Disposable Leg Day",
                "exercises": [{"name": "Squat", "sets": 3, "reps": 8}],
                "created_at": now.isoformat(),
            },
        ])
        await db.workout_sessions.insert_one({
            "session_id": f"ws_disp_{ts}",
            "user_id": DISPOSABLE_USER_ID,
            "workout_name": "Disposable Push Day",
            "exercises": [{"exercise_name": "Bench Press", "sets": [{"weight": 80, "reps": 10, "completed": True, "rpe": 7}]}],
            "created_at": now.isoformat(),
        })
        await db.meals.insert_one({
            "meal_id": f"ml_disp_{ts}",
            "user_id": DISPOSABLE_USER_ID,
            "meal_type": "lunch",
            "items": [{"name": "Frango", "calories": 300, "protein": 30, "carbs": 0, "fat": 5}],
            "total_calories": 300,
            "total_protein": 30,
            "total_carbs": 0,
            "total_fat": 5,
            "date": now.date().isoformat(),
            "created_at": now.isoformat(),
        })
        await db.body_measurements.insert_one({
            "measurement_id": f"bm_disp_{ts}",
            "user_id": DISPOSABLE_USER_ID,
            "weight": 75.5,
            "body_fat": 18.0,
            "muscle_mass": 35.0,
            "date": now.date().isoformat(),
            "created_at": now.isoformat(),
        })
        await db.water_intake.insert_one({
            "user_id": DISPOSABLE_USER_ID,
            "date": now.date().isoformat(),
            "cups": 5,
            "updated_at": now.isoformat(),
        })
        await db.personal_records.insert_one({
            "user_id": DISPOSABLE_USER_ID,
            "exercise_name": "Bench Press",
            "weight": 100,
            "weight_reps": 5,
            "weight_date": now.date().isoformat(),
            "e1rm": 116.6,
        })
        print("  Seeded: 2 workouts, 1 workout_session, 1 meal, 1 measurement, 1 water_intake, 1 personal_record")

        # Quick verify seed
        seed_counts = {
            "users": await db.users.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "user_sessions": await db.user_sessions.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "workouts": await db.workouts.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "workout_sessions": await db.workout_sessions.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "meals": await db.meals.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "body_measurements": await db.body_measurements.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "water_intake": await db.water_intake.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "personal_records": await db.personal_records.count_documents({"user_id": DISPOSABLE_USER_ID}),
        }
        print(f"  Seed counts: {seed_counts}")
        check(seed_counts["users"] == 1, "users seeded correctly (1)")
        check(seed_counts["user_sessions"] == 1, "user_sessions seeded correctly (1)")
        check(seed_counts["workouts"] == 2, "workouts seeded correctly (2)")

        # ---- 2.5) Sanity: disposable token can call /auth/me ----
        print("\n[2.5] Disposable token /auth/me sanity")
        async with httpx.AsyncClient(timeout=30) as hc:
            r = await hc.get(
                f"{BACKEND_URL}/auth/me",
                headers={"Authorization": f"Bearer {DISPOSABLE_TOKEN}"},
            )
        check(
            r.status_code == 200 and r.json().get("user_id") == DISPOSABLE_USER_ID,
            f"Disposable token /auth/me 200 with correct user_id (got {r.status_code})",
        )

        # ---- 3) Call DELETE /api/auth/delete-account ----
        print("\n[3] Calling DELETE /api/auth/delete-account with disposable token")
        async with httpx.AsyncClient(timeout=30) as hc:
            r = await hc.delete(
                f"{BACKEND_URL}/auth/delete-account",
                headers={"Authorization": f"Bearer {DISPOSABLE_TOKEN}"},
            )
        print(f"  Status: {r.status_code}")
        try:
            body = r.json()
            print(f"  Body: {body}")
        except Exception:
            body = {}
            print(f"  Raw: {r.text[:500]}")

        check(r.status_code == 200, f"DELETE returns HTTP 200 (got {r.status_code})")
        check(
            body.get("message") == "Account deleted successfully",
            f"Response message == 'Account deleted successfully' (got {body.get('message')!r})",
        )
        deleted = body.get("deleted") or {}
        check(isinstance(deleted, dict) and len(deleted) > 0, "Response contains 'deleted' map")

        # Validate counts in deleted map
        check(deleted.get("users") == 1, f"deleted.users == 1 (got {deleted.get('users')})")
        check(deleted.get("user_sessions") == 1, f"deleted.user_sessions == 1 (got {deleted.get('user_sessions')})")
        check(deleted.get("workouts") == 2, f"deleted.workouts == 2 (got {deleted.get('workouts')})")
        check(deleted.get("workout_sessions") == 1, f"deleted.workout_sessions == 1 (got {deleted.get('workout_sessions')})")
        check(deleted.get("meals") == 1, f"deleted.meals == 1 (got {deleted.get('meals')})")
        check(deleted.get("body_measurements") == 1, f"deleted.body_measurements == 1 (got {deleted.get('body_measurements')})")
        check(deleted.get("water_intake") == 1, f"deleted.water_intake == 1 (got {deleted.get('water_intake')})")
        check(deleted.get("personal_records") == 1, f"deleted.personal_records == 1 (got {deleted.get('personal_records')})")

        # ---- 4) Verify cascade in MongoDB ----
        print("\n[4] Verifying cascade-delete in MongoDB")
        post_counts = {
            "users": await db.users.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "user_sessions": await db.user_sessions.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "workouts": await db.workouts.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "workout_sessions": await db.workout_sessions.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "meals": await db.meals.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "body_measurements": await db.body_measurements.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "water_intake": await db.water_intake.count_documents({"user_id": DISPOSABLE_USER_ID}),
            "personal_records": await db.personal_records.count_documents({"user_id": DISPOSABLE_USER_ID}),
        }
        print(f"  Post-delete counts: {post_counts}")
        for name, count in post_counts.items():
            check(count == 0, f"{name} fully cascaded (count=0, got {count})")

        # find_one returns None checks (review request literal)
        u = await db.users.find_one({"user_id": DISPOSABLE_USER_ID})
        check(u is None, "db.users.find_one returns None")
        s = await db.user_sessions.find_one({"user_id": DISPOSABLE_USER_ID})
        check(s is None, "db.user_sessions.find_one returns None")

        # ---- 5) Verify auth fails after deletion ----
        print("\n[5] Verifying disposable token /auth/me now fails")
        async with httpx.AsyncClient(timeout=30) as hc:
            r = await hc.get(
                f"{BACKEND_URL}/auth/me",
                headers={"Authorization": f"Bearer {DISPOSABLE_TOKEN}"},
            )
        print(f"  Status: {r.status_code}, body: {r.text[:200]}")
        check(
            r.status_code == 401,
            f"Disposable token /auth/me returns 401 after deletion (got {r.status_code})",
        )

        # ---- 6) Verify original test user is UNTOUCHED ----
        print("\n[6] Verifying original test user untouched")
        async with httpx.AsyncClient(timeout=30) as hc:
            r = await hc.get(
                f"{BACKEND_URL}/auth/me",
                headers={"Authorization": f"Bearer {ORIGINAL_TOKEN}"},
            )
        print(f"  Status: {r.status_code}")
        check(
            r.status_code == 200,
            f"Original test user /auth/me still returns 200 (got {r.status_code})",
        )
        if r.status_code == 200:
            j = r.json()
            check(
                j.get("user_id") == "test-user-fitpulse",
                f"Original user_id preserved (got {j.get('user_id')})",
            )

    finally:
        # ---- 7) Cleanup safeguard ----
        print("\n[7] Final cleanup safeguard for disposable user")
        for col_name in [
            "users", "user_sessions", "workouts", "workout_sessions",
            "run_sessions", "meals", "body_measurements", "water_intake",
            "supplements", "supplement_log", "personal_records",
            "schedules", "custom_reminders", "notification_prefs",
            "ai_usage", "iap_purchases",
        ]:
            try:
                res = await db[col_name].delete_many({"user_id": DISPOSABLE_USER_ID})
                if res.deleted_count:
                    print(f"  cleaned {col_name}: {res.deleted_count}")
            except Exception as e:
                print(f"  cleanup error on {col_name}: {e}")

    print("\n" + "=" * 60)
    print(f"PASSES: {len(passes)}")
    print(f"FAILURES: {len(failures)}")
    if failures:
        print("\nFailed checks:")
        for f in failures:
            print(f"  - {f}")
    return 0 if not failures else 1


if __name__ == "__main__":
    rc = asyncio.run(main())
    sys.exit(rc)
