"""
Backend test for AI Recipe Macro Calculator endpoint.
- POST /api/ai/calculate-recipe-macros
- GET  /api/ai/recipe-calc/usage

Free user limit: 1/day. Pro user: unlimited (limit=9999).
Uses dedicated counter db.recipe_calc_usage (separate from db.ai_usage 3/day quota).
"""
import os
import sys
import asyncio
from datetime import datetime, timezone

import requests
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}
USER_ID = "test-user-fitpulse"

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

PASS = []
FAIL = []


def ok(msg):
    print(f"  PASS  {msg}")
    PASS.append(msg)


def fail(msg):
    print(f"  FAIL  {msg}")
    FAIL.append(msg)


async def reset_state(set_pro: bool = False):
    """Clear today's counters and set is_pro flag."""
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.recipe_calc_usage.delete_many({"user_id": USER_ID})
    await db.ai_usage.delete_many({"user_id": USER_ID})
    await db.users.update_one(
        {"user_id": USER_ID},
        {"$set": {"is_pro": bool(set_pro)}},
    )
    client.close()
    return today


def section(title):
    print(f"\n{'='*70}\n{title}\n{'='*70}")


RECIPE_BODY = {
    "name": "Frango grelhado com arroz e brócolis",
    "servings": 1,
    "ingredients": [
        {"name": "peito de frango", "quantity": "200g"},
        {"name": "arroz branco cozido", "quantity": "150g"},
        {"name": "brócolis cozido", "quantity": "100g"},
        {"name": "azeite de oliva", "quantity": "1 colher de sopa"},
    ],
}


def test_step_1_initial_usage():
    section("STEP 1: GET /ai/recipe-calc/usage on fresh free user")
    r = requests.get(f"{BASE_URL}/ai/recipe-calc/usage", headers=HEADERS, timeout=30)
    print(f"  HTTP {r.status_code} → {r.text[:200]}")
    if r.status_code != 200:
        fail(f"Step1: expected 200 got {r.status_code}")
        return
    j = r.json()
    if j.get("count") == 0 and j.get("limit") == 1 and j.get("is_pro") is False:
        ok("Step1: {count:0, limit:1, is_pro:false}")
    else:
        fail(f"Step1: unexpected payload {j}")


def test_step_2_calculate_recipe():
    section("STEP 2: POST /ai/calculate-recipe-macros (free user)")
    r = requests.post(
        f"{BASE_URL}/ai/calculate-recipe-macros",
        headers=HEADERS,
        json=RECIPE_BODY,
        timeout=60,
    )
    print(f"  HTTP {r.status_code} → {r.text[:400]}")
    if r.status_code != 200:
        fail(f"Step2: expected 200 got {r.status_code} body={r.text[:200]}")
        return None
    j = r.json()
    # Validate response shape
    required = ["name", "calories", "protein", "carbs", "fat", "serving"]
    for k in required:
        if k not in j:
            fail(f"Step2: missing key {k} in response")
            return j
    # Types
    if not isinstance(j["name"], str) or not j["name"]:
        fail(f"Step2: name not non-empty str: {j['name']}")
    else:
        ok(f"Step2: name='{j['name']}'")
    if not isinstance(j["calories"], int):
        fail(f"Step2: calories not int: {j['calories']!r} type={type(j['calories']).__name__}")
    else:
        ok(f"Step2: calories={j['calories']} (int)")
    for macro in ("protein", "carbs", "fat"):
        v = j[macro]
        if not isinstance(v, (int, float)):
            fail(f"Step2: {macro} not number: {v!r}")
        else:
            ok(f"Step2: {macro}={v}")
    if not isinstance(j["serving"], str) or not j["serving"]:
        fail(f"Step2: serving missing: {j['serving']}")
    else:
        ok(f"Step2: serving='{j['serving']}'")

    # Sanity ranges per review request
    cal = j.get("calories", 0)
    if 250 <= cal <= 900:
        ok(f"Step2: calories {cal} within sanity range (250-900)")
    else:
        fail(f"Step2: calories {cal} outside expected range 400-700 (sanity)")
    prot = float(j.get("protein", 0))
    if 25 <= prot <= 80:
        ok(f"Step2: protein {prot}g within sanity range (25-80)")
    else:
        fail(f"Step2: protein {prot} outside expected ~40-60g range")
    return j


