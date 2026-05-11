"""
Backend tests for Pacote A & F endpoints (FitKeep app).
Run with: python /app/backend_test_pacote_a_f.py
"""
import os
import sys
import json
import time
import requests

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

results = []

def log(name, ok, detail=""):
    status = "PASS" if ok else "FAIL"
    line = f"[{status}] {name}{(' :: ' + detail) if detail else ''}"
    print(line)
    results.append((name, ok, detail))

def test_streak():
    print("\n=== 1) GET /api/streak ===")
    r = requests.get(f"{BASE_URL}/streak", headers=HEADERS, timeout=20)
    log("GET /streak status 200", r.status_code == 200, f"got {r.status_code}: {r.text[:200]}")
    if r.status_code != 200:
        return
    data = r.json()
    print("  body:", json.dumps(data)[:300])
    log("streak.current_streak is int", isinstance(data.get("current_streak"), int))
    log("streak.best_streak is int", isinstance(data.get("best_streak"), int))
    log("streak.trained_today is bool", isinstance(data.get("trained_today"), bool))
    last7 = data.get("last_7_days")
    log("streak.last_7_days is list of len 7",
        isinstance(last7, list) and len(last7) == 7,
        f"len={len(last7) if isinstance(last7, list) else 'N/A'}")
    if isinstance(last7, list):
        log("streak.last_7_days all bool",
            all(isinstance(x, bool) for x in last7),
            f"types={[type(x).__name__ for x in last7]}")

def test_favorites():
    print("\n=== 2) Favorites ===")
    # Cleanup at start: get current state and remove Supino Reto (Barra) if present
    r = requests.get(f"{BASE_URL}/users/favorites", headers=HEADERS, timeout=20)
    log("GET /users/favorites status 200", r.status_code == 200, f"{r.status_code}: {r.text[:200]}")
    if r.status_code != 200:
        return
    data = r.json()
    print("  initial:", json.dumps(data)[:300])
    log("favorites field is list", isinstance(data.get("favorites"), list))
    log("recents field is list", isinstance(data.get("recents"), list))

    initial_favs = data.get("favorites", [])
    target = "Supino Reto (Barra)"
    # Ensure target is NOT in list initially (toggle it off if present)
    if target in initial_favs:
        rr = requests.post(f"{BASE_URL}/users/favorites/toggle",
                          headers=HEADERS, json={"exercise_name": target}, timeout=20)
        print(f"  pre-cleanup toggle off: {rr.status_code}")

    # b) Toggle ON
    r = requests.post(f"{BASE_URL}/users/favorites/toggle",
                      headers=HEADERS, json={"exercise_name": target}, timeout=20)
    log("POST toggle (add) status 200", r.status_code == 200, f"{r.status_code}: {r.text[:200]}")
    if r.status_code == 200:
        d = r.json()
        log("toggle add: favorite=true", d.get("favorite") is True, f"got {d.get('favorite')}")
        log("toggle add: target in favorites",
            target in (d.get("favorites") or []),
            f"favorites={d.get('favorites')}")

    # c) Toggle OFF
    r = requests.post(f"{BASE_URL}/users/favorites/toggle",
                      headers=HEADERS, json={"exercise_name": target}, timeout=20)
    log("POST toggle (remove) status 200", r.status_code == 200, f"{r.status_code}: {r.text[:200]}")
    if r.status_code == 200:
        d = r.json()
        log("toggle remove: favorite=false", d.get("favorite") is False, f"got {d.get('favorite')}")
        log("toggle remove: target NOT in favorites",
            target not in (d.get("favorites") or []),
            f"favorites={d.get('favorites')}")

    # d) Empty exercise_name
    r = requests.post(f"{BASE_URL}/users/favorites/toggle",
                      headers=HEADERS, json={"exercise_name": ""}, timeout=20)
    log("POST toggle empty -> 400", r.status_code == 400,
        f"{r.status_code}: {r.text[:200]}")
    if r.status_code == 400:
        try:
            d = r.json()
            log("toggle empty: detail=='exercise_name required'",
                d.get("detail") == "exercise_name required",
                f"detail={d.get('detail')}")
        except Exception as e:
            log("toggle empty: parse error", False, str(e))

    # missing field entirely
    r = requests.post(f"{BASE_URL}/users/favorites/toggle",
                      headers=HEADERS, json={}, timeout=20)
    log("POST toggle missing field -> 400", r.status_code == 400,
        f"{r.status_code}: {r.text[:200]}")

