"""
Backend test suite for Meal Planner endpoints.

Tests:
1. GET /api/meal-planner — empty default plan with 7 days x 6 meal types
2. PUT /api/meal-planner — sanitization + persistence
3. GET /api/meal-planner — round-trip persistence
4. POST /api/meal-planner/log — creates a meal with from_planner_slot + total_*
5. GET /api/nutrition/daily — totals reflect logged planner meal
6. GET /api/meal-planner/logged-today — returns slot_id -> meal_id map
7. DELETE /api/meals/{meal_id} — clears slot mapping + reverts daily totals
8. POST log with date in past + meal_type=pre_workout
9. PUT sanitization with invalid day "7" / invalid meal type "brunch"
10. Backward-compat: backfill missing meal types
"""
import os
import sys
import json
import requests
from datetime import datetime, timezone, timedelta
from pathlib import Path
from dotenv import load_dotenv
from pymongo import MongoClient

ROOT = Path(__file__).parent
load_dotenv(ROOT / "frontend" / ".env")
FRONTEND_BACKEND_URL = (
    os.environ.get("REACT_APP_BACKEND_URL")
    or os.environ.get("EXPO_PUBLIC_BACKEND_URL")
    or ""
).rstrip("/")
load_dotenv(ROOT / "backend" / ".env")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

API = f"{FRONTEND_BACKEND_URL}/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

mongo = MongoClient(MONGO_URL)
db = mongo[DB_NAME]

VALID_MEAL_TYPES = {"breakfast", "snack", "lunch", "dinner", "pre_workout", "post_workout"}


def banner(msg):
    print("\n" + "=" * 70)
    print(msg)
    print("=" * 70)


PASS = []
FAIL = []


def check(name, cond, detail=""):
    if cond:
        print(f"  PASS: {name}")
        PASS.append(name)
    else:
        print(f"  FAIL: {name} -- {detail}")
        FAIL.append(f"{name}: {detail}")


def reset_user_state():
    """Clear meal_planner doc and any seeded meals/recipes for our test user."""
    db.meal_planner.delete_many({"user_id": USER_ID})
    # Don't delete all meals (preserve other test data) — only those tagged or from planner.
    db.meals.delete_many({"user_id": USER_ID, "from_planner_slot": {"$exists": True}})