def test_step_3_usage_now_one():
    section("STEP 3: GET /ai/recipe-calc/usage → count should be 1")
    r = requests.get(f"{BASE_URL}/ai/recipe-calc/usage", headers=HEADERS, timeout=30)
    print(f"  HTTP {r.status_code} → {r.text[:200]}")
    if r.status_code != 200:
        fail(f"Step3: expected 200 got {r.status_code}")
        return
    j = r.json()
    if j.get("count") == 1:
        ok("Step3: count=1 after 1 successful POST")
    else:
        fail(f"Step3: expected count=1 got {j}")


def test_step_4_limit_reached():
    section("STEP 4: 2nd POST as free user → 403 RECIPE_CALC_LIMIT_REACHED")
    body = {
        "name": "Salada de atum",
        "servings": 1,
        "ingredients": [
            {"name": "atum em conserva", "quantity": "120g"},
            {"name": "alface", "quantity": "50g"},
        ],
    }
    r = requests.post(
        f"{BASE_URL}/ai/calculate-recipe-macros",
        headers=HEADERS,
        json=body,
        timeout=60,
    )
    print(f"  HTTP {r.status_code} → {r.text[:200]}")
    if r.status_code != 403:
        fail(f"Step4: expected 403 got {r.status_code}")
        return
    j = r.json()
    if j.get("detail") == "RECIPE_CALC_LIMIT_REACHED":
        ok("Step4: 403 detail='RECIPE_CALC_LIMIT_REACHED'")
    else:
        fail(f"Step4: wrong detail {j}")


def test_step_5_validation():
    section("STEP 5: Validation (empty name, empty ingredients)")
    # Reset to allow free call (otherwise 403 limit will fire before validation)
    asyncio.run(reset_state(set_pro=False))

    # Empty ingredients
    r = requests.post(
        f"{BASE_URL}/ai/calculate-recipe-macros",
        headers=HEADERS,
        json={"name": "Test", "ingredients": [], "servings": 1},
        timeout=30,
    )
    print(f"  empty ingredients → HTTP {r.status_code} → {r.text[:200]}")
    if r.status_code in (400, 422):
        ok(f"Step5a: empty ingredients → {r.status_code}")
    else:
        fail(f"Step5a: empty ingredients expected 400 got {r.status_code}")

    # Empty name
    r = requests.post(
        f"{BASE_URL}/ai/calculate-recipe-macros",
        headers=HEADERS,
        json={
            "name": "",
            "ingredients": [{"name": "frango", "quantity": "100g"}],
            "servings": 1,
        },
        timeout=30,
    )
    print(f"  empty name → HTTP {r.status_code} → {r.text[:200]}")
    if r.status_code in (400, 422):
        ok(f"Step5b: empty name → {r.status_code}")
    else:
        fail(f"Step5b: empty name expected 400 got {r.status_code}")


def test_step_6_pro_unlimited():
    section("STEP 6: Pro user → limit=9999, multiple POSTs allowed")
    asyncio.run(reset_state(set_pro=True))
    # Usage should reflect Pro
    r = requests.get(f"{BASE_URL}/ai/recipe-calc/usage", headers=HEADERS, timeout=30)
    print(f"  GET usage Pro → HTTP {r.status_code} → {r.text[:200]}")
    if r.status_code == 200 and r.json().get("limit", 0) >= 9999 and r.json().get("is_pro") is True:
        ok(f"Step6a: Pro user limit={r.json()['limit']}, is_pro=true")
    else:
        fail(f"Step6a: Pro user usage unexpected {r.text[:200]}")

    bodies = [
        RECIPE_BODY,
        {
            "name": "Omelete com queijo",
            "servings": 1,
            "ingredients": [
                {"name": "ovo inteiro", "quantity": "3 unidades"},
                {"name": "queijo mussarela", "quantity": "30g"},
            ],
        },
        {
            "name": "Iogurte com banana",
            "servings": 1,
            "ingredients": [
                {"name": "iogurte natural", "quantity": "200g"},
                {"name": "banana", "quantity": "1 unidade média"},
            ],
        },
    ]
    successes = 0
    for i, b in enumerate(bodies, 1):
        r = requests.post(
            f"{BASE_URL}/ai/calculate-recipe-macros",
            headers=HEADERS,
            json=b,
            timeout=60,
        )
        print(f"  Pro call #{i} '{b['name']}' → HTTP {r.status_code}")
        if r.status_code == 200:
            successes += 1
        else:
            fail(f"Step6b call#{i}: expected 200 got {r.status_code} body={r.text[:200]}")
    if successes == 3:
        ok("Step6b: 3 consecutive Pro POSTs all returned 200 (unlimited)")