def test_weekly_summary():
    print("\n=== 3) GET /api/insights/weekly-summary (FREE) ===")
    r = requests.get(f"{BASE_URL}/insights/weekly-summary", headers=HEADERS, timeout=30)
    log("weekly-summary status 200 (FREE)", r.status_code == 200,
        f"{r.status_code}: {r.text[:300]}")
    if r.status_code != 200:
        return
    data = r.json()
    print("  keys:", list(data.keys()))
    for k in ["week_start", "week_end", "current", "previous", "deltas", "top_prs", "total_prs"]:
        log(f"weekly-summary has '{k}'", k in data,
            f"keys={list(data.keys())}")
    cur = data.get("current") or {}
    prev = data.get("previous") or {}
    expected_inner = ["workouts", "total_volume_kg", "avg_kcal", "avg_protein",
                      "avg_carbs", "avg_fat", "days_logged_food"]
    for k in expected_inner:
        log(f"current['{k}'] present", k in cur, f"current keys={list(cur.keys())}")
        log(f"previous['{k}'] present", k in prev, f"previous keys={list(prev.keys())}")
    deltas = data.get("deltas") or {}
    for k in ["workouts", "volume_pct", "kcal_pct", "protein_pct"]:
        log(f"deltas['{k}'] present", k in deltas, f"deltas keys={list(deltas.keys())}")
    log("top_prs is list", isinstance(data.get("top_prs"), list))
    log("total_prs is int", isinstance(data.get("total_prs"), int))

def activate_pro():
    r = requests.post(f"{BASE_URL}/subscription/validate",
                      headers=HEADERS,
                      json={"product_id": "fitkeep_pro_monthly",
                            "purchase_token": "test_token_pacote_af",
                            "order_id": "test_order_pacote_af"},
                      timeout=30)
    print(f"  activate Pro: {r.status_code} {r.text[:200]}")
    return r.status_code == 200

def cancel_pro():
    r = requests.post(f"{BASE_URL}/subscription/cancel", headers=HEADERS, timeout=20)
    print(f"  cancel Pro: {r.status_code} {r.text[:200]}")
    return r.status_code == 200

def test_tdee_recalc():
    print("\n=== 4) GET /api/insights/tdee-recalc (PRO) ===")
    # a) Free user -> 403 PRO_ONLY
    # Make sure we are NOT pro first
    cancel_pro()
    r = requests.get(f"{BASE_URL}/insights/tdee-recalc", headers=HEADERS, timeout=20)
    log("tdee-recalc free -> 403", r.status_code == 403,
        f"{r.status_code}: {r.text[:200]}")
    if r.status_code == 403:
        try:
            log("tdee-recalc free detail==PRO_ONLY",
                r.json().get("detail") == "PRO_ONLY",
                f"detail={r.json().get('detail')}")
        except Exception:
            pass

    # b) Activate Pro
    if not activate_pro():
        log("tdee-recalc: activate Pro", False, "could not activate Pro")
        return
    log("tdee-recalc: activate Pro", True)

    # c) Pro call
    r = requests.get(f"{BASE_URL}/insights/tdee-recalc", headers=HEADERS, timeout=30)
    log("tdee-recalc Pro status 200", r.status_code == 200,
        f"{r.status_code}: {r.text[:300]}")
    if r.status_code == 200:
        data = r.json()
        print("  body:", json.dumps(data)[:400])
        if data.get("insufficient_data") is True:
            log("tdee-recalc: insufficient_data=true", True)
            log("tdee-recalc: reason is str",
                isinstance(data.get("reason"), str),
                f"reason={data.get('reason')}")
        else:
            # Has data path
            log("tdee-recalc: has actual_tdee or similar shape",
                "actual_tdee" in data or "suggested_goal" in data,
                f"keys={list(data.keys())}")

    # d) Cancel Pro
    log("tdee-recalc: cancel Pro", cancel_pro())

