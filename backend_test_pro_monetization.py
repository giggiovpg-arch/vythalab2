"""
Backend tests for the 4 NEW Pro monetization endpoints in /app/backend/pro_features.py
Mounted via build_pro_router under /api/pro.

Endpoints:
  1. GET  /api/pro/readiness
  2. POST /api/pro/running-plan/generate
  3. GET  /api/pro/running-plan
  4. POST /api/pro/post-run-analysis
  5. GET  /api/pro/weekly-insights
"""
import os
import sys
import asyncio
import uuid
import json
from datetime import datetime, timezone, timedelta
import httpx
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
H_AUTH = {"Authorization": f"Bearer {TOKEN}"}

# Mongo for state mutation
MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "fitpulse_db"

results = []

def log(name, ok, detail=""):
    icon = "✅" if ok else "❌"
    print(f"{icon} {name}{' — ' + detail if detail else ''}")
    results.append((ok, name, detail))


async def set_pro(db, pro: bool):
    await db.users.update_one(
        {"user_id": USER_ID},
        {"$set": {"is_pro": pro, "pro_expiry_date": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat() if pro else None}},
    )


async def main():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]

    async with httpx.AsyncClient(base_url=BASE_URL, timeout=120.0) as http:

        # ─────────────────────────────────────────────
        # PART A: Auth gating (no token → 401)
        # ─────────────────────────────────────────────
        print("\n=== A) No-token: expect 401 ===")
        # Make sure user is_pro = false before starting
        await set_pro(db, False)

        # GET endpoints
        for path in ["/pro/readiness", "/pro/running-plan", "/pro/weekly-insights"]:
            r = await http.get(path)
            log(f"GET {path} no auth → 401", r.status_code == 401, f"got {r.status_code}")
        # POST endpoints
        r = await http.post("/pro/running-plan/generate", json={"goal": "5k", "weeks": 4, "runs_per_week": 3, "current_level": "intermediate"})
        log("POST /pro/running-plan/generate no auth → 401", r.status_code == 401, f"got {r.status_code}")
        r = await http.post("/pro/post-run-analysis", json={"session_id": "x"})
        log("POST /pro/post-run-analysis no auth → 401", r.status_code == 401, f"got {r.status_code}")

        # ─────────────────────────────────────────────
        # PART B: Authenticated, is_pro=false → 403 PRO_ONLY
        # ─────────────────────────────────────────────
        print("\n=== B) With token, is_pro=false: expect 403 PRO_ONLY ===")
        await set_pro(db, False)
        for method, path, body in [
            ("GET", "/pro/readiness", None),
            ("POST", "/pro/running-plan/generate", {"goal": "5k", "weeks": 4, "runs_per_week": 3, "current_level": "intermediate"}),
            ("GET", "/pro/running-plan", None),
            ("POST", "/pro/post-run-analysis", {"session_id": "x"}),
            ("GET", "/pro/weekly-insights", None),
        ]:
            if method == "GET":
                r = await http.get(path, headers=H_AUTH)
            else:
                r = await http.post(path, headers=H_AUTH, json=body)
            ok = r.status_code == 403
            detail_match = False
            try:
                detail_match = r.json().get("detail") == "PRO_ONLY"
            except Exception:
                pass
            log(f"{method} {path} free user → 403 PRO_ONLY", ok and detail_match, f"got {r.status_code} body={r.text[:120]}")

        # ─────────────────────────────────────────────
        # PART C: Pydantic validation (malformed body)
        # ─────────────────────────────────────────────
        # Use pro=true to bypass auth-gate; then validate Pydantic 422
        await set_pro(db, True)
        print("\n=== C) Pydantic schema validation ===")
        # Missing required `goal` in running-plan request
        r = await http.post("/pro/running-plan/generate", headers=H_AUTH, json={"weeks": 4})
        log("POST /pro/running-plan/generate missing goal → 422", r.status_code == 422, f"got {r.status_code}")
        # Missing required `session_id`
        r = await http.post("/pro/post-run-analysis", headers=H_AUTH, json={})
        log("POST /pro/post-run-analysis missing session_id → 422", r.status_code == 422, f"got {r.status_code}")

        # ─────────────────────────────────────────────
        # PART D: Pro user happy-path
        # ─────────────────────────────────────────────
        print("\n=== D) Pro user happy path ===")

        # D1 - GET /pro/readiness
        r = await http.get("/pro/readiness", headers=H_AUTH)
        if r.status_code != 200:
            log("GET /pro/readiness as Pro", False, f"status {r.status_code} body={r.text[:200]}")
        else:
            j = r.json()
            shape_ok = (
                isinstance(j.get("score"), int) and 0 <= j["score"] <= 100
                and isinstance(j.get("status"), str)
                and isinstance(j.get("recommendation"), str)
                and isinstance(j.get("components"), dict)
                and all(k in j["components"] for k in ["recovery", "sleep", "rpe", "adherence", "activity"])
                and isinstance(j.get("calculated_at"), str)
            )
            log("GET /pro/readiness shape & ranges", shape_ok, f"score={j.get('score')} status={j.get('status')} comps={j.get('components')}")

        # D2 - POST /pro/running-plan/generate (real LLM call - may take some time)
        plan_payload = {"goal": "5k", "weeks": 4, "runs_per_week": 3, "current_level": "intermediate"}
        print("  • Calling AI to generate running plan (≈15-30s)...")
        plan_doc = None
        try:
            r = await http.post("/pro/running-plan/generate", headers=H_AUTH, json=plan_payload, timeout=120.0)
            if r.status_code != 200:
                log("POST /pro/running-plan/generate as Pro", False, f"status {r.status_code} body={r.text[:300]}")
            else:
                plan_doc = r.json()
                required = ["name", "goal", "weeks", "summary", "schedule", "tips"]
                missing = [k for k in required if k not in plan_doc]
                shape_ok = (
                    not missing
                    and isinstance(plan_doc.get("schedule"), list)
                    and isinstance(plan_doc.get("tips"), list)
                )
                log("POST /pro/running-plan/generate shape", shape_ok, f"missing={missing} weeks={plan_doc.get('weeks')} schedule_len={len(plan_doc.get('schedule', []))}")

                # Verify persistence in db.running_plans
                persisted = await db.running_plans.find_one({"user_id": USER_ID}, sort=[("created_at", -1)])
                log("Running plan persisted to db.running_plans", persisted is not None, f"plan_id={persisted.get('plan_id') if persisted else None}")
        except Exception as e:
            log("POST /pro/running-plan/generate exception", False, str(e))

        # D3 - GET /pro/running-plan (latest saved)
        r = await http.get("/pro/running-plan", headers=H_AUTH)
        if r.status_code != 200:
            log("GET /pro/running-plan as Pro", False, f"status {r.status_code} body={r.text[:200]}")
        else:
            j = r.json()
            has_keys = isinstance(j, dict) and ("name" in j or "schedule" in j) and "plan_id" in j
            log("GET /pro/running-plan returns saved plan", has_keys, f"keys={list(j.keys())[:10]}")

        # D4 - GET /pro/weekly-insights (calls LLM)
        print("  • Calling AI for weekly insights (≈10-25s)...")
        try:
            r = await http.get("/pro/weekly-insights", headers=H_AUTH, timeout=120.0)
            if r.status_code != 200:
                log("GET /pro/weekly-insights as Pro", False, f"status {r.status_code} body={r.text[:300]}")
            else:
                j = r.json()
                # Required fields
                required = ["headline", "wins", "concerns", "next_week_focus", "key_metric", "stats", "generated_at"]
                missing = [k for k in required if k not in j]
                stats_keys = ["workouts", "total_volume_kg", "runs", "run_km", "avg_calories", "avg_protein"]
                km_keys = ["label", "value", "unit"]
                stats_ok = isinstance(j.get("stats"), dict) and all(k in j["stats"] for k in stats_keys)
                km_ok = isinstance(j.get("key_metric"), dict) and all(k in j["key_metric"] for k in km_keys)
                shape_ok = not missing and stats_ok and km_ok and isinstance(j.get("wins"), list) and isinstance(j.get("concerns"), list)
                log("GET /pro/weekly-insights shape", shape_ok, f"missing={missing} stats_ok={stats_ok} km_ok={km_ok}")
        except Exception as e:
            log("GET /pro/weekly-insights exception", False, str(e))

        # D5 - POST /pro/post-run-analysis: 404 when session doesn't exist
        r = await http.post("/pro/post-run-analysis", headers=H_AUTH, json={"session_id": "nonexistent_xyz"})
        log("POST /pro/post-run-analysis nonexistent → 404", r.status_code == 404, f"got {r.status_code}")

        # D6 - Seed a running session into db.running_sessions (the collection pro_features uses)
        seed_session_id = f"rs_test_{uuid.uuid4().hex[:8]}"
        seed_doc = {
            "session_id": seed_session_id,
            "user_id": USER_ID,
            "distance_km": 5.0,
            "avg_pace": "5:30",
            "duration_min": 27,
            "avg_hr": 152,
            "calories": 320,
            "date": datetime.now(timezone.utc).date().isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.running_sessions.insert_one(seed_doc)

        print("  • Calling AI for post-run analysis (≈10-25s)...")
        try:
            r = await http.post(
                "/pro/post-run-analysis",
                headers=H_AUTH,
                json={"session_id": seed_session_id},
                timeout=120.0,
            )
            if r.status_code != 200:
                log("POST /pro/post-run-analysis as Pro", False, f"status {r.status_code} body={r.text[:300]}")
            else:
                j = r.json()
                required = ["headline", "highlights", "improvements", "trend_insight", "next_workout"]
                missing = [k for k in required if k not in j]
                shape_ok = (
                    not missing
                    and isinstance(j.get("highlights"), list)
                    and isinstance(j.get("improvements"), list)
                )
                log("POST /pro/post-run-analysis shape", shape_ok, f"missing={missing}")
                # Verify persistence on the session
                upd = await db.running_sessions.find_one({"session_id": seed_session_id})
                log("post-run analysis persisted on session", bool(upd and upd.get("ai_analysis")), "")
        except Exception as e:
            log("POST /pro/post-run-analysis exception", False, str(e))

        # ─── Cleanup ──────────────────────────────────
        print("\n=== Cleanup ===")
        await db.running_sessions.delete_many({"session_id": seed_session_id})
        await db.running_plans.delete_many({"user_id": USER_ID})
        await set_pro(db, False)
        print("✓ Cleanup complete (running_sessions seed, running_plans, user.is_pro reset)")

    # Summary
    print("\n" + "=" * 60)
    passed = sum(1 for r in results if r[0])
    total = len(results)
    print(f"RESULTS: {passed}/{total} assertions passed")
    if passed != total:
        print("\nFailures:")
        for ok, name, det in results:
            if not ok:
                print(f"  ❌ {name} — {det}")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
