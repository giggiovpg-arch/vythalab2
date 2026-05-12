"""Backend tests for GET /api/health/readiness.

Covers:
1) Auth guard (401 without Bearer)
2) Fresh user happy-path shape (no health_metrics, no workouts)
3) High-recovery scenario (score >= 75)
4) Low-recovery scenario (score < 60, sleep note mentions "Sono")
5) TDEE personalization (positive int, ~2400-2700)
6) Cleanup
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

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

HEADERS = {"Authorization": f"Bearer {TOKEN}"}

results = []
def log(ok, msg):
    tag = "PASS" if ok else "FAIL"
    print(f"[{tag}] {msg}")
    results.append((ok, msg))


def today_iso():
    return datetime.now(timezone.utc).date().isoformat()


async def main():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]

    # Snapshot user doc + clean state
    original_user = await db.users.find_one({"user_id": USER_ID})
    if not original_user:
        print(f"ERROR: User {USER_ID} not found in db.users")
        sys.exit(1)
    print(f"Original user keys: {sorted(original_user.keys())}")

    # Save which optional profile fields existed so we can revert cleanly.
    profile_fields = ["weight_kg", "height_cm", "age", "sex", "experience_level"]
    original_profile_values = {f: original_user.get(f) for f in profile_fields}

    today = today_iso()
    yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()

    # Wipe today's health_metrics + yesterday's workout sessions (for clean fresh test)
    await db.health_metrics.delete_many({"user_id": USER_ID, "date": today})
    # Don't wipe workout_sessions globally (other tests rely on it). Only check
    # if any yesterday session exists; the test still works if there is, since
    # we mostly assert shape + score thresholds based on seeded/non-seeded data.
    yest_session_count = await db.workout_sessions.count_documents(
        {"user_id": USER_ID, "date": yesterday}
    )
    print(f"Yesterday sessions for user: {yest_session_count} (will affect load avg)")

    # Also temporarily ensure profile fields are NOT set for fresh-user test —
    # but those fields may be needed by other tests. We'll just not assume tdee_est
    # is null. We assert it is int|null.
    async with httpx.AsyncClient(timeout=30) as http:
        # ─────────────────────────────────────────────────────────────
        # 1) AUTH GUARD
        # ─────────────────────────────────────────────────────────────
        r = await http.get(f"{BASE_URL}/health/readiness")
        log(r.status_code == 401, f"1) No-auth → 401 (got {r.status_code})")

        # ─────────────────────────────────────────────────────────────
        # 2) HAPPY PATH (fresh user — no health_metrics today)
        # ─────────────────────────────────────────────────────────────
        r = await http.get(f"{BASE_URL}/health/readiness", headers=HEADERS)
        log(r.status_code == 200, f"2) Fresh GET → 200 (got {r.status_code}); body={r.text[:200]}")
        if r.status_code != 200:
            return
        body = r.json()

        # Top-level keys
        for k in ("score", "tier", "components", "tdee_est", "signals"):
            log(k in body, f"2) body has key '{k}'")

        score = body.get("score")
        log(isinstance(score, int) and 0 <= score <= 100,
            f"2) score is int in [0,100] (got {score})")

        tier = body.get("tier")
        log(tier in ("optimal", "moderate", "fatigue"),
            f"2) tier in valid set (got {tier})")

        comps = body.get("components") or {}
        for axis in ("sleep", "rhr", "hrv", "load"):
            c = comps.get(axis)
            log(isinstance(c, dict),
                f"2) components.{axis} is dict (got {type(c).__name__})")
            if isinstance(c, dict):
                log(isinstance(c.get("score"), (int, float)),
                    f"2) components.{axis}.score is numeric")
                log(isinstance(c.get("weight"), (int, float)),
                    f"2) components.{axis}.weight is numeric")
                log(isinstance(c.get("note"), str) and len(c["note"]) > 0,
                    f"2) components.{axis}.note non-empty string")

        # Weights sum to 1.0
        w_sum = sum(comps[a]["weight"] for a in ("sleep", "rhr", "hrv", "load")
                    if a in comps and isinstance(comps[a].get("weight"), (int, float)))
        log(abs(w_sum - 1.0) < 1e-6, f"2) weights sum to 1.0 (got {w_sum})")
        # Specific weights
        log(comps.get("sleep", {}).get("weight") == 0.35,
            f"2) sleep weight=0.35 (got {comps.get('sleep', {}).get('weight')})")
        log(comps.get("rhr", {}).get("weight") == 0.25,
            f"2) rhr weight=0.25 (got {comps.get('rhr', {}).get('weight')})")
        log(comps.get("hrv", {}).get("weight") == 0.20,
            f"2) hrv weight=0.20 (got {comps.get('hrv', {}).get('weight')})")
        log(comps.get("load", {}).get("weight") == 0.20,
            f"2) load weight=0.20 (got {comps.get('load', {}).get('weight')})")

        # tdee_est: int or None
        tdee = body.get("tdee_est")
        log(tdee is None or isinstance(tdee, int),
            f"2) tdee_est is int|null (got {tdee} type={type(tdee).__name__})")

        # signals
        sig = body.get("signals") or {}
        for k in ("sleep_min", "resting_hr", "hrv_ms", "kcal_burned_avg_7d"):
            log(k in sig, f"2) signals.{k} present")
        # On fresh state should be None except kcal_burned_avg_7d numeric
        log(sig.get("sleep_min") is None, f"2) fresh signals.sleep_min is None (got {sig.get('sleep_min')})")
        log(sig.get("resting_hr") is None, f"2) fresh signals.resting_hr is None (got {sig.get('resting_hr')})")
        log(sig.get("hrv_ms") is None, f"2) fresh signals.hrv_ms is None (got {sig.get('hrv_ms')})")
        log(isinstance(sig.get("kcal_burned_avg_7d"), (int, float)),
            f"2) signals.kcal_burned_avg_7d is numeric (got {sig.get('kcal_burned_avg_7d')})")

        fresh_score = score

        # ─────────────────────────────────────────────────────────────
        # 3) HIGH RECOVERY: seed today's health_metrics with great values
        # ─────────────────────────────────────────────────────────────
        await db.health_metrics.update_one(
            {"user_id": USER_ID, "date": today},
            {"$set": {
                "user_id": USER_ID,
                "date": today,
                "sleep_total_min": 480,
                "resting_hr": 58,
                "hrv_ms": 70,
                "active_kcal": 250,
                "last_synced": datetime.now(timezone.utc).isoformat(),
            }},
            upsert=True,
        )
        r = await http.get(f"{BASE_URL}/health/readiness", headers=HEADERS)
        log(r.status_code == 200, f"3) High-recovery → 200 (got {r.status_code})")
        if r.status_code == 200:
            body = r.json()
            hi_score = body["score"]
            log(hi_score >= 75,
                f"3) High-recovery score >= 75 (got {hi_score}, tier={body.get('tier')})")
            log(body["tier"] in ("optimal", "moderate"),
                f"3) tier ∈ {{optimal,moderate}} (got {body['tier']})")
            sig = body["signals"]
            log(sig.get("sleep_min") == 480, f"3) signals.sleep_min==480 (got {sig.get('sleep_min')})")
            log(sig.get("resting_hr") == 58, f"3) signals.resting_hr==58 (got {sig.get('resting_hr')})")
            log(sig.get("hrv_ms") == 70, f"3) signals.hrv_ms==70 (got {sig.get('hrv_ms')})")
            print(f"  components: { {k: v['score'] for k,v in body['components'].items()} }")

        # ─────────────────────────────────────────────────────────────
        # 4) LOW RECOVERY: poor sleep / high RHR / low HRV / high load
        # ─────────────────────────────────────────────────────────────
        await db.health_metrics.update_one(
            {"user_id": USER_ID, "date": today},
            {"$set": {
                "sleep_total_min": 240,
                "resting_hr": 88,
                "hrv_ms": 25,
                "active_kcal": 1200,
            }},
        )
        r = await http.get(f"{BASE_URL}/health/readiness", headers=HEADERS)
        log(r.status_code == 200, f"4) Low-recovery → 200 (got {r.status_code})")
        if r.status_code == 200:
            body = r.json()
            lo_score = body["score"]
            log(lo_score < 60,
                f"4) Low-recovery score < 60 (got {lo_score}, tier={body.get('tier')})")
            log(body["tier"] in ("moderate", "fatigue"),
                f"4) tier ∈ {{moderate,fatigue}} (got {body['tier']})")
            sleep_note = body["components"]["sleep"]["note"]
            log("Sono" in sleep_note,
                f"4) sleep note mentions 'Sono' (got '{sleep_note}')")
            print(f"  components: { {k: v['score'] for k,v in body['components'].items()} }")

        # ─────────────────────────────────────────────────────────────
        # 5) TDEE PERSONALIZATION
        # ─────────────────────────────────────────────────────────────
        await db.users.update_one(
            {"user_id": USER_ID},
            {"$set": {
                "weight_kg": 75,
                "height_cm": 178,
                "age": 30,
                "sex": "m",
                "experience_level": "intermediate",
            }},
        )
        r = await http.get(f"{BASE_URL}/health/readiness", headers=HEADERS)
        log(r.status_code == 200, f"5) TDEE GET → 200 (got {r.status_code})")
        if r.status_code == 200:
            body = r.json()
            tdee = body["tdee_est"]
            log(isinstance(tdee, int) and tdee > 0,
                f"5) tdee_est is positive int (got {tdee})")
            log(isinstance(tdee, int) and 2300 <= tdee <= 2800,
                f"5) tdee_est in ~2300-2800 (got {tdee})")
            # Expected: BMR = 10*75 + 6.25*178 - 5*30 + 5 = 750 + 1112.5 - 150 + 5 = 1717.5
            # TDEE = 1717.5 * 1.55 (intermediate) = 2662.125 → round 2662
            log(isinstance(tdee, int) and 2640 <= tdee <= 2680,
                f"5) tdee_est ~2662 expected (got {tdee})")

        # ─────────────────────────────────────────────────────────────
        # ADDITIONAL: No 500 when health_metrics doc has only some fields
        # (remove biosignals but keep doc → should still 200)
        # ─────────────────────────────────────────────────────────────
        await db.health_metrics.update_one(
            {"user_id": USER_ID, "date": today},
            {"$unset": {"sleep_total_min": "", "resting_hr": "", "hrv_ms": ""},
             "$set": {"active_kcal": 0}},
        )
        r = await http.get(f"{BASE_URL}/health/readiness", headers=HEADERS)
        log(r.status_code == 200,
            f"X) Missing biosignals (None) → 200 not 500 (got {r.status_code})")

    # ─────────────────────────────────────────────────────────────
    # 6) CLEANUP
    # ─────────────────────────────────────────────────────────────
    await db.health_metrics.delete_many({"user_id": USER_ID, "date": today})
    # Revert profile fields exactly to original values
    set_back = {}
    unset_back = {}
    for f in profile_fields:
        if original_profile_values[f] is None:
            unset_back[f] = ""
        else:
            set_back[f] = original_profile_values[f]
    update = {}
    if set_back:
        update["$set"] = set_back
    if unset_back:
        update["$unset"] = unset_back
    if update:
        await db.users.update_one({"user_id": USER_ID}, update)

    # Verify cleanup
    leftover = await db.health_metrics.count_documents({"user_id": USER_ID, "date": today})
    log(leftover == 0, f"6) Cleanup: today's health_metrics removed (count={leftover})")
    user_after = await db.users.find_one({"user_id": USER_ID})
    for f in profile_fields:
        log(user_after.get(f) == original_profile_values[f],
            f"6) Cleanup: user.{f} reverted (was={original_profile_values[f]}, now={user_after.get(f)})")

    client.close()

    # Summary
    passed = sum(1 for ok, _ in results if ok)
    failed = sum(1 for ok, _ in results if not ok)
    print(f"\n==== SUMMARY: {passed}/{passed+failed} assertions passed ====")
    if failed:
        print("\nFAILED:")
        for ok, msg in results:
            if not ok:
                print(f"  - {msg}")
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
