#!/usr/bin/env python3
"""
Backend tests for Progressive Overload AI endpoint:
POST /api/ai/next-set-suggestion
"""
import os
import sys
import asyncio
import json
from datetime import datetime, timezone, timedelta

import httpx
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
mclient = AsyncIOMotorClient(MONGO_URL)
db = mclient[DB_NAME]

RESULTS = []


def log(label, passed, detail=""):
    mark = "✅" if passed else "❌"
    print(f"{mark} {label}: {detail}")
    RESULTS.append((label, passed, detail))


async def reset_user_free():
    await db.users.update_one(
        {"user_id": USER_ID},
        {"$set": {"is_pro": False, "pro_expiry_date": None}}
    )


async def clear_sessions():
    await db.workout_sessions.delete_many({"user_id": USER_ID})


async def clear_iap():
    await db.iap_purchases.delete_many({"user_id": USER_ID})


async def insert_session(exercise_name, sets, created_at=None, date=None):
    if created_at is None:
        created_at = datetime.now(timezone.utc)
    if date is None:
        date = created_at.strftime("%Y-%m-%d")
    await db.workout_sessions.insert_one({
        "session_id": f"ws_test_{datetime.now(timezone.utc).timestamp()}",
        "user_id": USER_ID,
        "workout_id": "wk_test",
        "workout_name": "Test Session",
        "exercises": [
            {"exercise_name": exercise_name, "sets": sets}
        ],
        "total_volume": sum(s["weight"] * s["reps"] for s in sets),
        "duration_minutes": 60,
        "date": date,
        "created_at": created_at.isoformat(),
    })


async def activate_pro(client):
    r = await client.post(
        f"{BASE_URL}/subscription/validate",
        headers=HEADERS,
        json={"purchase_token": "test_token", "product_id": "fitkeep_pro_monthly"}
    )
    return r


async def cancel_pro(client):
    r = await client.post(f"{BASE_URL}/subscription/cancel", headers=HEADERS)
    return r


async def post_suggestion(client, exercise_name):
    r = await client.post(
        f"{BASE_URL}/ai/next-set-suggestion",
        headers=HEADERS,
        json={"exercise_name": exercise_name}
    )
    return r


