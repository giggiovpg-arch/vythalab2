"""Smoke + regression test for the server.py refactor (core.* + routers.*).

Validates:
  1. Auth (/api/auth/me)
  2. Water (water, water/history)
  3. Supplements (supplements CRUD, supplements/today)
  4. Measurements (POST + GET)
  5. Runs (POST + GET)
  6. Progress (nutrition / volume / runs)
  7. Schedule (GET, GET /today)
  8. Regression: /api/dashboard, /api/streak (still in server.py)
  9. Pro Post-Run Analysis (validates core.gamification wiring + auth)
"""
import os
import sys
import json
import asyncio
import requests

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

results = []
created_supp_ids = []
created_run_ids = []
created_measurement_ids = []


def rec(group, ok, detail=""):
    icon = "✅" if ok else "❌"
    results.append((group, ok, detail))
    print(f"{icon} [{group}] {detail}")


def get(path, **kw):
    return requests.get(f"{BASE}{path}", headers=HEADERS, timeout=30, **kw)


def post(path, json_body=None, **kw):
    return requests.post(f"{BASE}{path}", headers=HEADERS, json=json_body, timeout=60, **kw)


def put(path, json_body=None, **kw):
    return requests.put(f"{BASE}{path}", headers=HEADERS, json=json_body, timeout=30, **kw)


def delete(path, **kw):
    return requests.delete(f"{BASE}{path}", headers=HEADERS, timeout=30, **kw)


# 1. AUTH
def test_auth():
    r = get("/auth/me")
    if r.status_code != 200:
        rec("auth", False, f"/auth/me -> {r.status_code} {r.text[:200]}")
        return False
    data = r.json()
    if data.get("user_id") != USER_ID:
        rec("auth", False, f"user_id mismatch: got {data.get('user_id')}")
        return False
    rec("auth", True, f"/auth/me -> 200 user_id={data['user_id']} is_pro={data.get('is_pro')}")
    return True


# 2. WATER
def test_water():
    ok = True
    r = get("/water")
    if r.status_code != 200:
        rec("water", False, f"GET /water -> {r.status_code}")
        ok = False
    else:
        d = r.json()
        if "cups" not in d or "date" not in d:
            rec("water", False, f"GET /water missing fields: {d}")
            ok = False
        else:
            rec("water", True, f"GET /water -> cups={d['cups']} date={d['date']}")
    # PUT cups=5
    r = put("/water", {"cups": 5})
    if r.status_code != 200 or r.json().get("cups") != 5:
        rec("water", False, f"PUT /water cups=5 -> {r.status_code} {r.text[:200]}")
        ok = False
    else:
        rec("water", True, "PUT /water cups=5 -> ok")
    # history
    r = get("/water/history?days=7")
    if r.status_code != 200 or not isinstance(r.json(), list):
        rec("water", False, f"GET /water/history -> {r.status_code} {r.text[:200]}")
        ok = False
    else:
        rec("water", True, f"GET /water/history -> {len(r.json())} entries")
    return ok


# 3. SUPPLEMENTS
def test_supplements():
    ok = True
    r = get("/supplements")
    if r.status_code != 200 or not isinstance(r.json(), list):
        rec("supplements", False, f"GET /supplements -> {r.status_code}")
        ok = False
    else:
        rec("supplements", True, f"GET /supplements -> {len(r.json())} items")
    # POST
    r = post("/supplements", {"name": "Whey Protein Test", "quantity": "30", "unit": "grams"})
    if r.status_code != 200:
        rec("supplements", False, f"POST /supplements -> {r.status_code} {r.text[:200]}")
        ok = False
    else:
        sid = r.json().get("supplement_id")
        if not sid:
            rec("supplements", False, "POST /supplements no supplement_id")
            ok = False
        else:
            created_supp_ids.append(sid)
            rec("supplements", True, f"POST /supplements -> {sid}")
            # DELETE it
            r2 = delete(f"/supplements/{sid}")
            if r2.status_code != 200:
                rec("supplements", False, f"DELETE /supplements/{sid} -> {r2.status_code}")
                ok = False
            else:
                rec("supplements", True, f"DELETE /supplements/{sid} -> ok")
                created_supp_ids.remove(sid)
    # today GET
    r = get("/supplements/today")
    if r.status_code != 200:
        rec("supplements", False, f"GET /supplements/today -> {r.status_code}")
        ok = False
    else:
        d = r.json()
        if "taken" not in d:
            rec("supplements", False, f"GET /supplements/today missing 'taken': {d}")
            ok = False
        else:
            rec("supplements", True, f"GET /supplements/today -> taken={d['taken']}")
    # today PUT
    r = put("/supplements/today", {"taken": ["sup_dummy"]})
    if r.status_code != 200 or r.json().get("taken") != ["sup_dummy"]:
        rec("supplements", False, f"PUT /supplements/today -> {r.status_code} {r.text[:200]}")
        ok = False
    else:
        rec("supplements", True, "PUT /supplements/today -> ok")
    # cleanup: reset today taken
    put("/supplements/today", {"taken": []})
    return ok


