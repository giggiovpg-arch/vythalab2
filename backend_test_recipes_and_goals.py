"""
Backend tests for:
  A) Persistent Weekly Goals (complete endpoint, persistence)
  B) My Recipes CRUD + log endpoint
  C) Regression: streak, training-time, auth/me
Auth: Bearer test_session_fitpulse_123
"""
import os
import json
import requests
from datetime import datetime, timezone

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

passes = []
fails = []

def ok(label, cond, detail=""):
    if cond:
        passes.append(label)
        print(f"PASS: {label}")
    else:
        fails.append((label, detail))
        print(f"FAIL: {label} -- {detail}")

def req(method, path, **kw):
    url = f"{BASE}{path}"
    kw.setdefault("headers", H)
    kw.setdefault("timeout", 30)
    r = requests.request(method, url, **kw)
    try:
        body = r.json()
    except Exception:
        body = r.text
    return r.status_code, body

# ============ PRE-CLEAN: ensure empty state ============
print("\n===== PRE-CLEAN =====")
sc, b = req("GET", "/weekly-goals")
if sc == 200 and isinstance(b, dict):
    for g in b.get("goals", []) + b.get("completed_goals", []):
        req("DELETE", f"/weekly-goals/{g['goal_id']}")
sc, b = req("GET", "/recipes")
if sc == 200 and isinstance(b, dict):
    for r_ in b.get("recipes", []):
        req("DELETE", f"/recipes/{r_['recipe_id']}")

# Also clean meals w/ from_recipe
today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
sc, b = req("GET", f"/meals?date={today}")
if sc == 200 and isinstance(b, list):
    for m in b:
        items = m.get("items") or []
        if items and items[0].get("from_recipe"):
            req("DELETE", f"/meals/{m['meal_id']}")

# Verify user is free
sc, me = req("GET", "/auth/me")
ok("auth/me accessible", sc == 200, f"status={sc}")
ok("user is_pro=false initially", isinstance(me, dict) and me.get("is_pro") is False, f"is_pro={me.get('is_pro') if isinstance(me, dict) else me}")

# ============ A) WEEKLY GOALS ============
print("\n===== A) WEEKLY GOALS =====")

# A1: initial GET - must have goals AND completed_goals
sc, b = req("GET", "/weekly-goals")
ok("A1 GET /weekly-goals 200", sc == 200, f"status={sc}")
ok("A1 has week_start", isinstance(b, dict) and "week_start" in b)
ok("A1 has week_end", isinstance(b, dict) and "week_end" in b)
ok("A1 has goals array", isinstance(b, dict) and isinstance(b.get("goals"), list) and len(b["goals"]) == 0, f"goals={b.get('goals')}")
ok("A1 has completed_goals array", isinstance(b, dict) and isinstance(b.get("completed_goals"), list) and len(b["completed_goals"]) == 0, f"completed_goals={b.get('completed_goals')}")
ok("A1 limit=1", b.get("limit") == 1, f"limit={b.get('limit')}")
ok("A1 is_pro=false", b.get("is_pro") is False)

# A2: POST workouts_count target=4 → returned goal has completed_at=null
sc, goal1 = req("POST", "/weekly-goals", data=json.dumps({"type": "workouts_count", "target": 4}))
ok("A2 POST workouts_count 200", sc == 200, f"status={sc}, body={goal1}")
goal1_id = goal1.get("goal_id") if isinstance(goal1, dict) else None
ok("A2 returned goal_id", bool(goal1_id))
ok("A2 completed_at is null", isinstance(goal1, dict) and goal1.get("completed_at") is None, f"completed_at={goal1.get('completed_at') if isinstance(goal1, dict) else ''}")

# A3: GET → 1 active, 0 completed
sc, b = req("GET", "/weekly-goals")
ok("A3 goals has 1", isinstance(b, dict) and len(b.get("goals", [])) == 1, f"goals count={len(b.get('goals', []))}")
ok("A3 completed_goals empty", isinstance(b, dict) and len(b.get("completed_goals", [])) == 0)

