"""
Backend test suite for FitKeep:
- Weekly Goals (FREE 1-limit, PRO unlimited)
- Training Time Analysis (FREE)
- Regression checks

External URL: https://fitness-tracker-dev-5.preview.emergentagent.com/api
Bearer: test_session_fitpulse_123
"""

import requests
import json
from datetime import datetime, timedelta, timezone

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

results = []
def log(name, ok, detail=""):
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name} :: {detail}")
    results.append((name, ok, detail))

def req(method, path, body=None, expected=None):
    url = f"{BASE}{path}"
    r = requests.request(method, url, headers=H, json=body, timeout=60)
    return r

# ---------- Pre cleanup ----------
print("\n=== PRE-CLEANUP ===")
# Cancel any active Pro
try:
    requests.post(f"{BASE}/subscription/cancel", headers=H, timeout=30)
except Exception:
    pass
# Delete any current weekly goals
r = requests.get(f"{BASE}/weekly-goals", headers=H, timeout=30)
if r.status_code == 200:
    for g in r.json().get("goals", []):
        requests.delete(f"{BASE}/weekly-goals/{g['goal_id']}", headers=H, timeout=30)
# Clear residual favorites
r = requests.get(f"{BASE}/users/favorites", headers=H, timeout=30)
if r.status_code == 200:
    for fav in r.json().get("favorites", []):
        requests.post(f"{BASE}/users/favorites/toggle", headers=H, json={"exercise_name": fav}, timeout=30)

# ============== A) WEEKLY GOALS ==============
print("\n=== A) Weekly Goals ===")

# A1
r = req("GET", "/weekly-goals/types")
ok = r.status_code == 200
data = r.json() if ok else {}
types = data.get("types", []) if ok else []
type_ids = {t["id"] for t in types}
expected_ids = {"workouts_count","volume_kg","water_cups_avg","kcal_avg","protein_avg","cardio_minutes","new_prs","streak_days"}
shape_ok = all(all(k in t for k in ("id","label","unit","default","icon")) for t in types)
log("A1 GET /weekly-goals/types", ok and expected_ids.issubset(type_ids) and shape_ok and len(types) >= 8,
    f"status={r.status_code} count={len(types)} ids={type_ids}")

# A2
r = req("GET", "/weekly-goals")
ok = r.status_code == 200
d = r.json() if ok else {}
# Validate week start = Monday UTC
today_utc = datetime.now(timezone.utc).date()
exp_monday = (today_utc - timedelta(days=today_utc.weekday())).isoformat()
exp_sunday = (today_utc - timedelta(days=today_utc.weekday()) + timedelta(days=6)).isoformat()
a2_ok = (ok and d.get("week_start")==exp_monday and d.get("week_end")==exp_sunday and
         d.get("goals")==[] and d.get("limit")==1 and d.get("is_pro") is False)
log("A2 GET /weekly-goals (initial)", a2_ok,
    f"status={r.status_code} ws={d.get('week_start')} we={d.get('week_end')} goals={len(d.get('goals',[]))} limit={d.get('limit')} pro={d.get('is_pro')}")

# A3
r = req("POST", "/weekly-goals", {"type": "workouts_count", "target": 4})
ok = r.status_code == 200
g = r.json() if ok else {}
goal_id = g.get("goal_id")
a3_ok = ok and g.get("type")=="workouts_count" and g.get("target")==4 and goal_id and "week_start" in g and "week_end" in g and "created_at" in g
log("A3 POST /weekly-goals workouts_count target=4", a3_ok,
    f"status={r.status_code} body={json.dumps(g)[:200]}")

# A4
r = req("GET", "/weekly-goals")
ok = r.status_code == 200
d = r.json() if ok else {}
goals = d.get("goals", [])
a4_ok = False
if ok and len(goals)==1:
    g0 = goals[0]
    a4_ok = (
        isinstance(g0.get("progress"), (int, float)) and
        isinstance(g0.get("percent"), (int, float)) and 0 <= g0["percent"] <= 100 and
        isinstance(g0.get("completed"), bool) and
        g0.get("label")=="Treinos" and g0.get("unit")=="treinos" and g0.get("icon")=="🏋️"
    )
log("A4 GET /weekly-goals (computed fields)", a4_ok,
    f"status={r.status_code} goals={json.dumps(goals)[:300]}")