# 4. MEASUREMENTS
def test_measurements():
    ok = True
    r = post("/measurements", {"weight": 80, "body_fat": 15, "muscle_mass": 38})
    if r.status_code != 200:
        rec("measurements", False, f"POST /measurements -> {r.status_code} {r.text[:200]}")
        ok = False
    else:
        d = r.json()
        if d.get("weight") != 80:
            rec("measurements", False, f"POST /measurements weight mismatch: {d}")
            ok = False
        else:
            created_measurement_ids.append(d.get("measurement_id"))
            rec("measurements", True, f"POST /measurements -> {d.get('measurement_id')} weight=80")
    r = get("/measurements")
    if r.status_code != 200 or not isinstance(r.json(), list):
        rec("measurements", False, f"GET /measurements -> {r.status_code}")
        ok = False
    else:
        rec("measurements", True, f"GET /measurements -> {len(r.json())} entries")
    return ok


# 5. RUNS
def test_runs():
    ok = True
    r = post("/runs", {"distance_km": 1.0, "duration_seconds": 300, "calories_burned": 50})
    if r.status_code != 200:
        rec("runs", False, f"POST /runs -> {r.status_code} {r.text[:200]}")
        return False
    d = r.json()
    rid = d.get("run_id")
    if not rid:
        rec("runs", False, f"POST /runs no run_id: {d}")
        ok = False
    else:
        created_run_ids.append(rid)
        rec("runs", True, f"POST /runs -> {rid} pace={d.get('avg_pace')}")
    r = get("/runs")
    if r.status_code != 200 or not isinstance(r.json(), list):
        rec("runs", False, f"GET /runs -> {r.status_code}")
        ok = False
    else:
        rec("runs", True, f"GET /runs -> {len(r.json())} runs")
    return ok


# 6. PROGRESS
def test_progress():
    ok = True
    for p in ["/progress/nutrition?days=7", "/progress/volume?days=7", "/progress/runs?days=7"]:
        r = get(p)
        if r.status_code != 200 or not isinstance(r.json(), list):
            rec("progress", False, f"GET {p} -> {r.status_code} {r.text[:200]}")
            ok = False
        else:
            rec("progress", True, f"GET {p} -> {len(r.json())} entries")
    return ok


# 7. SCHEDULE
def test_schedule():
    ok = True
    r = get("/schedule")
    if r.status_code != 200:
        rec("schedule", False, f"GET /schedule -> {r.status_code}")
        ok = False
    else:
        d = r.json()
        if "schedule" not in d or "repeat_weekly" not in d:
            rec("schedule", False, f"GET /schedule missing keys: {d}")
            ok = False
        else:
            rec("schedule", True, f"GET /schedule -> repeat_weekly={d['repeat_weekly']}")
    r = get("/schedule/today")
    if r.status_code != 200:
        rec("schedule", False, f"GET /schedule/today -> {r.status_code}")
        ok = False
    else:
        d = r.json()
        if "day" not in d:
            rec("schedule", False, f"GET /schedule/today missing 'day': {d}")
            ok = False
        else:
            rec("schedule", True, f"GET /schedule/today -> day={d['day']}")
    return ok


# 8. REGRESSION
def test_regression():
    ok = True
    r = get("/dashboard")
    if r.status_code != 200:
        rec("regression", False, f"GET /dashboard -> {r.status_code}")
        ok = False
    else:
        d = r.json()
        rec("regression", True, f"GET /dashboard -> 200 keys={list(d.keys())[:6]}")
    r = get("/streak")
    if r.status_code != 200:
        rec("regression", False, f"GET /streak -> {r.status_code}")
        ok = False
    else:
        d = r.json()
        if "current_streak" not in d or "last_7_days" not in d:
            rec("regression", False, f"GET /streak missing fields: {d}")
            ok = False
        else:
            rec("regression", True, f"GET /streak -> current={d['current_streak']} best={d.get('best_streak')}")
    return ok


