"""
Backend test: Recipe log to meals — totals not summing to daily intake (BUG FIX VERIFICATION)

Tests:
  1. Create a saved recipe
  2. Get baseline daily nutrition
  3. POST /api/recipes/{recipe_id}/log -> verify response shape (totals + meal_id ml_*)
  4. GET /api/nutrition/daily -> totals increased by recipe x quantity
  5. GET /api/dashboard -> today_calories / today_protein increased
  6. Legacy fallback: insert meal directly w/o total_* fields, verify /nutrition/daily picks it up
  7. DELETE /api/meals/{meal_id} works and removes totals
  8. Regression: POST /meals, GET /meals, GET /meals/frequent, GET /recipes
"""
import os
import sys
import uuid
import asyncio
import json
import requests
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "fitpulse_db"

today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")

results = []
def log(label, ok, extra=""):
    sym = "✅" if ok else "❌"
    msg = f"{sym} {label}{(' — ' + extra) if extra else ''}"
    print(msg)
    results.append((ok, label, extra))


async def cleanup():
    """Cleanup any test artifacts before/after."""
    cli = AsyncIOMotorClient(MONGO_URL)
    db = cli[DB_NAME]
    await db.user_recipes.delete_many({"user_id": USER_ID, "name": {"$regex": "^Test Recipe"}})
    await db.meals.delete_many({"user_id": USER_ID, "date": today_iso, "_test_tag": "recipe_log_bug"})
    cli.close()