# A5: Free user already at limit (1 goal) — second goal should hit 403
r = req("POST", "/weekly-goals", {"type": "volume_kg", "target": 10000})
a5_ok = r.status_code == 403 and (r.json().get("detail")=="WEEKLY_GOAL_LIMIT_REACHED")
log("A5 POST volume_kg (free limit)", a5_ok, f"status={r.status_code} body={r.text[:200]}")

# A6: Duplicate type same week → 409
r = req("POST", "/weekly-goals", {"type": "workouts_count", "target": 5})
a6_ok = r.status_code == 409
log("A6 POST workouts_count duplicate", a6_ok, f"status={r.status_code} body={r.text[:200]}")

# A7: invalid type → 400
r = req("POST", "/weekly-goals", {"type": "invalid_type", "target": 5})
a7_ok = r.status_code == 400
log("A7 POST invalid type", a7_ok, f"status={r.status_code} body={r.text[:200]}")

# A9: PATCH target=5
r = req("PATCH", f"/weekly-goals/{goal_id}", {"target": 5})
a9_ok = r.status_code == 200 and r.json().get("ok") is True
log("A9 PATCH target=5", a9_ok, f"status={r.status_code} body={r.text[:200]}")
# verify GET shows target=5
r = req("GET", "/weekly-goals")
verify_target = (r.status_code==200 and len(r.json().get("goals",[]))==1 and r.json()["goals"][0]["target"]==5)
log("A9b GET verify target=5", verify_target, f"target_val={r.json().get('goals',[{}])[0].get('target') if r.status_code==200 else 'N/A'}")

# A10: DELETE goal
r = req("DELETE", f"/weekly-goals/{goal_id}")
a10_ok = r.status_code == 200 and r.json().get("ok") is True
log("A10 DELETE goal", a10_ok, f"status={r.status_code} body={r.text[:200]}")

# A11: GET weekly-goals → empty
r = req("GET", "/weekly-goals")
a11_ok = r.status_code == 200 and r.json().get("goals") == []
log("A11 GET goals empty after delete", a11_ok, f"status={r.status_code} body={r.text[:200]}")

# A12: PRO test
print("\n--- A12 PRO test ---")
r = req("POST", "/subscription/validate", {"product_id": "fitkeep_pro_monthly", "purchase_token": "test_token_wg_pro", "platform": "android"})
pro_ok = r.status_code == 200
log("A12.1 Activate Pro", pro_ok, f"status={r.status_code}")

# Create 2 goals as Pro
r1 = req("POST", "/weekly-goals", {"type": "workouts_count", "target": 4})
r2 = req("POST", "/weekly-goals", {"type": "volume_kg", "target": 10000})
g1 = r1.json() if r1.status_code==200 else {}
g2 = r2.json() if r2.status_code==200 else {}
a12_2_ok = r1.status_code == 200 and r2.status_code == 200
log("A12.2 POST 2 goals as Pro", a12_2_ok,
    f"r1={r1.status_code} r2={r2.status_code}")

# GET — verify limit:999, is_pro:true, 2 goals
r = req("GET", "/weekly-goals")
d = r.json() if r.status_code==200 else {}
a12_3_ok = (r.status_code==200 and len(d.get("goals",[]))==2 and
            d.get("limit")==999 and d.get("is_pro") is True)
log("A12.3 GET 2 goals limit=999 is_pro=true", a12_3_ok,
    f"status={r.status_code} count={len(d.get('goals',[]))} limit={d.get('limit')} pro={d.get('is_pro')}")

# Delete both
ok_del1 = ok_del2 = True
if g1.get("goal_id"):
    rd = req("DELETE", f"/weekly-goals/{g1['goal_id']}")
    ok_del1 = rd.status_code == 200
if g2.get("goal_id"):
    rd = req("DELETE", f"/weekly-goals/{g2['goal_id']}")
    ok_del2 = rd.status_code == 200
log("A12.4 DELETE both goals", ok_del1 and ok_del2, f"d1={ok_del1} d2={ok_del2}")

# Cancel Pro
r = req("POST", "/subscription/cancel")
log("A12.5 Cancel Pro", r.status_code == 200, f"status={r.status_code}")

# ============== B) TRAINING TIME ANALYSIS ==============
print("\n=== B) Training Time Analysis ===")