# A4: POST volume_kg target=5000 → 403 (free 1 active limit)
sc, b = req("POST", "/weekly-goals", data=json.dumps({"type": "volume_kg", "target": 5000}))
ok("A4 POST 2nd goal free user returns 403", sc == 403, f"status={sc}, body={b}")

# A5: POST complete → 200 with ok/completed_at/final_progress
sc, b = req("POST", f"/weekly-goals/{goal1_id}/complete")
ok("A5 complete returns 200", sc == 200, f"status={sc}, body={b}")
ok("A5 ok=true", isinstance(b, dict) and b.get("ok") is True)
ok("A5 completed_at present", isinstance(b, dict) and b.get("completed_at"))
ok("A5 final_progress is number", isinstance(b, dict) and isinstance(b.get("final_progress"), (int, float)))

# A6: GET → goals empty, completed_goals has 1 entry (completed=true, percent=100)
sc, b = req("GET", "/weekly-goals")
ok("A6 goals empty", isinstance(b, dict) and len(b.get("goals", [])) == 0)
cg = b.get("completed_goals", []) if isinstance(b, dict) else []
ok("A6 completed_goals has 1", len(cg) == 1, f"cg len={len(cg)}")
if cg:
    ok("A6 completed=true", cg[0].get("completed") is True)
    ok("A6 percent=100", cg[0].get("percent") == 100 or cg[0].get("percent") == 100.0, f"percent={cg[0].get('percent')}")

# A7: POST new_prs target=2 → 200 (since free slot is free)
sc, goal2 = req("POST", "/weekly-goals", data=json.dumps({"type": "new_prs", "target": 2}))
ok("A7 new active goal allowed after completion", sc == 200, f"status={sc}, body={goal2}")
goal2_id = goal2.get("goal_id") if isinstance(goal2, dict) else None

# A8: POST same complete endpoint twice → already_completed
sc, b = req("POST", f"/weekly-goals/{goal1_id}/complete")
ok("A8 double complete returns 200", sc == 200, f"status={sc}")
ok("A8 already_completed=true", isinstance(b, dict) and b.get("already_completed") is True, f"body={b}")

# A9: DELETE completed goal → 200, removed from completed_goals
sc, b = req("DELETE", f"/weekly-goals/{goal1_id}")
ok("A9 DELETE completed 200", sc == 200, f"status={sc}, body={b}")
sc, b = req("GET", "/weekly-goals")
ok("A9 completed_goals empty after delete", isinstance(b, dict) and len(b.get("completed_goals", [])) == 0)

# A10: DELETE remaining active goal
sc, b = req("DELETE", f"/weekly-goals/{goal2_id}")
ok("A10 DELETE remaining active 200", sc == 200, f"status={sc}")
sc, b = req("GET", "/weekly-goals")
ok("A10 both arrays empty", isinstance(b, dict) and len(b.get("goals", [])) == 0 and len(b.get("completed_goals", [])) == 0)

# ============ B) MY RECIPES ============
print("\n===== B) MY RECIPES =====")

# B1: initial GET
sc, b = req("GET", "/recipes")
ok("B1 GET /recipes 200", sc == 200, f"status={sc}")
ok("B1 recipes empty", isinstance(b, dict) and isinstance(b.get("recipes"), list) and len(b["recipes"]) == 0)

# B2: POST a recipe
rec_body = {"name": "Frango com batata doce", "calories": 450, "protein": 38, "carbs": 52, "fat": 8, "serving": "200g + 150g"}
sc, recipe = req("POST", "/recipes", data=json.dumps(rec_body))
ok("B2 POST /recipes 200", sc == 200, f"status={sc}, body={recipe}")
recipe_id = recipe.get("recipe_id") if isinstance(recipe, dict) else None
ok("B2 returns recipe_id", bool(recipe_id))
ok("B2 user_id present", isinstance(recipe, dict) and recipe.get("user_id"))
ok("B2 name correct", isinstance(recipe, dict) and recipe.get("name") == "Frango com batata doce")
ok("B2 calories=450", isinstance(recipe, dict) and recipe.get("calories") == 450)
ok("B2 protein=38", isinstance(recipe, dict) and recipe.get("protein") == 38)
ok("B2 carbs=52", isinstance(recipe, dict) and recipe.get("carbs") == 52)
ok("B2 fat=8", isinstance(recipe, dict) and recipe.get("fat") == 8)
ok("B2 serving correct", isinstance(recipe, dict) and recipe.get("serving") == "200g + 150g")
ok("B2 notes is empty string", isinstance(recipe, dict) and recipe.get("notes") == "")
ok("B2 created_at present", isinstance(recipe, dict) and recipe.get("created_at"))