async def insert_legacy_meal():
    cli = AsyncIOMotorClient(MONGO_URL)
    db = cli[DB_NAME]
    meal_id = f"ml_{uuid.uuid4().hex[:10]}"
    doc = {
        "meal_id": meal_id,
        "user_id": USER_ID,
        "date": today_iso,
        "items": [{"name": "Legacy", "calories": 200, "protein": 10, "carbs": 25, "fat": 5}],
        "type": "snack",
        "_test_tag": "recipe_log_bug",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.meals.insert_one(doc)
    cli.close()
    return meal_id


def get_daily():
    r = requests.get(f"{BASE_URL}/nutrition/daily?date={today_iso}", headers=HEADERS, timeout=20)
    r.raise_for_status()
    return r.json()


def get_dashboard():
    r = requests.get(f"{BASE_URL}/dashboard", headers=HEADERS, timeout=20)
    r.raise_for_status()
    return r.json()


def main():
    asyncio.get_event_loop().run_until_complete(cleanup())

    # 1. Create recipe
    payload = {
        "name": f"Test Recipe {uuid.uuid4().hex[:4]}",
        "calories": 500,
        "protein": 30,
        "carbs": 60,
        "fat": 15,
        "serving": "1 porção",
    }
    r = requests.post(f"{BASE_URL}/recipes", headers=HEADERS, json=payload, timeout=15)
    if r.status_code != 200:
        # If FREE limit reached, clear recipes first
        if r.status_code == 403 and "RECIPE_LIMIT_REACHED" in r.text:
            cli = AsyncIOMotorClient(MONGO_URL)
            asyncio.get_event_loop().run_until_complete(cli[DB_NAME].user_recipes.delete_many({"user_id": USER_ID}))
            cli.close()
            r = requests.post(f"{BASE_URL}/recipes", headers=HEADERS, json=payload, timeout=15)
    log(f"POST /api/recipes -> {r.status_code}", r.status_code == 200, r.text[:200] if r.status_code != 200 else "")
    if r.status_code != 200:
        return
    recipe = r.json()
    recipe_id = recipe["recipe_id"]
    log("recipe_id has r_ prefix", recipe_id.startswith("r_"), recipe_id)

    # 2. Baseline
    base = get_daily()
    base_totals = base["totals"]
    print(f"   Baseline totals: {base_totals}")

    base_dash = get_dashboard()
    base_today_cal = base_dash.get("today_calories", 0)
    base_today_prot = base_dash.get("today_protein", 0)
    print(f"   Baseline dashboard today_calories={base_today_cal}, today_protein={base_today_prot}")

    # 3. Log recipe x2
    log_payload = {"quantity": 2, "meal_type": "lunch", "date": today_iso}
    r = requests.post(f"{BASE_URL}/recipes/{recipe_id}/log", headers=HEADERS, json=log_payload, timeout=15)
    log(f"POST /api/recipes/{{id}}/log -> {r.status_code}", r.status_code == 200, r.text[:200] if r.status_code != 200 else "")
    if r.status_code != 200:
        return
    meal_resp = r.json()

    # 4. Verify response shape
    log(f"meal_id ml_ prefix (got {meal_resp.get('meal_id')})", meal_resp.get("meal_id", "").startswith("ml_"))
    log(f"total_calories=1000 (got {meal_resp.get('total_calories')})", meal_resp.get("total_calories") == 1000)
    log(f"total_protein=60 (got {meal_resp.get('total_protein')})", meal_resp.get("total_protein") == 60)
    log(f"total_carbs=120 (got {meal_resp.get('total_carbs')})", meal_resp.get("total_carbs") == 120)
    log(f"total_fat=30 (got {meal_resp.get('total_fat')})", meal_resp.get("total_fat") == 30)
    log(f"meal_type='lunch' (got {meal_resp.get('meal_type')})", meal_resp.get("meal_type") == "lunch")
    log(f"type='lunch' backwards-compat (got {meal_resp.get('type')})", meal_resp.get("type") == "lunch")
    items = meal_resp.get("items") or []
    log("items[0].name == recipe name", items and items[0].get("name") == payload["name"], str(items[0]) if items else "")
    log(f"items[0].calories=1000 (got {items[0].get('calories') if items else None})", items and items[0].get("calories") == 1000)

    meal_id = meal_resp["meal_id"]

    # 5. Daily nutrition increased
    after = get_daily()
    a = after["totals"]
    delta_cal = round(a["calories"] - base_totals["calories"], 1)
    delta_prot = round(a["protein"] - base_totals["protein"], 1)
    delta_carb = round(a["carbs"] - base_totals["carbs"], 1)
    delta_fat = round(a["fat"] - base_totals["fat"], 1)
    log(f"daily totals.calories +1000 (got Δ={delta_cal})", delta_cal == 1000)
    log(f"daily totals.protein +60 (got Δ={delta_prot})", delta_prot == 60)
    log(f"daily totals.carbs +120 (got Δ={delta_carb})", delta_carb == 120)
    log(f"daily totals.fat +30 (got Δ={delta_fat})", delta_fat == 30)

    # 6. Dashboard increased
    dash = get_dashboard()
    delta_dash_cal = round(dash.get("today_calories", 0) - base_today_cal, 1)
    delta_dash_prot = round(dash.get("today_protein", 0) - base_today_prot, 1)
    log(f"dashboard today_calories +1000 (got Δ={delta_dash_cal})", delta_dash_cal == 1000)
    log(f"dashboard today_protein +60 (got Δ={delta_dash_prot})", delta_dash_prot == 60)

    # 7. Legacy fallback
    legacy_id = asyncio.get_event_loop().run_until_complete(insert_legacy_meal())
    after_legacy = get_daily()
    al = after_legacy["totals"]
    d_cal = round(al["calories"] - a["calories"], 1)
    d_prot = round(al["protein"] - a["protein"], 1)
    d_carb = round(al["carbs"] - a["carbs"], 1)
    d_fat = round(al["fat"] - a["fat"], 1)
    log(f"LEGACY meal w/o total_* — daily +calories=200 (got Δ={d_cal})", d_cal == 200)
    log(f"LEGACY +protein=10 (got Δ={d_prot})", d_prot == 10)
    log(f"LEGACY +carbs=25 (got Δ={d_carb})", d_carb == 25)
    log(f"LEGACY +fat=5 (got Δ={d_fat})", d_fat == 5)

    # 8. DELETE recipe-logged meal
    r = requests.delete(f"{BASE_URL}/meals/{meal_id}", headers=HEADERS, timeout=15)
    log(f"DELETE /api/meals/{{id}} -> {r.status_code}", r.status_code == 200, r.text[:120])
    after_del = get_daily()
    ad = after_del["totals"]
    # After deletion, calories should drop by 1000 from a (but legacy still in)
    delta_after_del = round(ad["calories"] - al["calories"], 1)
    log(f"after delete calories -1000 (got Δ={delta_after_del})", delta_after_del == -1000)

    # cleanup legacy meal too
    r = requests.delete(f"{BASE_URL}/meals/{legacy_id}", headers=HEADERS, timeout=15)
    log(f"DELETE legacy /api/meals/{{id}} -> {r.status_code}", r.status_code == 200, r.text[:120])

    # 9. REGRESSION: POST /meals
    reg_payload = {
        "meal_type": "snack",
        "date": today_iso,
        "items": [{"name": "Whey", "calories": 120, "protein": 24, "carbs": 3, "fat": 1}],
    }
    r = requests.post(f"{BASE_URL}/meals", headers=HEADERS, json=reg_payload, timeout=15)
    log(f"POST /api/meals (regression) -> {r.status_code}", r.status_code == 200)
    reg_meal_id = r.json().get("meal_id") if r.status_code == 200 else None

    # GET /meals
    r = requests.get(f"{BASE_URL}/meals?date={today_iso}", headers=HEADERS, timeout=15)
    log(f"GET /api/meals -> {r.status_code}", r.status_code == 200 and isinstance(r.json(), list))

    # GET /meals/frequent
    r = requests.get(f"{BASE_URL}/meals/frequent?limit=5", headers=HEADERS, timeout=15)
    log(f"GET /api/meals/frequent -> {r.status_code}", r.status_code == 200 and isinstance(r.json(), list))

    # GET /recipes
    r = requests.get(f"{BASE_URL}/recipes", headers=HEADERS, timeout=15)
    log(f"GET /api/recipes -> {r.status_code}", r.status_code == 200 and "recipes" in r.json())

    # cleanup regression meal
    if reg_meal_id:
        requests.delete(f"{BASE_URL}/meals/{reg_meal_id}", headers=HEADERS, timeout=15)

    # cleanup test recipe
    requests.delete(f"{BASE_URL}/recipes/{recipe_id}", headers=HEADERS, timeout=15)

    # final cleanup
    asyncio.get_event_loop().run_until_complete(cleanup())

    # Summary
    total = len(results)
    passed = sum(1 for ok, _, _ in results if ok)
    print(f"\n===== {passed}/{total} assertions passed =====")
    if passed != total:
        print("FAILED:")
        for ok, label, extra in results:
            if not ok:
                print(f"  ❌ {label}: {extra}")
        sys.exit(1)


if __name__ == "__main__":
    main()
