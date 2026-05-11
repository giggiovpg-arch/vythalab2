"""
Backend test suite for FitKeep v8 new endpoints.
Covers: onboarding, ai/recipe (Pro), meal-plans + shopping-list, meals/frequent + meals/yesterday.
"""
import asyncio
import os
import sys
import json
from datetime import datetime, timezone, timedelta
import httpx
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}
USER_ID = "test-user-fitpulse"

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

mongo = AsyncIOMotorClient(MONGO_URL)
db = mongo[DB_NAME]


def hr(t):
    print("\n" + "=" * 70)
    print(t)
    print("=" * 70)


results = []


def record(name, passed, detail=""):
    results.append((name, passed, detail))
    status = "PASS" if passed else "FAIL"
    print(f"[{status}] {name}" + (f" - {detail}" if detail else ""))


async def set_pro(is_pro: bool):
    """Temporarily flip test user's is_pro flag."""
    update = {"is_pro": is_pro}
    if is_pro:
        update["pro_expiry_date"] = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    else:
        update["pro_expiry_date"] = None
    await db.users.update_one({"user_id": USER_ID}, {"$set": update})


async def get_original_pro_state():
    u = await db.users.find_one({"user_id": USER_ID}, {"_id": 0, "is_pro": 1, "pro_expiry_date": 1})
    return (u or {}).get("is_pro", False), (u or {}).get("pro_expiry_date")


# =====================================================================
# TEST 1: PATCH /api/auth/onboarding
# =====================================================================
async def test_onboarding(client: httpx.AsyncClient):
    hr("TEST 1 — PATCH /api/auth/onboarding")
    body = {
        "primary_goal": "hypertrophy",
        "training_frequency": 4,
        "experience_level": "intermediate",
        "weight_kg": 75,
        "height_cm": 175,
        "age": 28,
        "sex": "male",
    }
    r = await client.patch(f"{BASE_URL}/auth/onboarding", json=body, headers=HEADERS)
    print(f"Status: {r.status_code}")
    try:
        j = r.json()
        print(f"Body: {json.dumps(j)[:400]}")
    except Exception:
        print(f"Non-JSON: {r.text[:200]}")
        j = {}
    record("T1 HTTP 200", r.status_code == 200, f"got {r.status_code}")
    record("T1 response ok=true", j.get("ok") is True)
    record("T1 saved.primary_goal=hypertrophy", j.get("saved", {}).get("primary_goal") == "hypertrophy")

    # Verify in DB
    u = await db.users.find_one({"user_id": USER_ID}, {"_id": 0})
    record("T1 DB has_onboarded=true", u.get("has_onboarded") is True)
    record("T1 DB primary_goal=hypertrophy", u.get("primary_goal") == "hypertrophy")
    record("T1 DB training_frequency=4", u.get("training_frequency") == 4)
    record("T1 DB experience_level=intermediate", u.get("experience_level") == "intermediate")
    record("T1 DB weight_kg=75", u.get("weight_kg") == 75)
    record("T1 DB height_cm=175", u.get("height_cm") == 175)
    record("T1 DB age=28", u.get("age") == 28)
    record("T1 DB sex=male", u.get("sex") == "male")


# =====================================================================
# TEST 2: POST /api/ai/recipe (Pro)
# =====================================================================
async def test_recipe(client: httpx.AsyncClient):
    hr("TEST 2 — POST /api/ai/recipe")

    # First as FREE
    await set_pro(False)
    body = {
        "ingredients": ["frango", "arroz", "brócolis"],
        "target_calories": 600,
        "target_protein": 40,
        "dietary_preferences": None,
    }
    r = await client.post(f"{BASE_URL}/ai/recipe", json=body, headers=HEADERS)
    print(f"[FREE] Status: {r.status_code}, body: {r.text[:200]}")
    record("T2 Free returns 403", r.status_code == 403)
    try:
        detail = r.json().get("detail")
    except Exception:
        detail = None
    record("T2 Free detail=PRO_ONLY", detail == "PRO_ONLY")

    # Now flip Pro
    await set_pro(True)
    r = await client.post(f"{BASE_URL}/ai/recipe", json=body, headers=HEADERS, timeout=60.0)
    print(f"[PRO] Status: {r.status_code}")
    record("T2 Pro returns 200", r.status_code == 200, f"got {r.status_code}: {r.text[:300]}")
    if r.status_code != 200:
        return
    j = r.json()
    print(f"[PRO] Recipe: {json.dumps(j)[:700]}")

    # Shape validation
    record("T2 has name", isinstance(j.get("name"), str) and len(j.get("name")) > 0)
    record("T2 has prep_time_min", isinstance(j.get("prep_time_min"), (int, float)))
    record("T2 has servings", isinstance(j.get("servings"), (int, float)))
    ings = j.get("ingredients")
    record("T2 ingredients is list", isinstance(ings, list) and len(ings) > 0)
    if isinstance(ings, list) and ings:
        first = ings[0]
        record("T2 ingredient has item+amount", isinstance(first, dict) and "item" in first and "amount" in first,
               f"first={first}")
    instr = j.get("instructions")
    record("T2 instructions is list[str]", isinstance(instr, list) and len(instr) > 0 and all(isinstance(i, str) for i in instr))
    totals = j.get("totals_per_serving")
    record("T2 totals_per_serving is dict", isinstance(totals, dict))
    if isinstance(totals, dict):
        for k in ["calories", "protein", "carbs", "fat"]:
            record(f"T2 totals.{k} present", k in totals and isinstance(totals[k], (int, float)),
                   f"totals={totals}")


