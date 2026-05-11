"""
Tests for dismissable default reminders feature on /api/notifications/*.

Requirements:
- GET /api/notifications/preferences returns workout/meal/streak_dismissed (defaults False)
- PUT persists *_dismissed
- POST /api/notifications/restore-defaults sets all 3 *_dismissed = False
- Backward-compat: legacy doc without *_dismissed → GET adds them as False
"""
import os
import sys
import json
import asyncio
import requests
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

# Direct mongo for backward-compat seed (use backend env)
sys.path.insert(0, "/app/backend")
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]


PASS = []
FAIL = []


def check(name, cond, detail=""):
    if cond:
        PASS.append(name)
        print(f"✅ {name}")
    else:
        FAIL.append((name, detail))
        print(f"❌ {name} -- {detail}")


async def cleanup():
    cli = AsyncIOMotorClient(MONGO_URL)
    db = cli[DB_NAME]
    await db.notification_prefs.delete_many({"user_id": USER_ID})
    cli.close()


async def seed_legacy():
    cli = AsyncIOMotorClient(MONGO_URL)
    db = cli[DB_NAME]
    # Legacy doc with no *_dismissed fields
    await db.notification_prefs.delete_many({"user_id": USER_ID})
    await db.notification_prefs.insert_one({
        "user_id": USER_ID,
        "workout_reminder": True,
        "workout_time": "06:30",
        "meal_reminder": True,
        "meal_times": ["07:00", "13:00", "19:30"],
        "streak_reminder": True,
        "streak_time": "21:00",
    })
    cli.close()


async def main():
    print(f"BASE_URL={BASE_URL}")
    # Step 0: clean state
    await cleanup()

    # 1. GET initial -> all *_dismissed defaults False (or absent)
    r = requests.get(f"{BASE_URL}/notifications/preferences", headers=HEADERS, timeout=20)
    check("1.GET prefs status 200", r.status_code == 200, f"got {r.status_code} body={r.text[:300]}")
    if r.status_code == 200:
        d = r.json()
        print("Step1 body:", json.dumps(d, ensure_ascii=False))
        check("1.workout_dismissed in resp", "workout_dismissed" in d)
        check("1.meal_dismissed in resp", "meal_dismissed" in d)
        check("1.streak_dismissed in resp", "streak_dismissed" in d)
        check("1.workout_dismissed False", d.get("workout_dismissed") is False, str(d.get("workout_dismissed")))
        check("1.meal_dismissed False", d.get("meal_dismissed") is False)
        check("1.streak_dismissed False", d.get("streak_dismissed") is False)

    # 2. PUT with workout_dismissed=true
    payload = {
        "workout_reminder": False, "workout_time": "07:00", "workout_dismissed": True,
        "meal_reminder": True, "meal_times": ["08:00", "12:00", "19:00"], "meal_dismissed": False,
        "streak_reminder": True, "streak_time": "20:00", "streak_dismissed": False,
    }
    r = requests.put(f"{BASE_URL}/notifications/preferences", headers=HEADERS, json=payload, timeout=20)
    check("2.PUT status 200", r.status_code == 200, f"got {r.status_code} body={r.text[:300]}")
    if r.status_code == 200:
        d = r.json()
        print("Step2 body:", json.dumps({k: v for k, v in d.items() if k != "_id"}, ensure_ascii=False))
        check("2.workout_dismissed=true", d.get("workout_dismissed") is True, str(d.get("workout_dismissed")))
        check("2.meal_dismissed=false", d.get("meal_dismissed") is False)
        check("2.workout_reminder=false", d.get("workout_reminder") is False)

    # 3. GET after PUT -> persisted
    r = requests.get(f"{BASE_URL}/notifications/preferences", headers=HEADERS, timeout=20)
    check("3.GET status 200", r.status_code == 200)
    if r.status_code == 200:
        d = r.json()
        check("3.workout_dismissed persisted true", d.get("workout_dismissed") is True, str(d))
        check("3.meal_dismissed false", d.get("meal_dismissed") is False)
        check("3.streak_dismissed false", d.get("streak_dismissed") is False)

    # 4. PUT all 3 dismissed=true
    payload2 = {
        "workout_reminder": True, "workout_time": "07:00", "workout_dismissed": True,
        "meal_reminder": True, "meal_times": ["08:00", "12:00", "19:00"], "meal_dismissed": True,
        "streak_reminder": True, "streak_time": "20:00", "streak_dismissed": True,
    }
    r = requests.put(f"{BASE_URL}/notifications/preferences", headers=HEADERS, json=payload2, timeout=20)
    check("4.PUT all dismissed status 200", r.status_code == 200, f"got {r.status_code}")
    r = requests.get(f"{BASE_URL}/notifications/preferences", headers=HEADERS, timeout=20)
    if r.status_code == 200:
        d = r.json()
        check("4.GET workout_dismissed=true", d.get("workout_dismissed") is True)
        check("4.GET meal_dismissed=true", d.get("meal_dismissed") is True)
        check("4.GET streak_dismissed=true", d.get("streak_dismissed") is True)

    # 5. POST restore-defaults (no body) -> all 3 *_dismissed=false
    r = requests.post(f"{BASE_URL}/notifications/restore-defaults", headers=HEADERS, timeout=20)
    check("5.POST restore-defaults 200", r.status_code == 200, f"got {r.status_code} body={r.text[:300]}")
    if r.status_code == 200:
        d = r.json()
        print("Step5 body:", json.dumps({k: v for k, v in d.items() if k != "_id"}, ensure_ascii=False, default=str))
        check("5.workout_dismissed=false", d.get("workout_dismissed") is False, str(d.get("workout_dismissed")))
        check("5.meal_dismissed=false", d.get("meal_dismissed") is False)
        check("5.streak_dismissed=false", d.get("streak_dismissed") is False)

    # 6. GET -> all 3 *_dismissed=false
    r = requests.get(f"{BASE_URL}/notifications/preferences", headers=HEADERS, timeout=20)
    if r.status_code == 200:
        d = r.json()
        check("6.GET workout_dismissed=false", d.get("workout_dismissed") is False)
        check("6.GET meal_dismissed=false", d.get("meal_dismissed") is False)
        check("6.GET streak_dismissed=false", d.get("streak_dismissed") is False)

    # 7. Backward-compat: insert legacy doc, GET should return *_dismissed=false
    await seed_legacy()
    r = requests.get(f"{BASE_URL}/notifications/preferences", headers=HEADERS, timeout=20)
    check("7.GET legacy 200", r.status_code == 200)
    if r.status_code == 200:
        d = r.json()
        print("Step7 (legacy doc) body:", json.dumps({k: v for k, v in d.items() if k != "_id"}, ensure_ascii=False, default=str))
        check("7.legacy workout_dismissed=false", d.get("workout_dismissed") is False, str(d.get("workout_dismissed")))
        check("7.legacy meal_dismissed=false", d.get("meal_dismissed") is False)
        check("7.legacy streak_dismissed=false", d.get("streak_dismissed") is False)
        # Existing (non-default) values should still be present
        check("7.legacy workout_time preserved 06:30", d.get("workout_time") == "06:30", str(d.get("workout_time")))

    await cleanup()

    print("\n========================================")
    print(f"PASS: {len(PASS)} | FAIL: {len(FAIL)}")
    if FAIL:
        for n, d in FAIL:
            print(f"  FAIL {n}: {d}")
        sys.exit(1)
    print("ALL PASS")


if __name__ == "__main__":
    asyncio.run(main())