def test_macros_coach():
    print("\n=== 5) GET /api/insights/macros-coach (PRO, AI) ===")
    # a) Free -> 403
    cancel_pro()
    r = requests.get(f"{BASE_URL}/insights/macros-coach", headers=HEADERS, timeout=20)
    log("macros-coach free -> 403", r.status_code == 403,
        f"{r.status_code}: {r.text[:200]}")
    if r.status_code == 403:
        try:
            log("macros-coach free detail==PRO_ONLY",
                r.json().get("detail") == "PRO_ONLY",
                f"detail={r.json().get('detail')}")
        except Exception:
            pass

    # b) Activate Pro
    if not activate_pro():
        log("macros-coach: activate Pro", False)
        return
    log("macros-coach: activate Pro", True)

    # c) ONE Pro call
    print("  calling macros-coach (may take 5-10s for GPT-5.2)...")
    r = requests.get(f"{BASE_URL}/insights/macros-coach", headers=HEADERS, timeout=60)
    log("macros-coach Pro status 200", r.status_code == 200,
        f"{r.status_code}: {r.text[:400]}")
    if r.status_code == 200:
        data = r.json()
        print("  body keys:", list(data.keys()))
        if data.get("insufficient_data") is True:
            log("macros-coach: insufficient_data=true OK", True)
        else:
            for k in ["summary", "insights", "action_plan", "week_stats"]:
                log(f"macros-coach has '{k}'", k in data, f"keys={list(data.keys())}")
            log("macros-coach: insights is list",
                isinstance(data.get("insights"), list))
            log("macros-coach: action_plan is list",
                isinstance(data.get("action_plan"), list))

    # d) Cancel Pro
    log("macros-coach: cancel Pro", cancel_pro())

def test_auth_me_regression():
    print("\n=== 6) Regression: GET /api/auth/me ===")
    r = requests.get(f"{BASE_URL}/auth/me", headers=HEADERS, timeout=20)
    log("auth/me status 200", r.status_code == 200, f"{r.status_code}: {r.text[:200]}")
    if r.status_code != 200:
        return
    data = r.json()
    print("  body:", json.dumps(data)[:300])
    for k in ["user_id", "email", "name", "picture", "is_pro", "pro_expiry_date"]:
        log(f"auth/me has '{k}'", k in data, f"keys={list(data.keys())}")
    log("auth/me is_pro==False", data.get("is_pro") is False,
        f"is_pro={data.get('is_pro')}")
    log("auth/me pro_expiry_date is None",
        data.get("pro_expiry_date") is None,
        f"pro_expiry_date={data.get('pro_expiry_date')}")

def cleanup_pro_state():
    """Ensure Pro is canceled and ai_usage cleared at end."""
    print("\n=== CLEANUP ===")
    r = requests.post(f"{BASE_URL}/subscription/cancel", headers=HEADERS, timeout=20)
    print(f"  final cancel Pro: {r.status_code}")
    # Clear ai_usage via Mongo
    try:
        from pymongo import MongoClient
        from dotenv import dotenv_values
        env = dotenv_values("/app/backend/.env")
        mongo_url = env.get("MONGO_URL", "mongodb://localhost:27017")
        client = MongoClient(mongo_url)
        db_name = env.get("DB_NAME", "test_database")
        db = client[db_name]
        res = db.ai_usage.delete_many({"user_id": "test-user-fitpulse"})
        print(f"  ai_usage deleted: {res.deleted_count}")
    except Exception as e:
        print(f"  cleanup note: {e}")

def main():
    test_streak()
    test_favorites()
    test_weekly_summary()
    test_tdee_recalc()
    test_macros_coach()
    cleanup_pro_state()
    test_auth_me_regression()

    print("\n" + "=" * 60)
    passed = sum(1 for _, ok, _ in results if ok)
    failed = sum(1 for _, ok, _ in results if not ok)
    print(f"TOTAL: {passed} passed, {failed} failed, {len(results)} total")
    if failed:
        print("\nFAILURES:")
        for name, ok, detail in results:
            if not ok:
                print(f"  - {name} :: {detail}")
    sys.exit(0 if failed == 0 else 1)

if __name__ == "__main__":
    main()
