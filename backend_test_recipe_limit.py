"""
Regression test for FitKeep recipe limit (Free: 3 / Pro: unlimited=999).
Auth: Bearer test_session_fitpulse_123 (test-user-fitpulse, FREE initially)
"""
import requests
import json
import sys

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

results = []

def log(name, passed, detail=""):
    sym = "✅" if passed else "❌"
    msg = f"{sym} {name}"
    if detail:
        msg += f" | {detail}"
    print(msg)
    results.append((name, passed, detail))

def pre_cleanup():
    """Before starting, make sure user is FREE and recipes empty."""
    # Cancel any Pro state
    try:
        r = requests.post(f"{BASE}/subscription/cancel", headers=HEADERS, timeout=15)
        print(f"[pre-cleanup] subscription/cancel -> {r.status_code}")
    except Exception as e:
        print(f"[pre-cleanup] cancel err: {e}")
    # Delete all existing recipes
    r = requests.get(f"{BASE}/recipes", headers=HEADERS, timeout=15)
    if r.status_code == 200:
        for rec in r.json().get("recipes", []):
            rid = rec.get("recipe_id")
            if rid:
                dr = requests.delete(f"{BASE}/recipes/{rid}", headers=HEADERS, timeout=15)
                print(f"[pre-cleanup] DELETE /recipes/{rid} -> {dr.status_code}")

