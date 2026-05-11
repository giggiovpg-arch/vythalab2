"""
Regression smoke test for FitKeep backend after Pydantic models refactor
(server.py -> models.py).
"""
import requests
import json

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

results = []

def check(name, passed, detail=""):
    mark = "✅" if passed else "❌"
    results.append((name, passed, detail))
    print(f"{mark} {name}: {detail}")

# 1. GET /auth/me
r = requests.get(f"{BASE}/auth/me", headers=H, timeout=30)
ok = r.status_code == 200
body = r.json() if ok else {}
check("GET /auth/me", ok and all(k in body for k in ("user_id", "email", "name")),
      f"status={r.status_code} keys={list(body.keys()) if ok else r.text[:200]}")

# 2. GET /workouts
r = requests.get(f"{BASE}/workouts", headers=H, timeout=30)
ok = r.status_code == 200 and isinstance(r.json(), list)
check("GET /workouts", ok, f"status={r.status_code} count={len(r.json()) if ok else 'N/A'}")

# 3. POST /workouts
# Need to delete an existing workout first if user has 3 already (FREE limit)
existing = r.json() if ok else []
created_workout_id = None
if len(existing) >= 3:
    # temporarily delete one of the extra workouts to make room... 
    # but user could be Pro. Check /auth/me is_pro
    is_pro = body.get("is_pro", False)
    if not is_pro and len(existing) >= 3:
        # Delete oldest to make room for test
        del_id = existing[-1]["workout_id"]
        requests.delete(f"{BASE}/workouts/{del_id}", headers=H, timeout=30)

payload = {
    "name": "Test Regression W",
    "exercises": [
        {"name": "Squat", "sets": 3, "reps": 10, "weight": 60, "rest_seconds": 90}
    ],
}
r = requests.post(f"{BASE}/workouts", headers=H, json=payload, timeout=30)
ok = r.status_code == 200
wb = r.json() if ok else {}
created_workout_id = wb.get("workout_id")
check("POST /workouts", ok and "workout_id" in wb,
      f"status={r.status_code} workout_id={created_workout_id} resp_keys={list(wb.keys()) if ok else r.text[:200]}")

# 4. DELETE /workouts/{workout_id}
if created_workout_id:
    r = requests.delete(f"{BASE}/workouts/{created_workout_id}", headers=H, timeout=30)
    check("DELETE /workouts/{id}", r.status_code == 200,
          f"status={r.status_code} body={r.text[:200]}")
else:
    check("DELETE /workouts/{id}", False, "no workout_id from POST")

# 5. GET /nutrition/daily?date=2025-06-06
r = requests.get(f"{BASE}/nutrition/daily?date=2025-06-06", headers=H, timeout=30)
ok = r.status_code == 200 and "totals" in r.json()
check("GET /nutrition/daily?date=2025-06-06", ok,
      f"status={r.status_code} keys={list(r.json().keys()) if r.status_code == 200 else r.text[:200]}")

# 6. POST /meals
payload = {
    "meal_type": "lunch",
    "items": [{"name": "Frango", "calories": 200, "protein": 30, "carbs": 0, "fat": 5}],
    "date": "2025-06-06",
}
r = requests.post(f"{BASE}/meals", headers=H, json=payload, timeout=30)
ok = r.status_code == 200
mb = r.json() if ok else {}
meal_id = mb.get("meal_id")
check("POST /meals", ok and "meal_id" in mb,
      f"status={r.status_code} meal_id={meal_id}")

# Cleanup meal
if meal_id:
    requests.delete(f"{BASE}/meals/{meal_id}", headers=H, timeout=30)

# 7. GET /dashboard/today -- NOTE: path says /dashboard/today but server has /dashboard
# Try both
r = requests.get(f"{BASE}/dashboard/today", headers=H, timeout=30)
if r.status_code == 404:
    # Try /dashboard
    r2 = requests.get(f"{BASE}/dashboard", headers=H, timeout=30)
    check("GET /dashboard/today", False,
          f"/dashboard/today -> 404, fallback /dashboard -> {r2.status_code}. Endpoint /dashboard/today not exposed by router.")
else:
    ok = r.status_code == 200
    check("GET /dashboard/today", ok, f"status={r.status_code} keys={list(r.json().keys()) if ok else r.text[:200]}")

# 8. POST /ai/generate-workout (requires Pro OR unused quota)
# Ensure we have quota: activate Pro temporarily
requests.post(f"{BASE}/subscription/validate", headers=H,
              json={"purchase_token": "regression_test", "product_id": "fitkeep_pro_monthly"}, timeout=30)

payload = {
    "goal": "hypertrophy",
    "focus": "upper",
    "equipment": ["dumbbells"],
    "duration_minutes": 30,
}
r = requests.post(f"{BASE}/ai/generate-workout", headers=H, json=payload, timeout=120)
ok = r.status_code == 200
wo = r.json() if ok else {}
check("POST /ai/generate-workout", ok and "name" in wo and "exercises" in wo and isinstance(wo.get("exercises"), list),
      f"status={r.status_code} name={wo.get('name', 'N/A')[:50] if ok else r.text[:200]} exercises_count={len(wo.get('exercises', [])) if ok else 'N/A'}")

# Cancel Pro (cleanup)
requests.post(f"{BASE}/subscription/cancel", headers=H, timeout=30)

# 9. GET /profile
r = requests.get(f"{BASE}/profile", headers=H, timeout=30)
ok = r.status_code == 200
pb = r.json() if ok else {}
check("GET /profile", ok and "user_id" in pb,
      f"status={r.status_code} keys={list(pb.keys()) if ok else r.text[:200]}")

# Summary
print("\n" + "=" * 60)
print("REGRESSION SMOKE TEST SUMMARY")
print("=" * 60)
passed = sum(1 for _, p, _ in results if p)
total = len(results)
print(f"Passed: {passed}/{total}")
for name, p, detail in results:
    mark = "✅" if p else "❌"
    print(f"  {mark} {name}")