def main():
    print(f"API = {API}")
    print(f"USER = {USER_ID}")

    banner("STEP 0: Reset state")
    reset_user_state()
    # confirm /auth/me works
    r = requests.get(f"{API}/auth/me", headers=HEADERS, timeout=15)
    check("auth/me 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    is_pro_initial = r.json().get("is_pro", False)
    print(f"  is_pro={is_pro_initial}")

    banner("STEP 1: GET /api/meal-planner (fresh user → DEFAULT_PLANNER_PLAN)")
    r = requests.get(f"{API}/meal-planner", headers=HEADERS, timeout=15)
    check("GET meal-planner 200 fresh", r.status_code == 200, f"status={r.status_code} body={r.text[:300]}")
    if r.status_code == 200:
        body = r.json()
        check("response has 'plan' key", "plan" in body)
        plan = body.get("plan", {})
        # all 7 days
        for d in range(7):
            check(f"plan has day '{d}'", str(d) in plan, f"missing day {d}")
            day = plan.get(str(d), {})
            for mt in VALID_MEAL_TYPES:
                check(f"day {d} has meal_type '{mt}' as list", isinstance(day.get(mt), list), f"got {type(day.get(mt))}")
                check(f"day {d} '{mt}' is empty array", day.get(mt) == [], f"got {day.get(mt)}")
        check("user_id present", body.get("user_id") == USER_ID)

    banner("STEP 2: PUT /api/meal-planner (partial plan)")
    put_body = {
        "plan": {
            "0": {
                "breakfast": [{
                    "slot_id": "s_test_1",
                    "name": "Aveia com banana",
                    "calories": 350, "protein": 12, "carbs": 55, "fat": 8,
                    "serving": "1 tigela",
                }],
                "lunch": [{
                    "slot_id": "s_test_2",
                    "name": "Frango com arroz",
                    "calories": 600, "protein": 45, "carbs": 60, "fat": 15,
                }],
            },
            "3": {
                "pre_workout": [{
                    "slot_id": "s_test_3",
                    "name": "Banana + café",
                    "calories": 150, "protein": 2, "carbs": 35, "fat": 0.5,
                }],
            },
        }
    }
    r = requests.put(f"{API}/meal-planner", headers=HEADERS, json=put_body, timeout=15)
    check("PUT meal-planner 200", r.status_code == 200, f"status={r.status_code} body={r.text[:300]}")
    if r.status_code == 200:
        body = r.json()
        check("PUT returns ok=true", body.get("ok") is True)
        plan = body.get("plan", {})
        # all 7 days backfilled
        for d in range(7):
            check(f"PUT response: day '{d}' present", str(d) in plan)
            day = plan.get(str(d), {})
            for mt in VALID_MEAL_TYPES:
                check(f"PUT day {d}.{mt} is list", isinstance(day.get(mt), list))
        # slot_id s_test_1 in day 0 breakfast
        d0 = plan.get("0", {})
        bf = d0.get("breakfast", [])
        check("day 0 breakfast has 1 item", len(bf) == 1)
        if bf:
            check("day 0 breakfast slot_id=s_test_1", bf[0].get("slot_id") == "s_test_1")
            check("day 0 breakfast name=Aveia", bf[0].get("name") == "Aveia com banana")
        # day 3 pre_workout
        d3 = plan.get("3", {})
        pw = d3.get("pre_workout", [])
        check("day 3 pre_workout has 1 item", len(pw) == 1)
        if pw:
            check("day 3 pre_workout slot_id=s_test_3", pw[0].get("slot_id") == "s_test_3")
        # day 1 (untouched) should still be backfilled to all empties
        d1 = plan.get("1", {})
        check("day 1 has all 6 meal types as empty lists", all(d1.get(mt) == [] for mt in VALID_MEAL_TYPES))

    banner("STEP 3: GET /api/meal-planner (verify persistence)")
    r = requests.get(f"{API}/meal-planner", headers=HEADERS, timeout=15)
    check("GET meal-planner 200 after PUT", r.status_code == 200)
    if r.status_code == 200:
        body = r.json()
        plan = body.get("plan", {})
        bf = plan.get("0", {}).get("breakfast", [])
        check("persisted: day 0 breakfast slot_id=s_test_1",
              len(bf) == 1 and bf[0].get("slot_id") == "s_test_1",
              f"got {bf}")
        ln = plan.get("0", {}).get("lunch", [])
        check("persisted: day 0 lunch slot_id=s_test_2",
              len(ln) == 1 and ln[0].get("slot_id") == "s_test_2",
              f"got {ln}")
        pw = plan.get("3", {}).get("pre_workout", [])
        check("persisted: day 3 pre_workout slot_id=s_test_3",
              len(pw) == 1 and pw[0].get("slot_id") == "s_test_3",
              f"got {pw}")
        check("updated_at is set",
              body.get("updated_at") is not None,
              f"got {body.get('updated_at')}")

    banner("STEP 4: Capture baseline daily nutrition + POST /api/meal-planner/log")
    r0 = requests.get(f"{API}/nutrition/daily", headers=HEADERS, timeout=15)
    check("GET nutrition/daily baseline 200", r0.status_code == 200)
    baseline = r0.json() if r0.status_code == 200 else {}
    base_totals = baseline.get("totals", {}) or {}
    base_cals = base_totals.get("calories", 0)
    base_prot = base_totals.get("protein", 0)
    base_carbs = base_totals.get("carbs", 0)
    base_fat = base_totals.get("fat", 0)
    print(f"  Baseline totals: cal={base_cals}, prot={base_prot}, carbs={base_carbs}, fat={base_fat}")

    log_body = {
        "slot_id": "s_test_1",
        "name": "Aveia com banana",
        "meal_type": "breakfast",
        "calories": 350,
        "protein": 12,
        "carbs": 55,
        "fat": 8,
        "serving": "1 tigela",
    }
    r = requests.post(f"{API}/meal-planner/log", headers=HEADERS, json=log_body, timeout=15)
    check("POST meal-planner/log 200", r.status_code == 200, f"status={r.status_code} body={r.text[:300]}")
    logged_meal_id = None
    if r.status_code == 200:
        meal = r.json()
        logged_meal_id = meal.get("meal_id")
        check("meal_id starts with 'ml_'",
              isinstance(logged_meal_id, str) and logged_meal_id.startswith("ml_"),
              f"got {logged_meal_id}")
        check("meal.from_planner_slot=s_test_1",
              meal.get("from_planner_slot") == "s_test_1",
              f"got {meal.get('from_planner_slot')}")
        check("meal.total_calories=350", meal.get("total_calories") == 350,
              f"got {meal.get('total_calories')}")
        check("meal.total_protein=12", meal.get("total_protein") == 12)
        check("meal.total_carbs=55", meal.get("total_carbs") == 55)
        check("meal.total_fat=8", meal.get("total_fat") == 8)
        check("meal.meal_type=breakfast", meal.get("meal_type") == "breakfast")
        check("meal.type=breakfast (compat)", meal.get("type") == "breakfast")
        items = meal.get("items", [])
        check("items has 1 entry", len(items) == 1)
        if items:
            check("items[0].from_planner_slot=s_test_1",
                  items[0].get("from_planner_slot") == "s_test_1",
                  f"got {items[0].get('from_planner_slot')}")
            check("items[0].name=Aveia com banana",
                  items[0].get("name") == "Aveia com banana")
            check("items[0].calories=350", items[0].get("calories") == 350)

    banner("STEP 5: GET /api/nutrition/daily (totals should INCREASE by 350)")
    r = requests.get(f"{API}/nutrition/daily", headers=HEADERS, timeout=15)
    check("GET nutrition/daily 200 after log", r.status_code == 200)
    if r.status_code == 200:
        new_totals = r.json().get("totals", {}) or {}
        new_cals = new_totals.get("calories", 0)
        new_prot = new_totals.get("protein", 0)
        new_carbs = new_totals.get("carbs", 0)
        new_fat = new_totals.get("fat", 0)
        print(f"  New totals: cal={new_cals}, prot={new_prot}, carbs={new_carbs}, fat={new_fat}")
        check("Δcalories == 350", abs((new_cals - base_cals) - 350) < 0.5,
              f"got Δ={new_cals - base_cals}")
        check("Δprotein == 12", abs((new_prot - base_prot) - 12) < 0.5,
              f"got Δ={new_prot - base_prot}")
        check("Δcarbs == 55", abs((new_carbs - base_carbs) - 55) < 0.5,
              f"got Δ={new_carbs - base_carbs}")
        check("Δfat == 8", abs((new_fat - base_fat) - 8) < 0.5,
              f"got Δ={new_fat - base_fat}")

    banner("STEP 6: GET /api/meal-planner/logged-today")
    r = requests.get(f"{API}/meal-planner/logged-today", headers=HEADERS, timeout=15)
    check("GET logged-today 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
    if r.status_code == 200:
        m = r.json()
        check("logged-today has key s_test_1", "s_test_1" in m, f"got {m}")
        if logged_meal_id:
            check("logged-today[s_test_1] == meal_id",
                  m.get("s_test_1") == logged_meal_id,
                  f"expected {logged_meal_id} got {m.get('s_test_1')}")

    banner("STEP 7: DELETE meal -> totals revert + logged-today empty")
    if logged_meal_id:
        r = requests.delete(f"{API}/meals/{logged_meal_id}", headers=HEADERS, timeout=15)
        check("DELETE /meals/{id} 200", r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")
        # logged-today empty for slot_id
        r = requests.get(f"{API}/meal-planner/logged-today", headers=HEADERS, timeout=15)
        check("logged-today after delete is 200", r.status_code == 200)
        if r.status_code == 200:
            m = r.json()
            check("s_test_1 NOT in logged-today after delete",
                  "s_test_1" not in m,
                  f"got {m}")
        # totals reverted
        r = requests.get(f"{API}/nutrition/daily", headers=HEADERS, timeout=15)
        check("nutrition/daily 200 after delete", r.status_code == 200)
        if r.status_code == 200:
            t = r.json().get("totals", {}) or {}
            check("totals reverted to baseline calories",
                  abs(t.get("calories", 0) - base_cals) < 0.5,
                  f"expected {base_cals} got {t.get('calories', 0)}")
            check("totals reverted to baseline protein",
                  abs(t.get("protein", 0) - base_prot) < 0.5,
                  f"got {t.get('protein', 0)}")

    banner("STEP 8: POST log with date in past + meal_type=pre_workout")
    yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    log_body2 = {
        "slot_id": "s_test_3",
        "name": "Banana + café",
        "meal_type": "pre_workout",
        "calories": 150,
        "protein": 2,
        "carbs": 35,
        "fat": 0.5,
        "date": yesterday,
    }
    r = requests.post(f"{API}/meal-planner/log", headers=HEADERS, json=log_body2, timeout=15)
    check("POST log past-date 200", r.status_code == 200, f"status={r.status_code} body={r.text[:300]}")
    past_meal_id = None
    if r.status_code == 200:
        meal = r.json()
        past_meal_id = meal.get("meal_id")
        check("past meal date == yesterday",
              meal.get("date") == yesterday,
              f"expected {yesterday} got {meal.get('date')}")
        check("past meal meal_type == pre_workout",
              meal.get("meal_type") == "pre_workout",
              f"got {meal.get('meal_type')}")
        check("past meal type == pre_workout (compat)",
              meal.get("type") == "pre_workout")
        check("past meal from_planner_slot == s_test_3",
              meal.get("from_planner_slot") == "s_test_3")
    # Cleanup past meal
    if past_meal_id:
        requests.delete(f"{API}/meals/{past_meal_id}", headers=HEADERS, timeout=15)

    banner("STEP 9: PUT sanitization (invalid day '7' + invalid meal type 'brunch')")
    bad_body = {
        "plan": {
            "0": {
                "breakfast": [{"slot_id": "s_a", "name": "Item A"}],
                "brunch": [{"slot_id": "s_bad", "name": "Should be ignored"}],
            },
            "7": {
                "lunch": [{"slot_id": "s_invalid_day", "name": "Should be ignored"}]
            },
            "abc": {
                "dinner": [{"slot_id": "s_invalid_key", "name": "Should be ignored"}]
            },
        }
    }
    r = requests.put(f"{API}/meal-planner", headers=HEADERS, json=bad_body, timeout=15)
    check("PUT sanitization 200", r.status_code == 200, f"status={r.status_code} body={r.text[:300]}")
    if r.status_code == 200:
        plan = r.json().get("plan", {})
        # day 7 must not exist
        check("invalid day '7' NOT in response", "7" not in plan, f"got keys {list(plan.keys())}")
        check("invalid day 'abc' NOT in response", "abc" not in plan)
        # All 7 valid days present
        for d in range(7):
            check(f"valid day '{d}' present", str(d) in plan)
            day = plan.get(str(d), {})
            check(f"day {d} has no 'brunch' key", "brunch" not in day,
                  f"got {list(day.keys())}")
            # Day 0 still has breakfast
        d0 = plan.get("0", {})
        bf = d0.get("breakfast", [])
        check("day 0 breakfast preserved", len(bf) == 1 and bf[0].get("slot_id") == "s_a",
              f"got {bf}")
        # Other meal types default to []
        for mt in VALID_MEAL_TYPES:
            if mt != "breakfast":
                check(f"day 0 {mt} is empty list", d0.get(mt) == [],
                      f"got {d0.get(mt)}")

    banner("STEP 10: Backward-compat: GET backfills missing meal types")
    # Inject doc with missing meal types directly into mongo
    db.meal_planner.update_one(
        {"user_id": USER_ID},
        {"$set": {
            "user_id": USER_ID,
            "plan": {
                "0": {"breakfast": [{"slot_id": "legacy_1", "name": "Legacy"}]},
                # day 0 missing snack/lunch/dinner/pre_workout/post_workout
                # days 1-6 entirely missing
            },
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )
    r = requests.get(f"{API}/meal-planner", headers=HEADERS, timeout=15)
    check("GET (legacy) 200", r.status_code == 200)
    if r.status_code == 200:
        plan = r.json().get("plan", {})
        for d in range(7):
            check(f"legacy: day {d} present", str(d) in plan)
            day = plan.get(str(d), {})
            for mt in VALID_MEAL_TYPES:
                check(f"legacy: day {d}.{mt} is list",
                      isinstance(day.get(mt), list),
                      f"got {day.get(mt)}")
        # Confirm legacy slot preserved
        bf = plan.get("0", {}).get("breakfast", [])
        check("legacy: day 0 breakfast preserved",
              len(bf) == 1 and bf[0].get("slot_id") == "legacy_1",
              f"got {bf}")

    banner("CLEANUP")
    db.meal_planner.delete_many({"user_id": USER_ID})
    db.meals.delete_many({"user_id": USER_ID, "from_planner_slot": {"$exists": True}})
    print("  meal_planner & planner-meals purged for test user.")

    banner("RESULTS")
    print(f"PASSED: {len(PASS)}")
    print(f"FAILED: {len(FAIL)}")
    if FAIL:
        print("\nFailures:")
        for f in FAIL:
            print(f"  - {f}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
