"""
FitPulse Freemium Backend Tests
Tests feature gating, subscription flow (IAP), and existing endpoints.
"""
import asyncio
import os
import sys
from datetime import datetime, timezone, timedelta

import httpx
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}

MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "fitpulse_db"

results = []  # list of (name, passed, details)

def record(name, passed, details=""):
    results.append((name, passed, details))
    status = "PASS" if passed else "FAIL"
    print(f"[{status}] {name}")
    if details and not passed:
        print(f"        -> {details}")

async def reset_state(db, keep_purchases=False):
    """Reset user + ai_usage + workouts + measurements + optionally iap_purchases."""
    await db.users.update_one(
        {"user_id": USER_ID},
        {"$set": {"is_pro": False, "pro_expiry_date": None, "pro_product_id": None}}
    )
    await db.ai_usage.delete_many({"user_id": USER_ID})
    await db.workouts.delete_many({"user_id": USER_ID})
    await db.body_measurements.delete_many({"user_id": USER_ID})
    if not keep_purchases:
        await db.iap_purchases.delete_many({"user_id": USER_ID})

async def main():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]

    # Starting clean state
    await reset_state(db)

    async with httpx.AsyncClient(timeout=30.0, verify=True) as http:

        # -------- 1. subscription/plans --------
        try:
            r = await http.get(f"{BASE_URL}/subscription/plans")
            ok = r.status_code == 200
            data = r.json() if ok else {}
            plans = data.get("plans", [])
            ids = [p.get("product_id") for p in plans]
            monthly = next((p for p in plans if p.get("product_id") == "fitpulse_pro_monthly"), None)
            yearly = next((p for p in plans if p.get("product_id") == "fitpulse_pro_yearly"), None)
            passed = (
                ok
                and "fitpulse_pro_monthly" in ids
                and "fitpulse_pro_yearly" in ids
                and monthly and monthly.get("price_text") == "R$ 9,90" and monthly.get("billing_period_days") == 30
                and yearly and yearly.get("price_text") == "R$ 99,90" and yearly.get("billing_period_days") == 365
            )
            record("1. GET /api/subscription/plans", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("1. GET /api/subscription/plans", False, str(e))

        # -------- 2. /auth/me includes is_pro + pro_expiry_date --------
        try:
            r = await http.get(f"{BASE_URL}/auth/me", headers=HEADERS)
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = ok and ("is_pro" in data) and ("pro_expiry_date" in data) and data.get("is_pro") is False and data.get("pro_expiry_date") is None
            record("2. GET /api/auth/me includes is_pro/pro_expiry_date", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("2. GET /api/auth/me", False, str(e))

        # -------- 3. subscription/status --------
        try:
            r = await http.get(f"{BASE_URL}/subscription/status", headers=HEADERS)
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = ok and data.get("is_pro") is False and data.get("pro_expiry_date") is None
            record("3. GET /api/subscription/status (free)", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("3. GET /api/subscription/status", False, str(e))

        # -------- 4. ai/usage initial --------
        try:
            r = await http.get(f"{BASE_URL}/ai/usage", headers=HEADERS)
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = ok and data.get("count") == 0 and data.get("limit") == 3 and data.get("is_pro") is False
            record("4. GET /api/ai/usage (fresh free)", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("4. GET /api/ai/usage", False, str(e))

        # -------- 5. AI limit guard (directly seed 3 usages) --------
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        await db.ai_usage.update_one(
            {"user_id": USER_ID, "date": today},
            {"$set": {"user_id": USER_ID, "date": today, "count": 3}},
            upsert=True,
        )
        # 5a. generate-workout
        try:
            r = await http.post(
                f"{BASE_URL}/ai/generate-workout",
                headers=HEADERS,
                json={"goal": "hypertrophy", "equipment": ["bodyweight"], "duration_minutes": 30, "experience_level": "beginner"},
            )
            data = {}
            try:
                data = r.json()
            except Exception:
                pass
            passed = r.status_code == 403 and data.get("detail") == "AI_LIMIT_REACHED"
            record("5a. POST /api/ai/generate-workout -> 403 AI_LIMIT_REACHED", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("5a. POST /api/ai/generate-workout", False, str(e))

        # 5b. generate-recipe
        try:
            r = await http.post(
                f"{BASE_URL}/ai/generate-recipe",
                headers=HEADERS,
                json={"ingredients": ["chicken", "rice"]},
            )
            data = {}
            try:
                data = r.json()
            except Exception:
                pass
            passed = r.status_code == 403 and data.get("detail") == "AI_LIMIT_REACHED"
            record("5b. POST /api/ai/generate-recipe -> 403 AI_LIMIT_REACHED", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("5b. POST /api/ai/generate-recipe", False, str(e))

        # cleanup ai usage for next scenarios
        await db.ai_usage.delete_many({"user_id": USER_ID})

        # -------- 6. workouts limit (3 already seeded) --------
        now_iso = datetime.now(timezone.utc).isoformat()
        fake_workouts = [
            {
                "workout_id": f"wk_seed_{i}",
                "user_id": USER_ID,
                "name": f"Seed Workout {i}",
                "exercises": [{"name": "Squat", "sets": 3, "reps": 10, "weight": 0, "rest_seconds": 60}],
                "day_of_week": None,
                "created_at": now_iso,
            } for i in range(3)
        ]
        await db.workouts.delete_many({"user_id": USER_ID})
        await db.workouts.insert_many(fake_workouts)

        try:
            r = await http.post(
                f"{BASE_URL}/workouts",
                headers=HEADERS,
                json={
                    "name": "Test",
                    "exercises": [{"name": "Push", "sets": 3, "reps": 10, "weight": 0, "rest_seconds": 60}],
                },
            )
            data = {}
            try:
                data = r.json()
            except Exception:
                pass
            passed = r.status_code == 403 and data.get("detail") == "WORKOUT_LIMIT_REACHED"
            record("6. POST /api/workouts (3 exist) -> 403 WORKOUT_LIMIT_REACHED", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("6. POST /api/workouts limit", False, str(e))

        # -------- 7. progress day clamp (free) --------
        try:
            r = await http.get(f"{BASE_URL}/progress/volume?days=30", headers=HEADERS)
            ok = r.status_code == 200
            arr = r.json() if ok else []
            passed = ok and isinstance(arr, list) and len(arr) == 7
            record("7a. GET /api/progress/volume?days=30 free => 7 entries", passed,
                   f"status={r.status_code} len={len(arr) if isinstance(arr, list) else 'n/a'}")
        except Exception as e:
            record("7a. GET /api/progress/volume", False, str(e))

        try:
            r = await http.get(f"{BASE_URL}/progress/nutrition?days=30", headers=HEADERS)
            ok = r.status_code == 200
            arr = r.json() if ok else []
            passed = ok and isinstance(arr, list) and len(arr) == 7
            record("7b. GET /api/progress/nutrition?days=30 free => 7 entries", passed,
                   f"status={r.status_code} len={len(arr) if isinstance(arr, list) else 'n/a'}")
        except Exception as e:
            record("7b. GET /api/progress/nutrition", False, str(e))

        # -------- 8. measurements gating (free) --------
        try:
            r = await http.post(
                f"{BASE_URL}/measurements",
                headers=HEADERS,
                json={
                    "weight": 80,
                    "body_fat": 15,
                    "muscle_mass": 40,
                    "biceps": 35,
                    "chest": 100,
                    "waist": 80,
                    "thighs": 60,
                    "shoulders": 120,
                    "calves": 40,
                },
            )
            ok = r.status_code == 200
            data = r.json() if ok else {}
            allowed = (
                data.get("weight") == 80
                and data.get("body_fat") == 15
                and data.get("muscle_mass") == 40
            )
            gated = all(
                data.get(k) is None
                for k in ("biceps", "chest", "waist", "thighs", "shoulders", "calves")
            )
            passed = ok and allowed and gated
            record("8. POST /api/measurements free user strips body parts", passed,
                   f"status={r.status_code} body={r.text[:500]}")
        except Exception as e:
            record("8. POST /api/measurements free", False, str(e))

        # -------- 9. IAP validate -> Pro active --------
        iap_expiry_iso = None
        try:
            r = await http.post(
                f"{BASE_URL}/subscription/validate",
                headers=HEADERS,
                json={
                    "purchase_token": "fake_test_token_123",
                    "product_id": "fitpulse_pro_monthly",
                    "platform": "android",
                },
            )
            ok = r.status_code == 200
            data = r.json() if ok else {}
            iap_expiry_iso = data.get("pro_expiry_date")
            exp_ok = False
            if iap_expiry_iso:
                try:
                    exp_dt = datetime.fromisoformat(iap_expiry_iso)
                    if exp_dt.tzinfo is None:
                        exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                    delta_days = (exp_dt - datetime.now(timezone.utc)).days
                    exp_ok = 28 <= delta_days <= 31
                except Exception:
                    exp_ok = False
            passed = ok and data.get("is_pro") is True and data.get("product_id") == "fitpulse_pro_monthly" and exp_ok
            record("9. POST /api/subscription/validate (monthly) -> Pro", passed,
                   f"status={r.status_code} body={r.text[:400]}")
        except Exception as e:
            record("9. POST /api/subscription/validate", False, str(e))

        # -------- 10. Pro passes gates --------
        # 10a. /auth/me is_pro true
        try:
            r = await http.get(f"{BASE_URL}/auth/me", headers=HEADERS)
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = ok and data.get("is_pro") is True and data.get("pro_expiry_date") is not None
            record("10a. GET /api/auth/me -> is_pro True", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("10a. GET /api/auth/me (pro)", False, str(e))

        # 10b. progress/volume?days=30 returns 30
        try:
            r = await http.get(f"{BASE_URL}/progress/volume?days=30", headers=HEADERS)
            ok = r.status_code == 200
            arr = r.json() if ok else []
            passed = ok and isinstance(arr, list) and len(arr) == 30
            record("10b. GET /api/progress/volume?days=30 pro => 30 entries", passed,
                   f"status={r.status_code} len={len(arr) if isinstance(arr, list) else 'n/a'}")
        except Exception as e:
            record("10b. GET /api/progress/volume pro", False, str(e))

        # 10c. measurements with biceps/chest filled - should be populated
        try:
            r = await http.post(
                f"{BASE_URL}/measurements",
                headers=HEADERS,
                json={
                    "weight": 82,
                    "body_fat": 14,
                    "muscle_mass": 42,
                    "biceps": 36,
                    "chest": 101,
                    "waist": 79,
                    "thighs": 61,
                    "shoulders": 121,
                    "calves": 41,
                },
            )
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = (
                ok
                and data.get("biceps") == 36
                and data.get("chest") == 101
                and data.get("waist") == 79
                and data.get("thighs") == 61
                and data.get("shoulders") == 121
                and data.get("calves") == 41
            )
            record("10c. POST /api/measurements pro => body parts populated", passed,
                   f"status={r.status_code} body={r.text[:400]}")
        except Exception as e:
            record("10c. POST /api/measurements pro", False, str(e))

        # 10d. create workout - should succeed with 3 existing
        try:
            r = await http.post(
                f"{BASE_URL}/workouts",
                headers=HEADERS,
                json={
                    "name": "Pro Workout",
                    "exercises": [{"name": "Bench", "sets": 4, "reps": 8, "weight": 60, "rest_seconds": 90}],
                },
            )
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = ok and data.get("workout_id") and data.get("name") == "Pro Workout"
            record("10d. POST /api/workouts (pro, already 3) => success", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("10d. POST /api/workouts pro", False, str(e))

        # -------- 11. cancel + restore --------
        try:
            r = await http.post(f"{BASE_URL}/subscription/cancel", headers=HEADERS)
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = ok and data.get("is_pro") is False
            record("11a. POST /api/subscription/cancel => is_pro False", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("11a. POST /api/subscription/cancel", False, str(e))

        # verify user is free via /auth/me
        try:
            r = await http.get(f"{BASE_URL}/auth/me", headers=HEADERS)
            data = r.json() if r.status_code == 200 else {}
            passed = data.get("is_pro") is False
            record("11a.i /auth/me post-cancel => is_pro False", passed,
                   f"status={r.status_code} body={r.text[:200]}")
        except Exception as e:
            record("11a.i /auth/me post-cancel", False, str(e))

        try:
            r = await http.post(f"{BASE_URL}/subscription/restore", headers=HEADERS)
            ok = r.status_code == 200
            data = r.json() if ok else {}
            passed = ok and data.get("is_pro") is True and data.get("pro_expiry_date")
            record("11b. POST /api/subscription/restore => Pro reactivated", passed,
                   f"status={r.status_code} body={r.text[:300]}")
        except Exception as e:
            record("11b. POST /api/subscription/restore", False, str(e))

        # -------- Non-break checks: existing endpoints --------
        # Dashboard
        try:
            r = await http.get(f"{BASE_URL}/dashboard", headers=HEADERS)
            passed = r.status_code == 200 and "streak" in r.json()
            record("EX1. GET /api/dashboard", passed, f"status={r.status_code}")
        except Exception as e:
            record("EX1. GET /api/dashboard", False, str(e))

        # Water get + put
        try:
            r = await http.get(f"{BASE_URL}/water", headers=HEADERS)
            passed = r.status_code == 200
            record("EX2. GET /api/water", passed, f"status={r.status_code}")
        except Exception as e:
            record("EX2. GET /api/water", False, str(e))

        try:
            r = await http.put(f"{BASE_URL}/water", headers=HEADERS, json={"cups": 4})
            passed = r.status_code == 200 and r.json().get("cups") == 4
            record("EX3. PUT /api/water", passed, f"status={r.status_code}")
        except Exception as e:
            record("EX3. PUT /api/water", False, str(e))

        # Supplements
        try:
            r = await http.get(f"{BASE_URL}/supplements", headers=HEADERS)
            passed = r.status_code == 200 and isinstance(r.json(), list)
            record("EX4. GET /api/supplements", passed, f"status={r.status_code}")
        except Exception as e:
            record("EX4. GET /api/supplements", False, str(e))

        # Runs list
        try:
            r = await http.get(f"{BASE_URL}/runs", headers=HEADERS)
            passed = r.status_code == 200 and isinstance(r.json(), list)
            record("EX5. GET /api/runs", passed, f"status={r.status_code}")
        except Exception as e:
            record("EX5. GET /api/runs", False, str(e))

        # exercise-history
        try:
            r = await http.get(f"{BASE_URL}/exercise-history/Push", headers=HEADERS)
            passed = r.status_code == 200 and isinstance(r.json(), list)
            record("EX6. GET /api/exercise-history/Push", passed, f"status={r.status_code}")
        except Exception as e:
            record("EX6. GET /api/exercise-history", False, str(e))

        # achievements
        try:
            r = await http.get(f"{BASE_URL}/achievements", headers=HEADERS)
            passed = r.status_code == 200 and isinstance(r.json(), list) and len(r.json()) > 0
            record("EX7. GET /api/achievements", passed, f"status={r.status_code}")
        except Exception as e:
            record("EX7. GET /api/achievements", False, str(e))

    # -------- Cleanup --------
    await reset_state(db, keep_purchases=False)

    # Summary
    total = len(results)
    passed_count = sum(1 for _, p, _ in results if p)
    failed_count = total - passed_count
    print("\n===== SUMMARY =====")
    print(f"Passed: {passed_count}/{total}, Failed: {failed_count}")
    if failed_count:
        print("\nFailed tests:")
        for n, p, d in results:
            if not p:
                print(f" - {n}")
                if d:
                    print(f"    {d}")

    client.close()
    return 0 if failed_count == 0 else 1

if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