# B3: empty name → 400
sc, b = req("POST", "/recipes", data=json.dumps({"name": ""}))
ok("B3 empty name returns 400", sc == 400, f"status={sc}, body={b}")

# B4: negative calories → 400
sc, b = req("POST", "/recipes", data=json.dumps({"name": "X", "calories": -5}))
ok("B4 negative calories returns 400", sc == 400, f"status={sc}, body={b}")

# B5: invalid number → 400
sc, b = req("POST", "/recipes", data=json.dumps({"name": "Y", "calories": "abc"}))
ok("B5 invalid number returns 400", sc == 400, f"status={sc}, body={b}")

# B6: GET list contains recipe
sc, b = req("GET", "/recipes")
ok("B6 GET list 200", sc == 200)
recipes = b.get("recipes", []) if isinstance(b, dict) else []
found = next((r for r in recipes if r.get("recipe_id") == recipe_id), None)
ok("B6 recipe in list", found is not None)
if found:
    ok("B6 recipe name", found.get("name") == "Frango com batata doce")
    ok("B6 recipe calories", found.get("calories") == 450)

# B7: PATCH
sc, b = req("PATCH", f"/recipes/{recipe_id}", data=json.dumps({"calories": 500, "protein": 40}))
ok("B7 PATCH 200", sc == 200, f"status={sc}, body={b}")
ok("B7 ok=true", isinstance(b, dict) and b.get("ok") is True)
sc, b = req("GET", "/recipes")
recipes = b.get("recipes", []) if isinstance(b, dict) else []
found = next((r for r in recipes if r.get("recipe_id") == recipe_id), None)
ok("B7 updated calories=500", found and found.get("calories") == 500, f"found={found}")
ok("B7 updated protein=40", found and found.get("protein") == 40)

# B8: PATCH invalid id → 404
sc, b = req("PATCH", "/recipes/INVALID", data=json.dumps({"calories": 123}))
ok("B8 PATCH invalid returns 404", sc == 404, f"status={sc}, body={b}")

# B9: POST log → meal entry with items[0] macros = recipe * quantity
sc, meal = req("POST", f"/recipes/{recipe_id}/log", data=json.dumps({"meal_type": "lunch", "quantity": 2}))
ok("B9 POST log 200", sc == 200, f"status={sc}, body={meal}")
meal1_id = meal.get("meal_id") if isinstance(meal, dict) else None
items = meal.get("items", []) if isinstance(meal, dict) else []
ok("B9 meal has items", len(items) >= 1)
if items:
    it = items[0]
    ok("B9 calories=1000 (500*2)", it.get("calories") == 1000, f"calories={it.get('calories')}")
    ok("B9 protein=80 (40*2)", it.get("protein") == 80, f"protein={it.get('protein')}")
    ok("B9 carbs=104 (52*2)", it.get("carbs") == 104, f"carbs={it.get('carbs')}")
    ok("B9 fat=16 (8*2)", it.get("fat") == 16, f"fat={it.get('fat')}")
    ok("B9 from_recipe match", it.get("from_recipe") == recipe_id, f"from_recipe={it.get('from_recipe')}")
    ok("B9 quantity=2", it.get("quantity") == 2, f"quantity={it.get('quantity')}")

