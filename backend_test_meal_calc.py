"""Test suite for POST /api/ai/calculate-meal-nutrients (new Pro-only endpoint).

Scenarios:
1. FREE user -> 403 PRO_ONLY
2. Activate Pro via /subscription/validate
3. Successful calculation (PT meal)
4. Empty ingredients -> 400
5. Old /api/ai/generate-recipe removed -> 404
6. Cleanup: cancel Pro
"""
import requests
import sys

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

results = []

def log(name, ok, detail=""):
    icon = "✅" if ok else "❌"
    print(f"{icon} {name} — {detail}")
    results.append((name, ok, detail))


def main():
    # Pre-step: ensure free
    r = requests.post(f"{BASE}/subscription/cancel", headers=H, timeout=30)
    print(f"[pre] cancel -> {r.status_code} {r.json()}")

    # Confirm free
    me = requests.get(f"{BASE}/auth/me", headers=H, timeout=30).json()
    assert not me.get("is_pro"), f"Expected free user, got {me}"

    # === S1: FREE -> 403 PRO_ONLY ===
    r = requests.post(
        f"{BASE}/ai/calculate-meal-nutrients",
        headers=H,
        json={"ingredients": ["200g frango"]},
        timeout=30,
    )
    ok = r.status_code == 403 and (r.json().get("detail") == "PRO_ONLY")
    log("S1 FREE user -> 403 PRO_ONLY", ok, f"status={r.status_code} body={r.text[:200]}")

    # === S2: Activate Pro ===
    r = requests.post(
        f"{BASE}/subscription/validate",
        headers=H,
        json={"purchase_token": "test", "product_id": "fitkeep_pro_monthly"},
        timeout=30,
    )
    body = r.json()
    ok = r.status_code == 200 and body.get("is_pro") is True
    log("S2 Activate Pro via /subscription/validate", ok,
        f"status={r.status_code} is_pro={body.get('is_pro')}")

    # === S3: Successful calc (PT meal) ===
    r = requests.post(
        f"{BASE}/ai/calculate-meal-nutrients",
        headers=H,
        json={"ingredients": ["200g de frango grelhado", "100g de arroz branco cozido"]},
        timeout=90,
    )
    ok = r.status_code == 200
    if ok:
        body = r.json()
        name_ok = isinstance(body.get("name"), str) and len(body["name"]) > 0
        items = body.get("items") or []
        items_ok = isinstance(items, list) and len(items) >= 2
        # Each item has required number fields
        item_fields_ok = True
        for it in items:
            if not isinstance(it.get("name"), str):
                item_fields_ok = False
                break
            for k in ("calories", "protein", "carbs", "fat"):
                v = it.get(k)
                if not isinstance(v, (int, float)):
                    item_fields_ok = False
                    break
        totals = body.get("totals") or {}
        tot_cal = totals.get("calories", 0)
        tot_prot = totals.get("protein", 0)
        cal_ok = isinstance(tot_cal, (int, float)) and 300 <= tot_cal <= 700
        prot_ok = isinstance(tot_prot, (int, float)) and tot_prot > 30
        all_ok = name_ok and items_ok and item_fields_ok and cal_ok and prot_ok
        log(
            "S3 Successful calc (PT meal)",
            all_ok,
            f"name={body.get('name')!r} items_len={len(items)} "
            f"totals=cal:{tot_cal} prot:{tot_prot} carbs:{totals.get('carbs')} fat:{totals.get('fat')} "
            f"notes={body.get('notes')!r}",
        )
        if not all_ok:
            print(f"    Full body: {body}")
    else:
        log("S3 Successful calc (PT meal)", False,
            f"status={r.status_code} body={r.text[:300]}")

    # === S4a: Empty ingredients list ===
    r = requests.post(
        f"{BASE}/ai/calculate-meal-nutrients",
        headers=H,
        json={"ingredients": []},
        timeout=30,
    )
    ok = r.status_code == 400
    detail = (r.json().get("detail") if r.headers.get("content-type","").startswith("application/json") else r.text)
    log("S4a Empty ingredients=[] -> 400", ok,
        f"status={r.status_code} detail={detail!r}")

    # === S4b: Single empty string ===
    r = requests.post(
        f"{BASE}/ai/calculate-meal-nutrients",
        headers=H,
        json={"ingredients": [""]},
        timeout=30,
    )
    # ingredients=[""] -> meal_text = "" which is stripped -> 400
    ok = r.status_code == 400
    detail = (r.json().get("detail") if r.headers.get("content-type","").startswith("application/json") else r.text)
    log("S4b Ingredients=[''] -> 400", ok,
        f"status={r.status_code} detail={detail!r}")

    # === S5: Old endpoint removed -> 404 ===
    r = requests.post(
        f"{BASE}/ai/generate-recipe",
        headers=H,
        json={"ingredients": ["frango", "arroz"]},
        timeout=30,
    )
    ok = r.status_code == 404
    log("S5 Old /api/ai/generate-recipe -> 404", ok,
        f"status={r.status_code} body={r.text[:200]}")

    # === S6: Cleanup ===
    r = requests.post(f"{BASE}/subscription/cancel", headers=H, timeout=30)
    ok = r.status_code == 200 and r.json().get("is_pro") is False
    log("S6 Cleanup /subscription/cancel", ok, f"status={r.status_code}")

    # Summary
    print("\n=== SUMMARY ===")
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"{passed}/{total} assertions passed")
    failed = [(n, d) for n, ok, d in results if not ok]
    if failed:
        print("\nFAILED:")
        for n, d in failed:
            print(f" - {n}: {d}")
        sys.exit(1)


if __name__ == "__main__":
    main()