# B1
r = req("GET", "/insights/training-time?weeks=8")
ok = r.status_code == 200
d = r.json() if ok else {}
b1_ok = False
if ok and not d.get("insufficient_data"):
    bk = d.get("buckets", [])
    days = d.get("days", [])
    heatmap = d.get("heatmap", {})
    bucket_ids = {b.get("id") for b in bk}
    bucket_keys_ok = all(all(k in b for k in ("id","label","icon","range","count","percent","avg_volume_kg","avg_duration_min")) for b in bk)
    days_ok = (len(days)==7 and all(all(k in dd for k in ("day","count","avg_volume_kg")) for dd in days))
    b1_ok = (
        d.get("weeks_analyzed")==8 and
        isinstance(d.get("total_sessions"), int) and
        d.get("tz_offset")==-3 and
        len(bk)==4 and bucket_ids=={"madrugada","manha","tarde","noite"} and
        bucket_keys_ok and days_ok and
        isinstance(heatmap, dict) and len(heatmap)==4 and
        "most_frequent_bucket" in d and "best_volume_bucket" in d and "best_day" in d and
        "peak_hour" in d and "consistency_percent" in d and "suggestion" in d
    )
elif ok and d.get("insufficient_data"):
    # Allowed if the test user has no sessions
    b1_ok = True
log("B1 GET /insights/training-time?weeks=8", b1_ok,
    f"status={r.status_code} insufficient={d.get('insufficient_data')} weeks={d.get('weeks_analyzed')} tz={d.get('tz_offset')} total={d.get('total_sessions')} buckets={len(d.get('buckets',[]))} days={len(d.get('days',[]))}")

# B2
r = req("GET", "/insights/training-time?weeks=4&tz_offset=0")
d = r.json() if r.status_code==200 else {}
b2_ok = (r.status_code==200 and (d.get("insufficient_data") or
         (d.get("weeks_analyzed")==4 and d.get("tz_offset")==0)))
log("B2 weeks=4&tz_offset=0", b2_ok,
    f"status={r.status_code} weeks={d.get('weeks_analyzed')} tz={d.get('tz_offset')}")

# B3 weeks clamp
r = req("GET", "/insights/training-time?weeks=999")
d = r.json() if r.status_code==200 else {}
b3_ok = (r.status_code==200 and (d.get("insufficient_data") or d.get("weeks_analyzed") <= 26))
log("B3 weeks=999 clamped to 26", b3_ok,
    f"status={r.status_code} weeks_analyzed={d.get('weeks_analyzed')}")

# ============== C) REGRESSION ==============
print("\n=== C) Regression ===")

r = req("GET", "/streak")
log("C1 GET /streak", r.status_code==200, f"status={r.status_code}")

r = req("GET", "/users/favorites")
ok = r.status_code == 200
favs = r.json().get("favorites", []) if ok else None
log("C2 GET /users/favorites (empty)", ok and favs == [], f"status={r.status_code} favs={favs}")

r = req("GET", "/insights/weekly-summary")
log("C3 GET /insights/weekly-summary", r.status_code==200, f"status={r.status_code}")

r = req("GET", "/auth/me")
ok = r.status_code == 200
is_pro = r.json().get("is_pro") if ok else None
log("C4 GET /auth/me (is_pro=false)", ok and is_pro is False, f"status={r.status_code} is_pro={is_pro}")

# ============== Final cleanup verification ==============
print("\n=== FINAL CLEANUP ===")
# Ensure Pro is off
r = req("GET", "/auth/me")
if r.status_code==200 and r.json().get("is_pro"):
    requests.post(f"{BASE}/subscription/cancel", headers=H, timeout=30)
# Ensure goals empty
r = requests.get(f"{BASE}/weekly-goals", headers=H, timeout=30)
remaining = r.json().get("goals", []) if r.status_code==200 else []
for g in remaining:
    requests.delete(f"{BASE}/weekly-goals/{g['goal_id']}", headers=H, timeout=30)

# Final check
r_me = requests.get(f"{BASE}/auth/me", headers=H, timeout=30)
r_g = requests.get(f"{BASE}/weekly-goals", headers=H, timeout=30)
clean_ok = (r_me.status_code==200 and r_me.json().get("is_pro") is False and
            r_g.status_code==200 and r_g.json().get("goals")==[])
log("CLEANUP final state (Free + empty goals)", clean_ok,
    f"is_pro={r_me.json().get('is_pro')} goals={len(r_g.json().get('goals',[]))}")

# Summary
print("\n=== SUMMARY ===")
passed = sum(1 for _,ok,_ in results if ok)
total = len(results)
print(f"{passed}/{total} assertions passed")
for name, ok, detail in results:
    if not ok:
        print(f"  FAIL: {name} :: {detail}")
