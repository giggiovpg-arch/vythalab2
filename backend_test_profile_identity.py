"""Backend test suite for GET /api/profile/identity (Profile Identity Engine).

Tests against external preview URL. Uses Bearer test_session_fitpulse_123 for the
primary test user, and seeds a fresh secondary user for the explorer scenario.
"""
from __future__ import annotations

import os
import re
import sys
import uuid
import asyncio
from datetime import datetime, timezone, timedelta

import httpx
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"

MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "fitpulse_db"

HEADERS = {"Authorization": f"Bearer {TOKEN}"}

results = []


def record(name: str, passed: bool, detail: str = ""):
    status = "PASS" if passed else "FAIL"
    line = f"[{status}] {name}"
    if detail:
        line += f" — {detail}"
    print(line)
    results.append((name, passed, detail))


HEX_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
VALID_ARCH = {"hybrid", "strength", "endurance", "recovery", "consistency", "explorer"}


def validate_full_shape(payload, label_prefix: str):
    """Validate the full response shape per review spec."""
    top_keys = {
        "archetype", "archetype_label", "archetype_subtitle",
        "archetype_color", "archetype_icon", "traits", "wearable", "stats",
    }
    missing = top_keys - set(payload.keys())
    record(f"{label_prefix} top-level keys", not missing,
           f"missing={missing}" if missing else "all 8 keys present")

    record(f"{label_prefix} archetype is valid enum",
           payload.get("archetype") in VALID_ARCH,
           f"got={payload.get('archetype')}")

    record(f"{label_prefix} archetype_color hex format",
           bool(HEX_RE.match(payload.get("archetype_color") or "")),
           f"got={payload.get('archetype_color')}")

    # Traits
    traits = payload.get("traits")
    record(f"{label_prefix} traits is list", isinstance(traits, list),
           f"type={type(traits).__name__}")
    if isinstance(traits, list) and traits:
        all_ok = True
        bad = None
        for t in traits:
            if not isinstance(t, dict):
                all_ok = False; bad = "non-dict item"; break
            for k in ("key", "label", "color", "icon", "score"):
                if k not in t:
                    all_ok = False; bad = f"missing {k}"; break
            if not all_ok:
                break
            if not isinstance(t["score"], int) or not (0 <= t["score"] <= 100):
                all_ok = False; bad = f"bad score {t.get('score')}"; break
        record(f"{label_prefix} traits item shape", all_ok, bad or "ok")

    # Wearable
    w = payload.get("wearable") or {}
    record(f"{label_prefix} wearable.connected bool",
           isinstance(w.get("connected"), bool),
           f"got={w.get('connected')!r}")
    record(f"{label_prefix} wearable has source/last_synced/provider_label",
           "source" in w and "last_synced" in w and "provider_label" in w,
           f"keys={sorted(w.keys())}")
    record(f"{label_prefix} wearable.provider_label is str",
           isinstance(w.get("provider_label"), str),
           f"got={w.get('provider_label')!r}")

    # Stats
    stats = payload.get("stats") or {}
    expected_stat_keys = {
        "workouts_30d", "runs_30d", "avg_sleep_min_7d", "avg_hrv_7d",
        "avg_rhr_7d", "streak_days", "kcal_burn_avg_7d", "meals_7d", "waters_7d",
    }
    missing = expected_stat_keys - set(stats.keys())
    record(f"{label_prefix} stats has 9 keys", not missing,
           f"missing={missing}" if missing else "ok")

    # Numeric counts must be ints >= 0
    for ck in ("workouts_30d", "runs_30d", "streak_days", "meals_7d", "waters_7d"):
        v = stats.get(ck)
        ok = isinstance(v, int) and v >= 0
        record(f"{label_prefix} stats.{ck} int>=0", ok, f"got={v!r}")

    # Averages may be None (or numeric)
    for ak in ("avg_sleep_min_7d", "avg_hrv_7d", "avg_rhr_7d"):
        v = stats.get(ak)
        ok = (v is None) or isinstance(v, (int, float))
        record(f"{label_prefix} stats.{ak} None or numeric", ok, f"got={v!r}")