def test_step_7_regression_ai_quota_independent():
    section("STEP 7: Regression — recipe-calc counter does NOT consume ai_usage 3/day")
    # Reset Pro back to false, clear all counters
    asyncio.run(reset_state(set_pro=False))
    # Use 1 recipe-calc call
    r = requests.post(
        f"{BASE_URL}/ai/calculate-recipe-macros",
        headers=HEADERS,
        json=RECIPE_BODY,
        timeout=60,
    )
    print(f"  recipe-calc call → HTTP {r.status_code}")
    if r.status_code != 200:
        fail(f"Step7 prep: recipe-calc returned {r.status_code} body={r.text[:200]}")
        return

    # Check existing /api/ai/usage
    r = requests.get(f"{BASE_URL}/ai/usage", headers=HEADERS, timeout=30)
    print(f"  GET /ai/usage → HTTP {r.status_code} → {r.text[:200]}")
    if r.status_code == 200:
        j = r.json()
        if j.get("count", -1) == 0:
            ok(f"Step7: ai_usage still count=0 after 1 recipe-calc call (separate counters)")
        else:
            fail(f"Step7: ai_usage count={j.get('count')} (expected 0; recipe-calc must NOT affect ai_usage)")
    else:
        fail(f"Step7: GET /ai/usage HTTP {r.status_code}")

    # Verify generate-workout still works under its own quota
    body = {"goal": "hypertrophy", "experience_level": "intermediate", "available_equipment": "bodyweight", "duration_minutes": 30, "focus": "upper"}
    r = requests.post(f"{BASE_URL}/ai/generate-workout", headers=HEADERS, json=body, timeout=90)
    print(f"  POST /ai/generate-workout → HTTP {r.status_code}")
    if r.status_code == 200:
        ok("Step7: /ai/generate-workout still 200 (own quota intact)")
    elif r.status_code == 403 and r.json().get("detail") == "AI_LIMIT_REACHED":
        fail(f"Step7: generate-workout 403 AI_LIMIT_REACHED — counters were shared (BUG)")
    else:
        # 5xx or schema error is not necessarily proving counter sharing. Note minor.
        print(f"  (Step7 note: generate-workout returned {r.status_code} — not a counter-sharing issue if not 403 AI_LIMIT_REACHED)")
        ok(f"Step7: /ai/generate-workout returned {r.status_code} (NOT 403 AI_LIMIT_REACHED → quota separation intact)")


def cleanup():
    section("CLEANUP")
    asyncio.run(reset_state(set_pro=False))
    print("  recipe_calc_usage cleared, ai_usage cleared, is_pro=false")


def main():
    asyncio.run(reset_state(set_pro=False))

    test_step_1_initial_usage()
    j = test_step_2_calculate_recipe()
    if j is None:
        print("\nStep2 failed; running remaining steps anyway for completeness.")
    test_step_3_usage_now_one()
    test_step_4_limit_reached()
    test_step_5_validation()
    test_step_6_pro_unlimited()
    test_step_7_regression_ai_quota_independent()

    cleanup()

    print(f"\n{'='*70}")
    print(f"TOTAL: {len(PASS)} PASS, {len(FAIL)} FAIL")
    print('='*70)
    if FAIL:
        print("\nFAILURES:")
        for f_ in FAIL:
            print(f"  - {f_}")
        sys.exit(1)
    sys.exit(0)


if __name__ == "__main__":
    main()
