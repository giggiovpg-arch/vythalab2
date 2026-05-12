"""
Backend tests for refactored Weekly Schedule endpoints (list-schema).
- GET /api/schedule
- PUT /api/schedule
- GET /api/schedule/today
"""
import os
import sys
import asyncio
from datetime import datetime, timezone

import requests
from motor.motor_asyncio import AsyncIOMotorClient

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
WEEKDAY_TO_KEY = {0: "mon", 1: "tue", 2: "wed", 3: "thu", 4: "fri", 5: "sat", 6: "sun"}

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

passed = 0
failed = 0
notes = []


def check(cond, label, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"  PASS  {label}")
    else:
        failed += 1
        print(f"  FAIL  {label}  | {detail}")
        notes.append(f"{label} | {detail}")


def empty_sched():
    return {d: [] for d in DAYS}


async def mongo():
    cli = AsyncIOMotorClient(MONGO_URL)
    return cli, cli[DB_NAME]


async def reset_schedule():
    cli, db = await mongo()
    try:
        await db.schedules.delete_many({"user_id": USER_ID})
    finally:
        cli.close()


async def main():
    print("=" * 70)
    print("Weekly Schedule list-schema validation")
    print(f"BASE={BASE}  USER_ID={USER_ID}")
    print("=" * 70)

    await reset_schedule()

    # 1. AUTH GUARD
    print("\n[1] AUTH GUARD")
    r = requests.get(f"{BASE}/schedule")
    check(r.status_code in (401, 403),
          "GET /schedule without auth -> 401/403",
          f"got {r.status_code} {r.text[:120]}")
    r = requests.put(f"{BASE}/schedule",
                     json={"schedule": empty_sched(), "repeat_weekly": True})
    check(r.status_code in (401, 403),
          "PUT /schedule without auth -> 401/403",
          f"got {r.status_code} {r.text[:120]}")

    # 2. FRESH STATE
    print("\n[2] FRESH USER STATE")
    r = requests.get(f"{BASE}/schedule", headers=H)
    check(r.status_code == 200, "GET /schedule -> 200",
          f"got {r.status_code} {r.text[:200]}")
    body = r.json() if r.status_code == 200 else {}
    sched = body.get("schedule") or {}
    check(set(sched.keys()) == set(DAYS),
          "schedule has all 7 day keys",
          f"got {list(sched.keys())}")
    for d in DAYS:
        check(isinstance(sched.get(d), list) and len(sched[d]) == 0,
              f"  schedule.{d} is empty list",
              f"got {sched.get(d)!r}")
    check(isinstance(body.get("repeat_weekly"), bool),
          "repeat_weekly is bool",
          f"got {type(body.get('repeat_weekly')).__name__}")

    # 3. MULTIPLE ACTIVITIES SAME DAY
    print("\n[3] MULTIPLE ACTIVITIES SAME DAY")
    body = {
        "schedule": {
            "mon": [{"type": "running"}, {"type": "running"}],
            "tue": [{"type": "rest"}],
            "wed": [], "thu": [], "fri": [], "sat": [], "sun": [],
        },
        "repeat_weekly": True,
    }
    r = requests.put(f"{BASE}/schedule", headers=H, json=body)
    check(r.status_code == 200, "PUT 2x running + rest -> 200",
          f"got {r.status_code} {r.text[:200]}")
    resp = r.json() if r.status_code == 200 else {}
    sch = resp.get("schedule") or {}
    check(isinstance(sch.get("mon"), list) and len(sch.get("mon", [])) == 2,
          "schedule.mon length=2", f"got {sch.get('mon')!r}")
    check(all(it.get("type") == "running" for it in sch.get("mon", [])),
          "schedule.mon all type=running")
    check(isinstance(sch.get("tue"), list) and len(sch.get("tue", [])) == 1,
          "schedule.tue length=1")
    check(sch.get("tue", [{}])[0].get("type") == "rest",
          "schedule.tue[0].type == rest")

    # 4. REST + ACTIVITY MUTEX
    print("\n[4] REST+ACTIVITY MUTEX -> 400")
    body = {
        "schedule": {
            "mon": [{"type": "running"}, {"type": "rest"}],
            "tue": [], "wed": [], "thu": [], "fri": [], "sat": [], "sun": [],
        },
        "repeat_weekly": True,
    }
    r = requests.put(f"{BASE}/schedule", headers=H, json=body)
    check(r.status_code == 400, "PUT mutex violation -> 400",
          f"got {r.status_code} {r.text[:200]}")
    try:
        detail = r.json().get("detail", "")
    except Exception:
        detail = r.text
    check("Descanso" in detail, "detail mentions 'Descanso'",
          f"detail={detail!r}")
    check("mon" in detail, "detail mentions 'mon'",
          f"detail={detail!r}")

    # 5. MULTIPLE REST DEDUP
    print("\n[5] MULTIPLE REST DEDUP")
    body = {
        "schedule": {
            "mon": [], "tue": [],
            "wed": [{"type": "rest"}, {"type": "rest"}, {"type": "rest"}],
            "thu": [], "fri": [], "sat": [], "sun": [],
        },
        "repeat_weekly": True,
    }
    r = requests.put(f"{BASE}/schedule", headers=H, json=body)
    check(r.status_code == 200, "PUT 3x rest -> 200",
          f"got {r.status_code} {r.text[:200]}")
    if r.status_code == 200:
        wed = r.json().get("schedule", {}).get("wed", [])
        check(len(wed) == 1, "wed collapsed to length 1", f"got {wed!r}")
        check(bool(wed) and wed[0].get("type") == "rest", "wed[0].type == rest")

    # 6. workout missing workout_id -> 400
    print("\n[6] workout without workout_id -> 400")
    body = {
        "schedule": {
            "mon": [], "tue": [], "wed": [], "thu": [],
            "fri": [{"type": "workout"}],
            "sat": [], "sun": [],
        },
        "repeat_weekly": True,
    }
    r = requests.put(f"{BASE}/schedule", headers=H, json=body)
    check(r.status_code == 400, "PUT workout w/o id -> 400",
          f"got {r.status_code} {r.text[:200]}")
    try:
        detail = r.json().get("detail", "")
    except Exception:
        detail = r.text
    check("workout_id required" in detail,
          "detail mentions 'workout_id required'",
          f"detail={detail!r}")

    # 7. bogus workout_id -> 404
    print("\n[7] workout with bogus workout_id -> 404")
    body = {
        "schedule": {
            "mon": [], "tue": [], "wed": [], "thu": [],
            "fri": [{"type": "workout", "workout_id": "nonexistent-xyz-123"}],
            "sat": [], "sun": [],
        },
        "repeat_weekly": True,
    }
    r = requests.put(f"{BASE}/schedule", headers=H, json=body)
    check(r.status_code == 404, "PUT bogus workout id -> 404",
          f"got {r.status_code} {r.text[:200]}")
    try:
        detail = r.json().get("detail", "")
    except Exception:
        detail = r.text
    check("workout not found" in detail,
          "detail mentions 'workout not found'",
          f"detail={detail!r}")

    # 8. /schedule/today
    print("\n[8] GET /schedule/today (items[] + legacy item)")
    today_key = WEEKDAY_TO_KEY[datetime.now(timezone.utc).weekday()]
    print(f"  today_key={today_key}")
    sched_today = {d: [] for d in DAYS}
    sched_today[today_key] = [{"type": "running"}, {"type": "running"}]
    r = requests.put(f"{BASE}/schedule", headers=H,
                     json={"schedule": sched_today, "repeat_weekly": True})
    check(r.status_code == 200, "PUT seed today with 2 running",
          f"got {r.status_code} {r.text[:200]}")
    r = requests.get(f"{BASE}/schedule/today", headers=H)
    check(r.status_code == 200, "GET /schedule/today -> 200",
          f"got {r.status_code} {r.text[:200]}")
    if r.status_code == 200:
        tj = r.json()
        check(tj.get("day") == today_key,
              f"day == '{today_key}'", f"got {tj.get('day')!r}")
        items = tj.get("items")
        check(isinstance(items, list), "items is list",
              f"got {type(items).__name__}")
        check(isinstance(items, list) and len(items) == 2,
              "items length == 2",
              f"got len={len(items) if isinstance(items, list) else 'NA'}")
        check("item" in tj, "response has legacy 'item' field")
        if isinstance(items, list) and items:
            check(tj.get("item") == items[0],
                  "legacy 'item' == items[0]",
                  f"item={tj.get('item')!r} items[0]={items[0]!r}")

    # 8b. empty today
    print("\n[8b] /schedule/today when empty -> items=[], item=None")
    r = requests.put(f"{BASE}/schedule", headers=H,
                     json={"schedule": empty_sched(), "repeat_weekly": True})
    check(r.status_code == 200, "PUT reset to empty")
    r = requests.get(f"{BASE}/schedule/today", headers=H)
    check(r.status_code == 200, "GET /schedule/today empty -> 200")
    if r.status_code == 200:
        tj = r.json()
        check(tj.get("items") == [], "items == []",
              f"got {tj.get('items')!r}")
        check(tj.get("item") is None, "item is None",
              f"got {tj.get('item')!r}")

    # 9. LEGACY migration on GET (single dict day value)
    print("\n[9] LEGACY single-dict day value normalized to list")
    cli, db = await mongo()
    try:
        await db.schedules.update_one(
            {"user_id": USER_ID},
            {"$set": {
                "user_id": USER_ID,
                "schedule": {
                    "mon": {"type": "rest"},  # legacy: single dict
                    "tue": [], "wed": [], "thu": [], "fri": [], "sat": [], "sun": [],
                },
                "repeat_weekly": True,
                "updated_at": datetime.utcnow(),
            }},
            upsert=True,
        )
    finally:
        cli.close()

    r = requests.get(f"{BASE}/schedule", headers=H)
    check(r.status_code == 200, "GET /schedule after legacy seed -> 200")
    if r.status_code == 200:
        sch = r.json().get("schedule", {})
        mon = sch.get("mon")
        check(isinstance(mon, list) and len(mon) == 1,
              "legacy mon dict normalized to single-element list",
              f"got mon={mon!r}")
        if isinstance(mon, list) and mon:
            check(mon[0].get("type") == "rest",
                  "normalized mon[0].type == rest")

    # 10. CLEANUP
    print("\n[10] CLEANUP")
    r = requests.put(f"{BASE}/schedule", headers=H,
                     json={"schedule": empty_sched(), "repeat_weekly": True})
    check(r.status_code == 200, "Reset schedule to empty via PUT")
    if r.status_code == 200:
        sch = r.json().get("schedule", {})
        check(all(sch.get(d) == [] for d in DAYS),
              "All 7 days back to empty lists")

    print("\n" + "=" * 70)
    print(f"RESULT: {passed} passed / {failed} failed")
    print("=" * 70)
    if notes:
        print("\nFailures:")
        for n in notes:
            print(f"  - {n}")
    return failed


if __name__ == "__main__":
    rc = asyncio.run(main())
    sys.exit(0 if rc == 0 else 1)
