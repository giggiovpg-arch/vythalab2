"""Backend tests for Weekly Schedule (Calendário) endpoints.

Endpoints under test:
- GET  /api/schedule
- PUT  /api/schedule
- GET  /api/schedule/today
"""
import os
import sys
import json
import asyncio
from datetime import datetime, timezone

import httpx
from motor.motor_asyncio import AsyncIOMotorClient

EXTERNAL_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com"
API = f"{EXTERNAL_URL}/api"
BEARER = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {BEARER}", "Content-Type": "application/json"}

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

PASSED = []
FAILED = []


def ok(name, detail=""):
    PASSED.append(name)
    print(f"PASS  {name}  {detail}")


def fail(name, detail=""):
    FAILED.append(f"{name}: {detail}")
    print(f"FAIL  {name}  {detail}")


async def main():
    mongo = AsyncIOMotorClient(MONGO_URL)
    db = mongo[DB_NAME]

    # Cleanup any prior schedule for the test user
    await db.schedules.delete_many({"user_id": USER_ID})

    async with httpx.AsyncClient(timeout=30.0) as http:
        # --------------------------------------------------------------
        # Scenario 1: Clean start - GET /api/schedule returns default empty
        # --------------------------------------------------------------
        r = await http.get(f"{API}/schedule", headers=HEADERS)
        if r.status_code != 200:
            fail("S1 GET /schedule clean", f"status={r.status_code} body={r.text}")
        else:
            j = r.json()
            sched = j.get("schedule")
            keys = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
            if not isinstance(sched, dict) or set(sched.keys()) != keys:
                fail("S1 GET /schedule clean", f"schedule keys mismatch: {sched}")
            elif not all(sched[k] is None for k in keys):
                fail("S1 GET /schedule clean", f"non-null days present: {sched}")
            elif j.get("repeat_weekly") is not True:
                fail("S1 GET /schedule clean", f"repeat_weekly should default True, got {j.get('repeat_weekly')}")
            else:
                ok("S1 GET /schedule clean default")

        # --------------------------------------------------------------
        # Scenario 2: Get a real workout_id from /api/workouts
        # --------------------------------------------------------------
        r = await http.get(f"{API}/workouts", headers=HEADERS)
        if r.status_code != 200:
            fail("S2 GET /workouts", f"status={r.status_code} body={r.text}")
            return
        workouts = r.json()
        if not isinstance(workouts, list) or len(workouts) < 2:
            fail("S2 GET /workouts", f"need 2+ workouts, got {len(workouts) if isinstance(workouts, list) else workouts}")
            return
        w0_id = workouts[0]["workout_id"]
        w0_name = workouts[0]["name"]
        w1_id = workouts[1]["workout_id"]
        w1_name = workouts[1]["name"]
        ok("S2 GET /workouts", f"first={w0_id} ({w0_name}) second={w1_id} ({w1_name})")

        # --------------------------------------------------------------
        # Scenario 3: PUT valid schedule
        # --------------------------------------------------------------
        valid_payload = {
            "schedule": {
                "mon": {"type": "workout", "workout_id": w0_id},
                "tue": None,
                "wed": {"type": "running"},
                "thu": None,
                "fri": {"type": "workout", "workout_id": w1_id},
                "sat": None,
                "sun": {"type": "rest"},
            },
            "repeat_weekly": True,
        }
        r = await http.put(f"{API}/schedule", headers=HEADERS, json=valid_payload)
        if r.status_code != 200:
            fail("S3 PUT valid schedule", f"status={r.status_code} body={r.text}")
        else:
            j = r.json()
            sched = j.get("schedule", {})
            errs = []
            mon = sched.get("mon")
            if not (mon and mon.get("type") == "workout" and mon.get("workout_id") == w0_id):
                errs.append(f"mon mismatch: {mon}")
            elif mon.get("workout_name") != w0_name:
                errs.append(f"mon workout_name not hydrated: got {mon.get('workout_name')} expected {w0_name}")
            wed = sched.get("wed")
            if not (wed and wed.get("type") == "running"):
                errs.append(f"wed mismatch: {wed}")
            fri = sched.get("fri")
            if not (fri and fri.get("type") == "workout" and fri.get("workout_id") == w1_id):
                errs.append(f"fri mismatch: {fri}")
            elif fri.get("workout_name") != w1_name:
                errs.append(f"fri workout_name not hydrated: got {fri.get('workout_name')} expected {w1_name}")
            sun = sched.get("sun")
            if not (sun and sun.get("type") == "rest"):
                errs.append(f"sun mismatch: {sun}")
            for nullk in ("tue", "thu", "sat"):
                if sched.get(nullk) is not None:
                    errs.append(f"{nullk} should be null, got {sched.get(nullk)}")
            if j.get("repeat_weekly") is not True:
                errs.append(f"repeat_weekly should be True, got {j.get('repeat_weekly')}")
            if errs:
                fail("S3 PUT valid schedule", "; ".join(errs))
            else:
                ok("S3 PUT valid schedule (hydrated workout_name)")

        # --------------------------------------------------------------
        # Scenario 4: GET verifies persistence
        # --------------------------------------------------------------
        r = await http.get(f"{API}/schedule", headers=HEADERS)
        if r.status_code != 200:
            fail("S4 GET persisted schedule", f"status={r.status_code}")
        else:
            j = r.json()
            sched = j.get("schedule", {})
            errs = []
            if not (sched.get("mon") and sched["mon"].get("workout_id") == w0_id and sched["mon"].get("workout_name") == w0_name):
                errs.append(f"mon: {sched.get('mon')}")
            if not (sched.get("wed") and sched["wed"].get("type") == "running"):
                errs.append(f"wed: {sched.get('wed')}")
            if not (sched.get("fri") and sched["fri"].get("workout_id") == w1_id):
                errs.append(f"fri: {sched.get('fri')}")
            if not (sched.get("sun") and sched["sun"].get("type") == "rest"):
                errs.append(f"sun: {sched.get('sun')}")
            if j.get("repeat_weekly") is not True:
                errs.append(f"repeat_weekly: {j.get('repeat_weekly')}")
            if errs:
                fail("S4 GET persisted schedule", "; ".join(errs))
            else:
                ok("S4 GET persisted schedule")

        # --------------------------------------------------------------
        # Scenario 5: PUT invalid type → 400 with "Invalid type" detail
        # --------------------------------------------------------------
        bad_type_payload = {
            "schedule": {
                "mon": {"type": "invalid"},
                "tue": None, "wed": None, "thu": None, "fri": None, "sat": None, "sun": None,
            },
            "repeat_weekly": True,
        }
        r = await http.put(f"{API}/schedule", headers=HEADERS, json=bad_type_payload)
        if r.status_code != 400:
            fail("S5 PUT invalid type", f"expected 400 got {r.status_code} body={r.text}")
        else:
            detail = r.json().get("detail", "")
            if "Invalid type" not in detail:
                fail("S5 PUT invalid type", f"detail missing 'Invalid type': {detail}")
            else:
                ok("S5 PUT invalid type", f"detail='{detail}'")

        # --------------------------------------------------------------
        # Scenario 6: PUT unknown workout_id → 404 with "workout not found"
        # --------------------------------------------------------------
        unknown_payload = {
            "schedule": {
                "mon": {"type": "workout", "workout_id": "wk_nonexistent_xyz"},
                "tue": None, "wed": None, "thu": None, "fri": None, "sat": None, "sun": None,
            },
            "repeat_weekly": True,
        }
        r = await http.put(f"{API}/schedule", headers=HEADERS, json=unknown_payload)
        if r.status_code != 404:
            fail("S6 PUT unknown workout_id", f"expected 404 got {r.status_code} body={r.text}")
        else:
            detail = r.json().get("detail", "")
            if "workout not found" not in detail:
                fail("S6 PUT unknown workout_id", f"detail missing 'workout not found': {detail}")
            else:
                ok("S6 PUT unknown workout_id", f"detail='{detail}'")

        # --------------------------------------------------------------
        # Scenario 7: PUT workout without workout_id → 400 "workout_id required"
        # --------------------------------------------------------------
        no_id_payload = {
            "schedule": {
                "mon": {"type": "workout"},
                "tue": None, "wed": None, "thu": None, "fri": None, "sat": None, "sun": None,
            },
            "repeat_weekly": True,
        }
        r = await http.put(f"{API}/schedule", headers=HEADERS, json=no_id_payload)
        if r.status_code != 400:
            fail("S7 PUT workout no workout_id", f"expected 400 got {r.status_code} body={r.text}")
        else:
            detail = r.json().get("detail", "")
            if "workout_id required" not in detail:
                fail("S7 PUT workout no workout_id", f"detail missing 'workout_id required': {detail}")
            else:
                ok("S7 PUT workout no workout_id", f"detail='{detail}'")

        # --------------------------------------------------------------
        # Persisted data integrity check (after invalid PUTs the saved data should still be the valid one)
        # --------------------------------------------------------------
        r = await http.get(f"{API}/schedule", headers=HEADERS)
        if r.status_code == 200:
            sched = r.json().get("schedule", {})
            if sched.get("mon") and sched["mon"].get("workout_id") == w0_id:
                ok("Persistence check: prior valid PUT still saved (invalid PUTs did not corrupt)")
            else:
                fail("Persistence check", f"data corrupted by invalid PUT? mon={sched.get('mon')}")

        # Re-apply valid schedule for scenario 8 (which may have been needed)
        await http.put(f"{API}/schedule", headers=HEADERS, json=valid_payload)

        # --------------------------------------------------------------
        # Scenario 8: GET /schedule/today
        # --------------------------------------------------------------
        r = await http.get(f"{API}/schedule/today", headers=HEADERS)
        if r.status_code != 200:
            fail("S8 GET /schedule/today", f"status={r.status_code} body={r.text}")
        else:
            j = r.json()
            day = j.get("day")
            valid_keys = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
            if day not in valid_keys:
                fail("S8 GET /schedule/today", f"day '{day}' not in valid keys")
            else:
                # Compute expected from python: server uses datetime.utcnow().weekday()
                weekday_to_key = {0: "mon", 1: "tue", 2: "wed", 3: "thu", 4: "fri", 5: "sat", 6: "sun"}
                expected_day = weekday_to_key[datetime.utcnow().weekday()]
                if day != expected_day:
                    fail("S8 GET /schedule/today", f"day mismatch: server={day} expected={expected_day}")
                else:
                    item = j.get("item")
                    expected_item = valid_payload["schedule"][day]
                    if expected_item is None:
                        if item is not None:
                            fail("S8 GET /schedule/today", f"expected null item for {day}, got {item}")
                        else:
                            ok("S8 GET /schedule/today", f"day={day} item=null (correct)")
                    else:
                        if item is None:
                            fail("S8 GET /schedule/today", f"expected item for {day}={expected_item}, got null")
                        elif item.get("type") != expected_item["type"]:
                            fail("S8 GET /schedule/today", f"type mismatch: got {item.get('type')} expected {expected_item['type']}")
                        elif expected_item["type"] == "workout":
                            if item.get("workout_id") != expected_item["workout_id"]:
                                fail("S8 GET /schedule/today", f"workout_id mismatch: {item}")
                            elif "workout" not in item or not isinstance(item["workout"], dict):
                                fail("S8 GET /schedule/today", f"hydrated 'workout' object missing: {item}")
                            elif "exercises" not in item["workout"]:
                                fail("S8 GET /schedule/today", f"workout.exercises missing: {item['workout']}")
                            else:
                                ok("S8 GET /schedule/today", f"day={day} type=workout hydrated workout with {len(item['workout']['exercises'])} exercises")
                        else:
                            ok("S8 GET /schedule/today", f"day={day} type={item.get('type')}")

        # --------------------------------------------------------------
        # Scenario 9: PUT clearing a day
        # --------------------------------------------------------------
        cleared_payload = json.loads(json.dumps(valid_payload))  # deep copy
        cleared_payload["schedule"]["mon"] = None
        r = await http.put(f"{API}/schedule", headers=HEADERS, json=cleared_payload)
        if r.status_code != 200:
            fail("S9 PUT clear mon", f"status={r.status_code} body={r.text}")
        else:
            r2 = await http.get(f"{API}/schedule", headers=HEADERS)
            sched = r2.json().get("schedule", {})
            if sched.get("mon") is not None:
                fail("S9 GET after clear mon", f"mon should be null, got {sched.get('mon')}")
            elif sched.get("fri") is None or sched["fri"].get("workout_id") != w1_id:
                fail("S9 GET after clear mon", f"fri should still be set: {sched.get('fri')}")
            else:
                ok("S9 PUT clear mon and verify")

        # --------------------------------------------------------------
        # Scenario 10: Toggle repeat_weekly=false and verify persists
        # --------------------------------------------------------------
        toggle_payload = json.loads(json.dumps(cleared_payload))
        toggle_payload["repeat_weekly"] = False
        r = await http.put(f"{API}/schedule", headers=HEADERS, json=toggle_payload)
        if r.status_code != 200:
            fail("S10 PUT repeat_weekly=false", f"status={r.status_code} body={r.text}")
        else:
            j = r.json()
            if j.get("repeat_weekly") is not False:
                fail("S10 PUT repeat_weekly=false", f"response repeat_weekly={j.get('repeat_weekly')}")
            else:
                r2 = await http.get(f"{API}/schedule", headers=HEADERS)
                if r2.json().get("repeat_weekly") is not False:
                    fail("S10 GET after toggle", f"repeat_weekly persisted as {r2.json().get('repeat_weekly')}")
                else:
                    ok("S10 toggle repeat_weekly=false persists")

    # Cleanup
    await db.schedules.delete_many({"user_id": USER_ID})
    print("\nCleanup: db.schedules cleared for", USER_ID)
    mongo.close()

    print(f"\n=========\nPASSED: {len(PASSED)}\nFAILED: {len(FAILED)}")
    if FAILED:
        for f in FAILED:
            print("  -", f)
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