# =====================================================================
# TEST 3: Meal plans
# =====================================================================
async def test_meal_plans(client: httpx.AsyncClient):
    hr("TEST 3 — Meal Plans")

    # GET /meal-plans (should be 200 with empty or some list, auth only)
    r = await client.get(f"{BASE_URL}/meal-plans", headers=HEADERS)
    print(f"[GET] Status: {r.status_code}, body: {r.text[:200]}")
    record("T3 GET 200", r.status_code == 200)
    record("T3 GET returns list", isinstance(r.json(), list))

    # POST as FREE -> 403
    await set_pro(False)
    plan_body = {
        "name": "Plano Test",
        "week_start": "2025-06-09",
        "days": [
            {"date": "2025-06-09", "meals": [
                {"type": "lunch", "items": [{"name": "Frango"}, {"name": "Arroz"}]}
            ]},
            {"date": "2025-06-10", "meals": [
                {"type": "dinner", "items": [{"name": "Frango"}]}
            ]},
        ],
    }
    r = await client.post(f"{BASE_URL}/meal-plans", json=plan_body, headers=HEADERS)
    print(f"[POST-free] Status: {r.status_code}, body: {r.text[:200]}")
    record("T3 POST Free 403", r.status_code == 403)
    try:
        record("T3 POST Free detail=PRO_ONLY", r.json().get("detail") == "PRO_ONLY")
    except Exception:
        record("T3 POST Free detail=PRO_ONLY", False, "no detail")

    # POST as Pro
    await set_pro(True)
    r = await client.post(f"{BASE_URL}/meal-plans", json=plan_body, headers=HEADERS)
    print(f"[POST-pro] Status: {r.status_code}, body: {r.text[:300]}")
    record("T3 POST Pro 200", r.status_code == 200)
    plan_id = None
    if r.status_code == 200:
        plan_id = r.json().get("plan_id")
        record("T3 plan_id present", bool(plan_id) and plan_id.startswith("mp_"))

    if not plan_id:
        return

    # GET shopping-list
    r = await client.get(f"{BASE_URL}/meal-plans/{plan_id}/shopping-list", headers=HEADERS)
    print(f"[shopping] Status: {r.status_code}, body: {r.text[:400]}")
    record("T3 Shopping 200", r.status_code == 200)
    if r.status_code == 200:
        j = r.json()
        items = j.get("items", [])
        record("T3 Shopping has items list", isinstance(items, list) and len(items) > 0)
        # Frango appears in lunch (day 1) and dinner (day 2) -> count=2
        frango_item = next((it for it in items if it.get("name") == "Frango"), None)
        record("T3 Frango present", frango_item is not None)
        if frango_item:
            record("T3 Frango count=2", frango_item.get("count") == 2, f"got count={frango_item.get('count')}")
        arroz_item = next((it for it in items if it.get("name") == "Arroz"), None)
        record("T3 Arroz count=1", arroz_item is not None and arroz_item.get("count") == 1)

    # DELETE
    r = await client.delete(f"{BASE_URL}/meal-plans/{plan_id}", headers=HEADERS)
    print(f"[DELETE] Status: {r.status_code}, body: {r.text[:200]}")
    record("T3 DELETE 200", r.status_code == 200)