# 9. PRO POST-RUN ANALYSIS
def test_pro_post_run():
    ok = True
    # Activate Pro
    r = post("/subscription/validate", {
        "product_id": "fitkeep_pro_monthly",
        "purchase_token": "smoke_test_token",
        "order_id": "smoke_test_order",
    })
    if r.status_code != 200:
        rec("pro_post_run", False, f"subscription/validate -> {r.status_code} {r.text[:200]}")
        return False
    rec("pro_post_run", True, "subscription/validate -> is_pro=true")
    # Create a fresh run with enough data so the analyzer can produce something meaningful
    r = post("/runs", {
        "distance_km": 5.2,
        "duration_seconds": 1680,
        "calories_burned": 380,
    })
    if r.status_code != 200:
        rec("pro_post_run", False, f"POST /runs -> {r.status_code}")
        ok = False
    else:
        rid = r.json().get("run_id")
        created_run_ids.append(rid)
        rec("pro_post_run", True, f"POST /runs -> {rid}")
        # Call post-run-analysis
        r2 = post("/pro/post-run-analysis", {"session_id": rid})
        if r2.status_code != 200:
            rec("pro_post_run", False, f"POST /pro/post-run-analysis -> {r2.status_code} {r2.text[:400]}")
            ok = False
        else:
            ana = r2.json()
            # Expect some structured JSON keys (analysis, suggestions, etc.) — we just verify it's a dict
            if not isinstance(ana, dict):
                rec("pro_post_run", False, f"post-run-analysis not a dict: {ana}")
                ok = False
            else:
                rec("pro_post_run", True, f"POST /pro/post-run-analysis -> 200 keys={list(ana.keys())[:10]}")
    # Cancel Pro / reset
    r = post("/subscription/cancel")
    if r.status_code == 200:
        rec("pro_post_run", True, "subscription/cancel -> is_pro=false")
    else:
        rec("pro_post_run", False, f"subscription/cancel -> {r.status_code}")
    return ok


# CLEANUP
def cleanup():
    print("\n--- CLEANUP ---")
    # Delete created supplements (in case)
    for sid in list(created_supp_ids):
        try:
            r = delete(f"/supplements/{sid}")
            print(f"  cleanup supplement {sid}: {r.status_code}")
        except Exception as e:
            print(f"  cleanup supplement {sid}: ERROR {e}")
    # Delete created runs and measurements via Mongo directly
    try:
        from motor.motor_asyncio import AsyncIOMotorClient

        async def _wipe():
            cli = AsyncIOMotorClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))
            db_ = cli[os.environ.get("DB_NAME", "fitpulse_db")]
            if created_run_ids:
                res = await db_.run_sessions.delete_many({"run_id": {"$in": created_run_ids}})
                print(f"  cleanup runs: deleted {res.deleted_count}")
            if created_measurement_ids:
                res = await db_.body_measurements.delete_many({"measurement_id": {"$in": created_measurement_ids}})
                print(f"  cleanup measurements: deleted {res.deleted_count}")
            # Reset user to is_pro=false (defensive in case Pro test failed mid-flight)
            await db_.users.update_one({"user_id": USER_ID}, {"$set": {"is_pro": False, "pro_expiry_date": None}})
            print("  cleanup user.is_pro reset -> False")
            cli.close()

        asyncio.run(_wipe())
    except Exception as e:
        print(f"  cleanup mongo wipe FAILED: {e}")


def main():
    print(f"\n=== Smoke-test refactor against {BASE} ===\n")
    tests = [
        ("auth", test_auth),
        ("water", test_water),
        ("supplements", test_supplements),
        ("measurements", test_measurements),
        ("runs", test_runs),
        ("progress", test_progress),
        ("schedule", test_schedule),
        ("regression", test_regression),
        ("pro_post_run", test_pro_post_run),
    ]
    summary = {}
    for name, fn in tests:
        try:
            summary[name] = fn()
        except Exception as e:
            rec(name, False, f"EXCEPTION {type(e).__name__}: {e}")
            summary[name] = False
    cleanup()
    print("\n=== SUMMARY ===")
    for n, ok in summary.items():
        print(f"  {'PASS' if ok else 'FAIL'}: {n}")
    failed = [n for n, ok in summary.items() if not ok]
    if failed:
        print(f"\n{len(failed)} group(s) failed: {failed}")
        sys.exit(1)
    print("\nAll groups PASS")


if __name__ == "__main__":
    main()