async def main():
    async with httpx.AsyncClient(timeout=30.0) as client:

        # --- Prep: ensure user exists (should already exist since prior tests used it)
        user = await db.users.find_one({"user_id": USER_ID}, {"_id": 0})
        if not user:
            log("Prep: user exists", False, f"{USER_ID} not found in db.users")
            return
        log("Prep: user exists", True, f"name={user.get('name')}")

        # Baseline cleanup
        await cancel_pro(client)  # ensure free
        await reset_user_free()
        await clear_sessions()
        await clear_iap()

        # === Scenario 1: Free user → 403 PRO_ONLY ===
        r = await post_suggestion(client, "Supino Reto")
        passed = r.status_code == 403 and (r.json().get("detail") == "PRO_ONLY")
        log("S1 Free user → 403 PRO_ONLY", passed,
            f"status={r.status_code} body={r.text[:200]}")

        # === Scenario 2: Activate Pro ===
        r = await activate_pro(client)
        body = r.json() if r.status_code == 200 else {}
        passed = r.status_code == 200 and body.get("is_pro") is True
        log("S2 Activate Pro", passed,
            f"status={r.status_code} is_pro={body.get('is_pro')}")

        # Verify via /auth/me
        r = await client.get(f"{BASE_URL}/auth/me", headers=HEADERS)
        me = r.json() if r.status_code == 200 else {}
        log("S2b /auth/me is_pro=true", me.get("is_pro") is True,
            f"is_pro={me.get('is_pro')}")

        # === Scenario 3: No history (first_time) ===
        await clear_sessions()
        r = await post_suggestion(client, "Random Exercise XYZ")
        ok = False
        if r.status_code == 200:
            b = r.json()
            ok = (
                b.get("type") == "first_time"
                and b.get("suggested_weight") is None
                and b.get("suggested_reps") is None
                and b.get("history_count") == 0
            )
        log("S3 first_time (no history)", ok,
            f"status={r.status_code} body={r.text[:300]}")

        # === Scenario 4: Increase (avg_rpe=7, compound) ===
        await clear_sessions()
        now = datetime.now(timezone.utc)
        await insert_session(
            "Supino Reto",
            [
                {"set_number": 1, "weight": 80, "reps": 10, "completed": True, "rpe": 7},
                {"set_number": 2, "weight": 80, "reps": 10, "completed": True, "rpe": 7},
            ],
            created_at=now
        )
        r = await post_suggestion(client, "Supino Reto")
        ok = False
        detail = f"status={r.status_code} body={r.text[:400]}"
        if r.status_code == 200:
            b = r.json()
            ok = (
                b.get("type") == "increase"
                and abs((b.get("suggested_weight") or 0) - 82.5) < 0.01
                and b.get("suggested_reps") == 10
                and b.get("last", {}).get("weight") == 80
                and b.get("last", {}).get("reps") == 10
                and abs((b.get("last", {}).get("avg_rpe") or 0) - 7) < 0.01
            )
        log("S4 increase (rpe=7, compound +2.5)", ok, detail)

        # === Scenario 5: Maintain (avg_rpe=8.5) ===
        await clear_sessions()
        await insert_session(
            "Supino Reto",
            [
                {"set_number": 1, "weight": 80, "reps": 10, "completed": True, "rpe": 8},
                {"set_number": 2, "weight": 80, "reps": 10, "completed": True, "rpe": 9},
            ],
            created_at=datetime.now(timezone.utc)
        )
        r = await post_suggestion(client, "Supino Reto")
        ok = False
        detail = f"status={r.status_code} body={r.text[:400]}"
        if r.status_code == 200:
            b = r.json()
            ok = (
                b.get("type") == "maintain"
                and abs((b.get("suggested_weight") or 0) - 80) < 0.01
                and b.get("suggested_reps") == 10
            )
        log("S5 maintain (avg_rpe=8.5, max_rpe=9)", ok, detail)

        # === Scenario 6: Deload (3 plateau sessions) ===
        await clear_sessions()
        # insert 3 sessions over last 3 weeks, all same weight/reps
        for weeks_ago in [0, 1, 2]:
            ca = datetime.now(timezone.utc) - timedelta(weeks=weeks_ago)
            await insert_session(
                "Supino Reto",
                [
                    {"set_number": 1, "weight": 80, "reps": 10, "completed": True, "rpe": 8},
                    {"set_number": 2, "weight": 80, "reps": 10, "completed": True, "rpe": 8},
                ],
                created_at=ca
            )
        r = await post_suggestion(client, "Supino Reto")
        ok = False
        detail = f"status={r.status_code} body={r.text[:500]}"
        if r.status_code == 200:
            b = r.json()
            # deload_w = round((80 * 0.85) / 2.5) * 2.5 = round(27.2)*2.5 = 27*2.5 = 67.5
            ok = (
                b.get("type") == "deload"
                and abs((b.get("suggested_weight") or 0) - 67.5) < 0.01
                and b.get("suggested_reps") == 12
                and b.get("history_count") == 3
            )
        log("S6 deload (3 plateau sessions → 67.5kg, 12 reps)", ok, detail)

        # === Scenario 7: Increase conservative (no RPE, isolation +1.25) ===
        await clear_sessions()
        await insert_session(
            "Rosca Direta",
            [
                {"set_number": 1, "weight": 20, "reps": 12, "completed": True},
                {"set_number": 2, "weight": 20, "reps": 12, "completed": True},
            ],
            created_at=datetime.now(timezone.utc)
        )
        r = await post_suggestion(client, "Rosca Direta")
        ok = False
        detail = f"status={r.status_code} body={r.text[:400]}"
        if r.status_code == 200:
            b = r.json()
            ok = (
                b.get("type") == "increase_conservative"
                and abs((b.get("suggested_weight") or 0) - 21.25) < 0.01
                and b.get("suggested_reps") == 12
            )
        log("S7 increase_conservative (no RPE, isolation +1.25)", ok, detail)

        # Cleanup
        await cancel_pro(client)
        await reset_user_free()
        await clear_sessions()
        await clear_iap()
        # Also clear ai_usage just in case
        await db.ai_usage.delete_many({"user_id": USER_ID})
        log("Cleanup", True, "user reset to free, sessions+iap cleared")

    # Summary
    total = len(RESULTS)
    passed = sum(1 for _, p, _ in RESULTS if p)
    print("\n==== SUMMARY ====")
    print(f"{passed}/{total} assertions passed")
    for label, p, d in RESULTS:
        mark = "PASS" if p else "FAIL"
        print(f"  [{mark}] {label}")

    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