# =====================================================================
# TEST 4: frequent + yesterday meals
# =====================================================================
async def test_frequent_and_yesterday(client: httpx.AsyncClient):
    hr("TEST 4 — /meals/frequent & /meals/yesterday")

    # Clean slate for seeded meals (we will remove after test)
    seed_tag = "v8test"
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    yest_str = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    now_iso = datetime.now(timezone.utc).isoformat()
    yest_iso = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()

    # Seed 3 meals:
    #  - 2 today with "Frango grelhado" and "Arroz"
    #  - 1 yesterday with "Frango grelhado" and "Batata"
    seed_docs = [
        {
            "meal_id": f"ml_v8t_1",
            "user_id": USER_ID,
            "meal_type": "lunch",
            "items": [
                {"name": "Frango grelhado", "calories": 330, "protein": 62, "carbs": 0, "fat": 7},
                {"name": "Arroz", "calories": 130, "protein": 3, "carbs": 28, "fat": 0},
            ],
            "date": today_str,
            "total_calories": 460, "total_protein": 65, "total_carbs": 28, "total_fat": 7,
            "created_at": now_iso,
            "_seed_tag": seed_tag,
        },
        {
            "meal_id": f"ml_v8t_2",
            "user_id": USER_ID,
            "meal_type": "dinner",
            "items": [
                {"name": "Frango grelhado", "calories": 330, "protein": 62, "carbs": 0, "fat": 7},
            ],
            "date": today_str,
            "total_calories": 330, "total_protein": 62, "total_carbs": 0, "total_fat": 7,
            "created_at": now_iso,
            "_seed_tag": seed_tag,
        },
        {
            "meal_id": f"ml_v8t_3",
            "user_id": USER_ID,
            "meal_type": "lunch",
            "items": [
                {"name": "Frango grelhado", "calories": 330, "protein": 62, "carbs": 0, "fat": 7},
                {"name": "Batata", "calories": 90, "protein": 2, "carbs": 20, "fat": 0},
            ],
            "date": yest_str,
            "total_calories": 420, "total_protein": 64, "total_carbs": 20, "total_fat": 7,
            "created_at": yest_iso,
            "_seed_tag": seed_tag,
        },
    ]
    # Clean any prior seed
    await db.meals.delete_many({"_seed_tag": seed_tag})
    await db.meals.insert_many(seed_docs)
    print(f"Seeded {len(seed_docs)} meals")

    # GET /meals/frequent
    r = await client.get(f"{BASE_URL}/meals/frequent?limit=5", headers=HEADERS)
    print(f"[frequent] Status: {r.status_code}, body: {r.text[:500]}")
    record("T4 frequent 200", r.status_code == 200)
    if r.status_code == 200:
        arr = r.json()
        record("T4 frequent is list", isinstance(arr, list))
        if isinstance(arr, list) and arr:
            # Find "Frango grelhado" - should have count=3 (appears 3 times across 3 meals)
            frango = next((i for i in arr if i.get("name") == "Frango grelhado"), None)
            record("T4 frequent has Frango grelhado", frango is not None)
            if frango:
                record("T4 Frango count=3", frango.get("count") == 3, f"got count={frango.get('count')}")
                for k in ["calories", "protein", "carbs", "fat"]:
                    record(f"T4 Frango has {k}", k in frango)
            # Sorted desc by count
            counts = [i.get("count", 0) for i in arr]
            record("T4 sorted desc by count", counts == sorted(counts, reverse=True),
                   f"counts={counts}")

    # GET /meals/yesterday
    r = await client.get(f"{BASE_URL}/meals/yesterday", headers=HEADERS)
    print(f"[yesterday] Status: {r.status_code}, body: {r.text[:500]}")
    record("T4 yesterday 200", r.status_code == 200)
    if r.status_code == 200:
        arr = r.json()
        record("T4 yesterday is list", isinstance(arr, list))
        # All returned must have date == yest_str
        if isinstance(arr, list):
            all_yesterday = all(m.get("date") == yest_str for m in arr)
            record("T4 yesterday date filter correct", all_yesterday,
                   f"dates={[m.get('date') for m in arr]}")
            # Our seeded yesterday meal should appear
            seeded_yest = [m for m in arr if m.get("meal_id") == "ml_v8t_3"]
            record("T4 seeded yesterday meal returned", len(seeded_yest) == 1)

    # Cleanup seeds
    await db.meals.delete_many({"_seed_tag": seed_tag})
    print("Cleaned up seeded meals")


# =====================================================================
async def main():
    orig_pro, orig_expiry = await get_original_pro_state()
    print(f"Original is_pro: {orig_pro}, expiry: {orig_expiry}")

    async with httpx.AsyncClient(timeout=60.0) as client:
        try:
            await test_onboarding(client)
            await test_recipe(client)
            await test_meal_plans(client)
            await test_frequent_and_yesterday(client)
        finally:
            # Restore original pro state
            await db.users.update_one(
                {"user_id": USER_ID},
                {"$set": {"is_pro": orig_pro, "pro_expiry_date": orig_expiry}}
            )
            # Cleanup any leftover meal_plans for this user created by test
            await db.meal_plans.delete_many({"user_id": USER_ID, "name": "Plano Test"})
            print(f"\nRestored is_pro={orig_pro}, expiry={orig_expiry}")

    # Summary
    hr("SUMMARY")
    total = len(results)
    passed = sum(1 for _, p, _ in results if p)
    failed = total - passed
    print(f"Total: {total} | Passed: {passed} | Failed: {failed}")
    if failed:
        print("\nFAILURES:")
        for name, p, detail in results:
            if not p:
                print(f"  ❌ {name} {('- ' + detail) if detail else ''}")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