# B10: POST log with empty body → 200
sc, meal2 = req("POST", f"/recipes/{recipe_id}/log", data=json.dumps({}))
ok("B10 POST log empty body 200", sc == 200, f"status={sc}, body={meal2}")
meal2_id = meal2.get("meal_id") if isinstance(meal2, dict) else None
if isinstance(meal2, dict):
    ok("B10 default meal_type=lunch", meal2.get("type") == "lunch", f"type={meal2.get('type')}")
    items2 = meal2.get("items", [])
    if items2:
        ok("B10 default quantity=1", items2[0].get("quantity") == 1, f"q={items2[0].get('quantity')}")
    ok("B10 default date=today", meal2.get("date") == today, f"date={meal2.get('date')}")

# B11: POST log invalid recipe_id → 404
sc, b = req("POST", "/recipes/INVALID/log", data=json.dumps({}))
ok("B11 POST log invalid returns 404", sc == 404, f"status={sc}, body={b}")

# B12: GET /meals?date=today
sc, meals_today = req("GET", f"/meals?date={today}")
ok("B12 GET /meals 200", sc == 200, f"status={sc}")
recipe_meals = [m for m in meals_today if isinstance(m, dict) and m.get("items") and m["items"][0].get("from_recipe") == recipe_id] if isinstance(meals_today, list) else []
ok("B12 logged meals present", len(recipe_meals) >= 1, f"count={len(recipe_meals)}")
if recipe_meals:
    ok("B12 items[0].from_recipe matches", recipe_meals[0]["items"][0].get("from_recipe") == recipe_id)

# B13: DELETE recipe → empty list
sc, b = req("DELETE", f"/recipes/{recipe_id}")
ok("B13 DELETE recipe 200", sc == 200, f"status={sc}, body={b}")
ok("B13 ok=true", isinstance(b, dict) and b.get("ok") is True)
sc, b = req("GET", "/recipes")
ok("B13 recipes empty after delete", isinstance(b, dict) and len(b.get("recipes", [])) == 0)

# B14: DELETE invalid id → 404
sc, b = req("DELETE", "/recipes/INVALID")
ok("B14 DELETE invalid returns 404", sc == 404, f"status={sc}, body={b}")

# ============ C) REGRESSION ============
print("\n===== C) REGRESSION =====")
sc, b = req("GET", "/streak")
ok("C1 GET /streak 200", sc == 200, f"status={sc}")

sc, b = req("GET", "/insights/training-time?weeks=8")
ok("C2 GET /insights/training-time?weeks=8 200", sc == 200, f"status={sc}")

sc, me = req("GET", "/auth/me")
ok("C3 GET /auth/me 200", sc == 200)
ok("C3 is_pro=false", isinstance(me, dict) and me.get("is_pro") is False, f"is_pro={me.get('is_pro') if isinstance(me, dict) else me}")

# ============ CLEANUP ============
print("\n===== CLEANUP =====")
# Delete any meals with from_recipe set (if any still exist from this run)
sc, meals_today = req("GET", f"/meals?date={today}")
if isinstance(meals_today, list):
    for m in meals_today:
        items = m.get("items") or []
        if items and items[0].get("from_recipe"):
            rc, rb = req("DELETE", f"/meals/{m['meal_id']}")
            print(f"  deleted meal {m['meal_id']}: {rc}")

# Verify final state empty
sc, b = req("GET", "/weekly-goals")
ok("CLEANUP weekly_goals empty (active)", isinstance(b, dict) and len(b.get("goals", [])) == 0)
ok("CLEANUP weekly_goals empty (completed)", isinstance(b, dict) and len(b.get("completed_goals", [])) == 0)
sc, b = req("GET", "/recipes")
ok("CLEANUP recipes empty", isinstance(b, dict) and len(b.get("recipes", [])) == 0)
sc, me = req("GET", "/auth/me")
ok("CLEANUP user free", isinstance(me, dict) and me.get("is_pro") is False)

# ============ SUMMARY ============
print(f"\n========== SUMMARY ==========")
print(f"PASSES: {len(passes)}")
print(f"FAILS: {len(fails)}")
if fails:
    for label, detail in fails:
        print(f"  - {label}: {detail}")