async def main():
    db_client = AsyncIOMotorClient(MONGO_URL)
    db = db_client[DB_NAME]

    async with httpx.AsyncClient(timeout=30.0) as http:
        # ── 1) AUTH GUARD ───────────────────────────────────────────
        r = await http.get(f"{BASE_URL}/profile/identity")
        record("1) AUTH GUARD: no Authorization → 401",
               r.status_code == 401, f"status={r.status_code}")

        # ── 2) HAPPY PATH ───────────────────────────────────────────
        r = await http.get(f"{BASE_URL}/profile/identity", headers=HEADERS)
        record("2) HAPPY PATH: 200", r.status_code == 200, f"status={r.status_code}")
        if r.status_code == 200:
            payload = r.json()
            validate_full_shape(payload, "2) HAPPY")
            print(f"    [info] HAPPY archetype={payload.get('archetype')}, "
                  f"traits_count={len(payload.get('traits') or [])}, "
                  f"workouts_30d={payload['stats'].get('workouts_30d')}, "
                  f"runs_30d={payload['stats'].get('runs_30d')}")

        # ── 3) ENDURANCE SCENARIO ───────────────────────────────────
        # Wipe run sessions + workout sessions for the test user to control state.
        # NOTE: We'll preserve and restore the user's pre-existing data.
        original_runs = await db.run_sessions.find({"user_id": USER_ID}).to_list(2000)
        for d in original_runs:
            d.pop("_id", None)
        original_workouts = await db.workout_sessions.find({"user_id": USER_ID}).to_list(2000)
        for d in original_workouts:
            d.pop("_id", None)

        try:
            await db.run_sessions.delete_many({"user_id": USER_ID})
            await db.workout_sessions.delete_many({"user_id": USER_ID})

            today = datetime.now(timezone.utc).date()
            seeded_run_ids = []
            for i in range(10):
                rid = f"run_test_endur_{uuid.uuid4().hex[:8]}"
                seeded_run_ids.append(rid)
                d_iso = (today - timedelta(days=i)).isoformat()
                await db.run_sessions.insert_one({
                    "run_id": rid,
                    "user_id": USER_ID,
                    "date": d_iso,
                    "distance_km": 5.0,
                    "duration_seconds": 1800,
                    "calories_burned": 300,
                    "created_at": datetime.now(timezone.utc).isoformat(),
                })

            r = await http.get(f"{BASE_URL}/profile/identity", headers=HEADERS)
            record("3) ENDURANCE: 200", r.status_code == 200, f"status={r.status_code}")
            if r.status_code == 200:
                p = r.json()
                arche = p.get("archetype")
                record("3) ENDURANCE: archetype in {endurance,hybrid,consistency}",
                       arche in {"endurance", "hybrid", "consistency"},
                       f"got={arche}")
                # Strict: zero workouts ⇒ must be endurance
                record("3) ENDURANCE: with 0 workouts ⇒ archetype=='endurance'",
                       arche == "endurance",
                       f"got={arche}")
                # cardio_focused trait with score>=60
                cardio = next((t for t in p.get("traits") or [] if t.get("key") == "cardio_focused"), None)
                record("3) ENDURANCE: cardio_focused trait present",
                       cardio is not None, f"traits={[t.get('key') for t in p.get('traits') or []]}")
                if cardio:
                    record("3) ENDURANCE: cardio_focused.score >= 60",
                           cardio.get("score", 0) >= 60, f"score={cardio.get('score')}")
                record("3) ENDURANCE: stats.runs_30d >= 10",
                       p["stats"].get("runs_30d", 0) >= 10,
                       f"runs_30d={p['stats'].get('runs_30d')}")
        finally:
            # Clean up seeded runs
            await db.run_sessions.delete_many({"user_id": USER_ID, "run_id": {"$in": seeded_run_ids}})

        # ── 4) STRENGTH SCENARIO ────────────────────────────────────
        seeded_ws_ids = []
        try:
            # Ensure runs are 0; workouts collection already empty for test user
            await db.run_sessions.delete_many({"user_id": USER_ID})
            await db.workout_sessions.delete_many({"user_id": USER_ID})

            today = datetime.now(timezone.utc).date()
            for i in range(12):
                sid = f"ws_test_str_{uuid.uuid4().hex[:8]}"
                seeded_ws_ids.append(sid)
                d_iso = (today - timedelta(days=i * 2)).isoformat()  # spread over 24 days within last 30
                await db.workout_sessions.insert_one({
                    "session_id": sid,
                    "user_id": USER_ID,
                    "date": d_iso,
                    "total_volume": 4000,
                    "duration_minutes": 45,
                    "completed": True,
                    "type": "strength",
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "started_at": datetime.now(timezone.utc).isoformat(),
                })

            r = await http.get(f"{BASE_URL}/profile/identity", headers=HEADERS)
            record("4) STRENGTH: 200", r.status_code == 200, f"status={r.status_code}")
            if r.status_code == 200:
                p = r.json()
                arche = p.get("archetype")
                record("4) STRENGTH: archetype in {strength,consistency,hybrid}",
                       arche in {"strength", "consistency", "hybrid"},
                       f"got={arche}")
                record("4) STRENGTH: stats.workouts_30d >= 12",
                       p["stats"].get("workouts_30d", 0) >= 12,
                       f"workouts_30d={p['stats'].get('workouts_30d')}")
                trait_keys = {t.get("key") for t in (p.get("traits") or [])}
                record("4) STRENGTH: traits include high_volume OR strength_focused",
                       ("high_volume" in trait_keys) or ("strength_focused" in trait_keys),
                       f"traits={trait_keys}")
        finally:
            await db.workout_sessions.delete_many({"user_id": USER_ID, "session_id": {"$in": seeded_ws_ids}})

        # ── Restore original data for test user ─────────────────────
        if original_runs:
            await db.run_sessions.insert_many(original_runs)
        if original_workouts:
            await db.workout_sessions.insert_many(original_workouts)

        # ── 5) FRESH/EXPLORER ───────────────────────────────────────
        fresh_uid = f"test-user-explorer-{uuid.uuid4().hex[:6]}"
        fresh_token = f"test_session_explorer_{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc)
        try:
            await db.users.insert_one({
                "user_id": fresh_uid,
                "email": f"{fresh_uid}@example.com",
                "name": "Fresh Explorer",
                "created_at": now.isoformat(),
                "streak": 0,
                "best_streak": 0,
                "total_workouts": 0,
                "xp": 0,
                "level": 1,
                "is_pro": False,
                "achievements": [],
                "favorite_exercises": [],
                "recent_exercises": [],
            })
            await db.user_sessions.insert_one({
                "session_token": fresh_token,
                "user_id": fresh_uid,
                "created_at": now.isoformat(),
                "expires_at": (now + timedelta(days=7)).isoformat(),
            })

            r = await http.get(f"{BASE_URL}/profile/identity",
                                headers={"Authorization": f"Bearer {fresh_token}"})
            record("5) EXPLORER: 200", r.status_code == 200,
                   f"status={r.status_code} body={r.text[:200]}")
            if r.status_code == 200:
                p = r.json()
                validate_full_shape(p, "5) EXPLORER")
                record("5) EXPLORER: archetype == 'explorer'",
                       p.get("archetype") == "explorer",
                       f"got={p.get('archetype')}")
                record("5) EXPLORER: traits length >= 1",
                       len(p.get("traits") or []) >= 1,
                       f"len={len(p.get('traits') or [])}")
                w = p.get("wearable") or {}
                record("5) EXPLORER: wearable.connected == False",
                       w.get("connected") is False,
                       f"got={w.get('connected')}")
                stats = p.get("stats") or {}
                for ck in ("workouts_30d", "runs_30d", "streak_days", "meals_7d", "waters_7d"):
                    record(f"5) EXPLORER: stats.{ck} == 0",
                           stats.get(ck) == 0, f"got={stats.get(ck)}")
                for ak in ("avg_sleep_min_7d", "avg_hrv_7d", "avg_rhr_7d"):
                    record(f"5) EXPLORER: stats.{ak} is None",
                           stats.get(ak) is None, f"got={stats.get(ak)}")
        finally:
            # Cleanup fresh user + session
            await db.users.delete_one({"user_id": fresh_uid})
            await db.user_sessions.delete_one({"session_token": fresh_token})
            await db.health_metrics.delete_many({"user_id": fresh_uid})

        # ── 6) STABILITY ────────────────────────────────────────────
        r1 = await http.get(f"{BASE_URL}/profile/identity", headers=HEADERS)
        r2 = await http.get(f"{BASE_URL}/profile/identity", headers=HEADERS)
        record("6) STABILITY: both calls 200",
               r1.status_code == 200 and r2.status_code == 200,
               f"r1={r1.status_code} r2={r2.status_code}")
        if r1.status_code == 200 and r2.status_code == 200:
            p1, p2 = r1.json(), r2.json()
            record("6) STABILITY: same archetype across calls",
                   p1.get("archetype") == p2.get("archetype"),
                   f"r1={p1.get('archetype')} r2={p2.get('archetype')}")
            record("6) STABILITY: same stats across calls",
                   p1.get("stats") == p2.get("stats"),
                   f"diff" if p1.get("stats") != p2.get("stats") else "ok")

        # ── 6b) STABILITY: no 500 with empty health_metrics ─────────
        # Backup + wipe the user's health_metrics, ensure 200 still returned.
        original_hm = await db.health_metrics.find({"user_id": USER_ID}).to_list(2000)
        for d in original_hm:
            d.pop("_id", None)
        try:
            await db.health_metrics.delete_many({"user_id": USER_ID})
            r = await http.get(f"{BASE_URL}/profile/identity", headers=HEADERS)
            record("6b) STABILITY: empty health_metrics ⇒ no 500",
                   r.status_code == 200, f"status={r.status_code}")
            if r.status_code == 200:
                p = r.json()
                stats = p.get("stats") or {}
                record("6b) STABILITY: empty health_metrics ⇒ averages None",
                       stats.get("avg_sleep_min_7d") is None
                       and stats.get("avg_hrv_7d") is None
                       and stats.get("avg_rhr_7d") is None,
                       f"sleep={stats.get('avg_sleep_min_7d')} hrv={stats.get('avg_hrv_7d')} rhr={stats.get('avg_rhr_7d')}")
                w = p.get("wearable") or {}
                record("6b) STABILITY: wearable.connected False when no metrics",
                       w.get("connected") is False,
                       f"got={w.get('connected')}")
        finally:
            if original_hm:
                await db.health_metrics.insert_many(original_hm)

    # ── Summary ─────────────────────────────────────────────────
    total = len(results)
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n=== RESULTS: {passed}/{total} passed ===")
    fails = [r for r in results if not r[1]]
    if fails:
        print("\nFAILURES:")
        for n, _, d in fails:
            print(f"  - {n}: {d}")
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
