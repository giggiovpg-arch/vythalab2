"""
Test POST /api/pro/post-run-analysis end-to-end after db unification fix.
Verifies the P0 fix in commit 28e217e (pro_features.py uses db.run_sessions).
"""
import os
import json
import requests
from pymongo import MongoClient

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}
USER_ID = "test-user-fitpulse"

MONGO = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
client = MongoClient(MONGO)
# detect db name
db_names = [n for n in client.list_database_names() if n not in ("admin", "local", "config")]
print("Mongo dbs:", db_names)
# pick the one with users having our user_id
db = None
for n in db_names:
    if client[n].users.count_documents({"user_id": USER_ID}) > 0:
        db = client[n]
        print(f"Using db: {n}")
        break
if db is None:
    db = client[db_names[0]]
    print(f"Fallback db: {db.name}")


def set_pro(state: bool):
    from datetime import datetime, timezone, timedelta
    expiry = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat() if state else None
    db.users.update_one(
        {"user_id": USER_ID},
        {"$set": {"is_pro": state, "pro_expiry_date": expiry}},
    )


def cleanup():
    # Remove test runs
    db.run_sessions.delete_many({"user_id": USER_ID, "_test": True})
    set_pro(False)


results = []
def log(name, ok, detail=""):
    sym = "PASS" if ok else "FAIL"
    print(f"[{sym}] {name} :: {detail}")
    results.append((name, ok, detail))


def main():
    # Activate pro
    set_pro(True)
    me = requests.get(f"{BASE}/auth/me", headers=HEADERS).json()
    log("Pro activation", me.get("is_pro") is True, f"is_pro={me.get('is_pro')}")

    # 1) Create a run via POST /api/runs (writes to db.run_sessions)
    payload = {
        "distance_km": 5.0,
        "duration_seconds": 27 * 60,  # 27 minutes
        "avg_pace": "5:24",
        "calories_burned": 320,
        "route_points": [],
    }
    r = requests.post(f"{BASE}/runs", headers=HEADERS, json=payload)
    log("POST /api/runs", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    if r.status_code != 200:
        return
    run = r.json()
    run_id = run.get("run_id")
    print(f"Created run_id={run_id}; keys={list(run.keys())}")

    # Mark for cleanup
    db.run_sessions.update_one({"run_id": run_id}, {"$set": {"_test": True}})

    # 2) Call /api/pro/post-run-analysis using the id from /api/runs
    # The endpoint expects 'session_id' in the body, but the run doc has 'run_id'.
    # Test both interpretations:
    print("\n--- Attempt A: send the run_id value as session_id ---")
    r2 = requests.post(
        f"{BASE}/pro/post-run-analysis",
        headers=HEADERS,
        json={"session_id": run_id},
    )
    print(f"status={r2.status_code} body={r2.text[:500]}")
    analysis_ok = r2.status_code == 200
    log(
        "POST /api/pro/post-run-analysis (run_id as session_id)",
        analysis_ok,
        f"status={r2.status_code}",
    )

    # If it returned 404, the field name mismatch (session_id vs run_id) is the bug
    if r2.status_code == 404:
        print("\n--- 404 detected: testing field name mismatch hypothesis ---")
        # Patch the doc to also have session_id == run_id and retry
        db.run_sessions.update_one({"run_id": run_id}, {"$set": {"session_id": run_id}})
        r2b = requests.post(
            f"{BASE}/pro/post-run-analysis",
            headers=HEADERS,
            json={"session_id": run_id},
        )
        print(f"after patching session_id field: status={r2b.status_code} body={r2b.text[:300]}")
        if r2b.status_code == 200:
            log(
                "Field-mismatch hypothesis CONFIRMED",
                False,
                "pro_features.py queries by 'session_id' but POST /api/runs writes 'run_id'. After patching session_id=run_id in mongo, the call succeeded.",
            )
            r2 = r2b  # use the successful one for downstream checks

    if r2.status_code == 200:
        body = r2.json()
        print(f"Analysis keys: {list(body.keys())}")
        for k in ("headline", "highlights", "improvements", "trend_insight", "next_workout"):
            log(f"analysis has '{k}'", k in body, f"value={str(body.get(k))[:80]}")

        # 3) Verify ai_analysis persisted (check Mongo directly + via GET /api/runs)
        run_doc = db.run_sessions.find_one({"run_id": run_id})
        has_ai = "ai_analysis" in (run_doc or {})
        log("ai_analysis persisted in mongo", has_ai, f"keys={list(run_doc.keys()) if run_doc else None}")

        r3 = requests.get(f"{BASE}/runs", headers=HEADERS)
        if r3.status_code == 200:
            runs = r3.json()
            matched = next((x for x in runs if x.get("run_id") == run_id), None)
            log("GET /api/runs returns the run", matched is not None, f"found={bool(matched)}")
            if matched:
                log("ai_analysis present in /api/runs result", "ai_analysis" in matched, f"keys={list(matched.keys())}")

    # 4) Invalid session_id → 404
    r4 = requests.post(
        f"{BASE}/pro/post-run-analysis",
        headers=HEADERS,
        json={"session_id": "definitely_not_a_real_run_id_xyz"},
    )
    log("Invalid session_id → 404", r4.status_code == 404, f"status={r4.status_code} body={r4.text[:150]}")

    # 5) Non-Pro → 403
    set_pro(False)
    r5 = requests.post(
        f"{BASE}/pro/post-run-analysis",
        headers=HEADERS,
        json={"session_id": run_id},
    )
    log("Non-Pro user → 403 PRO_ONLY", r5.status_code == 403, f"status={r5.status_code} body={r5.text[:150]}")

    # 6) Weekly insights (Pro)
    set_pro(True)
    r6 = requests.get(f"{BASE}/pro/weekly-insights", headers=HEADERS)
    log("GET /api/pro/weekly-insights", r6.status_code == 200, f"status={r6.status_code} body={r6.text[:300]}")
    if r6.status_code == 200:
        wk = r6.json()
        stats = wk.get("stats", {})
        log("weekly-insights stats.runs counts our run", stats.get("runs", 0) >= 1, f"runs={stats.get('runs')}")
        log("weekly-insights run_km >= 5.0", stats.get("run_km", 0) >= 5.0, f"run_km={stats.get('run_km')}")


try:
    main()
finally:
    cleanup()
    print("\n=== SUMMARY ===")
    p = sum(1 for _, ok, _ in results if ok)
    f = sum(1 for _, ok, _ in results if not ok)
    print(f"PASS: {p}, FAIL: {f}")
    for name, ok, detail in results:
        if not ok:
            print(f"  FAIL :: {name} :: {detail}")