def main():
    pre_cleanup()

    # ============ 1) GET /api/recipes initial ============
    r = requests.get(f"{BASE}/recipes", headers=HEADERS, timeout=15)
    ok = r.status_code == 200
    data = r.json() if ok else {}
    shape_ok = all(k in data for k in ("recipes", "limit", "is_pro", "count"))
    log(
        "T1 GET /recipes initial shape",
        ok and shape_ok and data.get("count") == 0
        and data.get("limit") == 3 and data.get("is_pro") is False
        and data.get("recipes") == [],
        f"status={r.status_code}, body={data}",
    )

    created_ids = []

    # ============ 2-4) POST /api/recipes x3 ============
    bodies = [
        {"name": "R1", "calories": 100, "protein": 10, "carbs": 10, "fat": 2},
        {"name": "R2", "calories": 100, "protein": 10},
        {"name": "R3", "calories": 100},
    ]
    for i, b in enumerate(bodies, start=2):
        r = requests.post(f"{BASE}/recipes", headers=HEADERS, json=b, timeout=15)
        ok = r.status_code == 200
        try:
            jd = r.json()
        except Exception:
            jd = {}
        if ok and jd.get("recipe_id"):
            created_ids.append(jd["recipe_id"])
        log(f"T{i} POST /recipes {b['name']}", ok, f"status={r.status_code}, id={jd.get('recipe_id')}")

    # ============ 5) GET /api/recipes count:3 ============
    r = requests.get(f"{BASE}/recipes", headers=HEADERS, timeout=15)
    data = r.json() if r.status_code == 200 else {}
    log(
        "T5 GET /recipes count=3, limit=3, is_pro=false",
        r.status_code == 200 and data.get("count") == 3
        and data.get("limit") == 3 and data.get("is_pro") is False,
        f"status={r.status_code}, count={data.get('count')}, limit={data.get('limit')}, is_pro={data.get('is_pro')}",
    )

    # ============ 6) POST /api/recipes R4 → 403 RECIPE_LIMIT_REACHED ============
    r = requests.post(
        f"{BASE}/recipes", headers=HEADERS,
        json={"name": "R4", "calories": 100}, timeout=15
    )
    detail = ""
    try:
        detail = r.json().get("detail", "")
    except Exception:
        pass
    log(
        "T6 POST /recipes R4 Free → 403 RECIPE_LIMIT_REACHED",
        r.status_code == 403 and detail == "RECIPE_LIMIT_REACHED",
        f"status={r.status_code}, detail={detail}",
    )

    # ============ 7) Activate Pro ============
    r = requests.post(
        f"{BASE}/subscription/validate", headers=HEADERS,
        json={"product_id": "fitkeep_pro_monthly", "purchase_token": "x", "order_id": "y"},
        timeout=15,
    )
    try:
        vd = r.json()
    except Exception:
        vd = {}
    log(
        "T7 POST /subscription/validate → is_pro=true",
        r.status_code == 200 and vd.get("is_pro") is True,
        f"status={r.status_code}, is_pro={vd.get('is_pro')}",
    )

    # ============ 8-9) POST /api/recipes R4, R5 (Pro) ============
    for i, nm in [(8, "R4"), (9, "R5")]:
        r = requests.post(
            f"{BASE}/recipes", headers=HEADERS,
            json={"name": nm, "calories": 100}, timeout=15,
        )
        try:
            jd = r.json()
        except Exception:
            jd = {}
        if r.status_code == 200 and jd.get("recipe_id"):
            created_ids.append(jd["recipe_id"])
        log(f"T{i} POST /recipes {nm} (Pro) → 200", r.status_code == 200, f"status={r.status_code}, id={jd.get('recipe_id')}")

    # ============ 10) GET /api/recipes count:5, limit:999, is_pro:true ============
    r = requests.get(f"{BASE}/recipes", headers=HEADERS, timeout=15)
    data = r.json() if r.status_code == 200 else {}
    log(
        "T10 GET /recipes count=5, limit=999, is_pro=true",
        r.status_code == 200 and data.get("count") == 5
        and data.get("limit") == 999 and data.get("is_pro") is True,
        f"status={r.status_code}, count={data.get('count')}, limit={data.get('limit')}, is_pro={data.get('is_pro')}",
    )

    # ============ 11) POST /subscription/cancel → is_pro:false ============
    r = requests.post(f"{BASE}/subscription/cancel", headers=HEADERS, timeout=15)
    try:
        cd = r.json()
    except Exception:
        cd = {}
    log(
        "T11 POST /subscription/cancel → is_pro=false",
        r.status_code == 200 and cd.get("is_pro") is False,
        f"status={r.status_code}, is_pro={cd.get('is_pro')}",
    )

    # ============ 12) CLEANUP: delete all 5 recipes ============
    # Re-fetch to get all ids (in case some weren't captured earlier)
    r = requests.get(f"{BASE}/recipes", headers=HEADERS, timeout=15)
    all_ids = [rec.get("recipe_id") for rec in (r.json().get("recipes", []) if r.status_code == 200 else []) if rec.get("recipe_id")]
    delete_ok = True
    for rid in all_ids:
        dr = requests.delete(f"{BASE}/recipes/{rid}", headers=HEADERS, timeout=15)
        if dr.status_code != 200:
            delete_ok = False
            print(f"  DELETE /recipes/{rid} failed: {dr.status_code}")
    # Final GET should be empty
    r = requests.get(f"{BASE}/recipes", headers=HEADERS, timeout=15)
    data = r.json() if r.status_code == 200 else {}
    log(
        "T12 CLEANUP all recipes deleted, count=0, recipes=[]",
        delete_ok and r.status_code == 200 and data.get("count") == 0 and data.get("recipes") == [],
        f"status={r.status_code}, count={data.get('count')}",
    )

    # ============ Regression ============
    r = requests.get(f"{BASE}/auth/me", headers=HEADERS, timeout=15)
    try:
        me = r.json()
    except Exception:
        me = {}
    log(
        "R1 GET /auth/me is_pro=false",
        r.status_code == 200 and me.get("is_pro") is False,
        f"status={r.status_code}, is_pro={me.get('is_pro')}",
    )

    r = requests.get(f"{BASE}/streak", headers=HEADERS, timeout=15)
    log("R2 GET /streak → 200", r.status_code == 200, f"status={r.status_code}")

    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=15)
    try:
        wg = r.json()
    except Exception:
        wg = {}
    log(
        "R3 GET /weekly-goals: goals=[] completed_goals=[]",
        r.status_code == 200 and wg.get("goals") == [] and wg.get("completed_goals") == [],
        f"status={r.status_code}, goals={wg.get('goals')}, completed_goals={wg.get('completed_goals')}",
    )

    # ============ Summary ============
    print("\n" + "=" * 70)
    passed = sum(1 for _, p, _ in results if p)
    total = len(results)
    print(f"RESULT: {passed}/{total} tests passed")
    for name, p, detail in results:
        if not p:
            print(f"  ❌ FAIL: {name} ({detail})")
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
