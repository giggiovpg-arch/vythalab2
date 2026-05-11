"""
Backend test: FitKeep new goal types (body & running) and absolute-goal behavior.
External URL + Bearer test_session_fitpulse_123.
"""

import os
import sys
import requests

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
HEADERS = {
    "Authorization": "Bearer test_session_fitpulse_123",
    "Content-Type": "application/json",
}


def assert_eq(actual, expected, label):
    if actual == expected:
        print(f"  ✓ {label}: {actual}")
    else:
        print(f"  ✗ FAIL {label}: got {actual!r}, expected {expected!r}")
        sys.exit(1)


def assert_true(cond, label, extra=""):
    if cond:
        print(f"  ✓ {label}")
    else:
        print(f"  ✗ FAIL {label} {extra}")
        sys.exit(1)


def main():
    print("=" * 70)
    print("FitKeep new goal types + absolute-goal behavior test")
    print(f"Base: {BASE}")
    print("=" * 70)

    # ---------- Pre-cleanup: delete any existing weekly_goals ----------
    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "[PRECLEAN] GET /weekly-goals")
    initial = r.json()
    for g in initial.get("goals", []) + initial.get("completed_goals", []):
        gid = g.get("goal_id")
        rd = requests.delete(f"{BASE}/weekly-goals/{gid}", headers=HEADERS, timeout=20)
        print(f"  preclean DELETE {gid} -> {rd.status_code}")

    # ---------- Test 1: GET /api/weekly-goals/types ----------
    print("\n[T1] GET /api/weekly-goals/types")
    r = requests.get(f"{BASE}/weekly-goals/types", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")
    types_resp = r.json()
    types = types_resp.get("types", [])
    assert_true(len(types) >= 19, f"types length >= 19", f"got {len(types)}")
    types_by_id = {t["id"]: t for t in types}

    expected_body_absolute = [
        "weight_target", "body_fat_target", "muscle_mass_target",
        "biceps_target", "chest_target", "shoulders_target",
        "waist_target", "thighs_target", "calves_target",
    ]
    for tid in expected_body_absolute:
        assert_true(tid in types_by_id, f"type '{tid}' present")
        t = types_by_id[tid]
        assert_eq(t.get("category"), "body", f"  {tid}.category")
        assert_eq(t.get("absolute"), True, f"  {tid}.absolute")

    assert_true("distance_total_km" in types_by_id, "type 'distance_total_km' present")
    assert_eq(types_by_id["distance_total_km"].get("category"), "running", "  distance_total_km.category")

    assert_true("best_pace_min_km" in types_by_id, "type 'best_pace_min_km' present")
    bp = types_by_id["best_pace_min_km"]
    assert_eq(bp.get("category"), "running", "  best_pace_min_km.category")
    assert_eq(bp.get("absolute"), True, "  best_pace_min_km.absolute")
    assert_eq(bp.get("lower_better"), True, "  best_pace_min_km.lower_better")

    # ---------- Test 2: POST weight_target target=75 ----------
    print("\n[T2] POST /api/weekly-goals {weight_target target=75}")
    r = requests.post(
        f"{BASE}/weekly-goals",
        headers=HEADERS,
        json={"type": "weight_target", "target": 75},
        timeout=20,
    )
    assert_eq(r.status_code, 200, "status")
    g = r.json()
    weight_goal_id = g.get("goal_id")
    assert_true(weight_goal_id and weight_goal_id.startswith("wg_"), "goal_id wg_*")
    assert_eq(g.get("completed_at"), None, "completed_at is null")
    assert_eq(g.get("type"), "weight_target", "type")

    # ---------- Test 3: GET shows it as ACTIVE (not auto-completed) ----------
    print("\n[T3] GET /api/weekly-goals (verify NOT auto-completed)")
    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")
    body = r.json()
    active = body.get("goals", [])
    completed = body.get("completed_goals", [])
    weight_in_active = next((x for x in active if x.get("goal_id") == weight_goal_id), None)
    weight_in_completed = next((x for x in completed if x.get("goal_id") == weight_goal_id), None)
    assert_true(weight_in_active is not None, "weight goal in goals (ACTIVE)")
    assert_true(weight_in_completed is None, "weight goal NOT in completed_goals")
    assert_eq(weight_in_active.get("progress"), 82.4, "progress=82.4")
    assert_eq(weight_in_active.get("lower_better"), False, "lower_better=False")
    assert_eq(weight_in_active.get("category"), "body", "category=body")

    # ---------- Test 4: POST complete -> goal moves to completed ----------
    print("\n[T4] POST /api/weekly-goals/{id}/complete (manual completion)")
    r = requests.post(f"{BASE}/weekly-goals/{weight_goal_id}/complete", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")
    cresp = r.json()
    assert_eq(cresp.get("ok"), True, "ok")
    assert_true(cresp.get("completed_at") is not None, "completed_at set")

    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=20)
    body = r.json()
    in_active = any(x.get("goal_id") == weight_goal_id for x in body.get("goals", []))
    in_completed = any(x.get("goal_id") == weight_goal_id for x in body.get("completed_goals", []))
    assert_eq(in_active, False, "weight goal removed from active")
    assert_eq(in_completed, True, "weight goal in completed_goals")

    # ---------- Test 5: DELETE completed goal ----------
    print("\n[T5] DELETE completed weight goal")
    r = requests.delete(f"{BASE}/weekly-goals/{weight_goal_id}", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")
    assert_eq(r.json().get("ok"), True, "ok")

    # ---------- Test 6: POST biceps_target target=40 ----------
    print("\n[T6] POST /api/weekly-goals {biceps_target target=40}")
    r = requests.post(
        f"{BASE}/weekly-goals",
        headers=HEADERS,
        json={"type": "biceps_target", "target": 40},
        timeout=20,
    )
    assert_eq(r.status_code, 200, "status")
    biceps_goal_id = r.json().get("goal_id")
    assert_true(biceps_goal_id and biceps_goal_id.startswith("wg_"), "goal_id wg_*")

    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=20)
    body = r.json()
    bg = next((x for x in body.get("goals", []) if x.get("goal_id") == biceps_goal_id), None)
    assert_true(bg is not None, "biceps goal active")
    print(f"     biceps progress = {bg.get('progress')}")
    assert_true(isinstance(bg.get("progress"), (int, float)), "progress is numeric")
    assert_true(bg.get("progress") >= 0, "progress >= 0")
    assert_eq(bg.get("category"), "body", "category=body")

    # ---------- Test 7: DELETE biceps ----------
    print("\n[T7] DELETE biceps goal")
    r = requests.delete(f"{BASE}/weekly-goals/{biceps_goal_id}", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")

    # ---------- Test 8: POST distance_total_km target=30 ----------
    print("\n[T8] POST /api/weekly-goals {distance_total_km target=30}")
    r = requests.post(
        f"{BASE}/weekly-goals",
        headers=HEADERS,
        json={"type": "distance_total_km", "target": 30},
        timeout=20,
    )
    assert_eq(r.status_code, 200, "status")
    dist_goal_id = r.json().get("goal_id")
    assert_true(dist_goal_id and dist_goal_id.startswith("wg_"), "goal_id wg_*")

    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=20)
    body = r.json()
    dg = next((x for x in body.get("goals", []) if x.get("goal_id") == dist_goal_id), None)
    assert_true(dg is not None, "distance goal active")
    print(f"     distance progress = {dg.get('progress')}")
    assert_true(isinstance(dg.get("progress"), (int, float)), "progress is numeric")
    assert_true(dg.get("progress") >= 0, "progress >= 0 (sum of km this week)")
    assert_eq(dg.get("category"), "running", "category=running")

    # ---------- Test 9: DELETE distance ----------
    print("\n[T9] DELETE distance goal")
    r = requests.delete(f"{BASE}/weekly-goals/{dist_goal_id}", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")

    # ---------- Test 10: POST best_pace_min_km target=5.5 ----------
    print("\n[T10] POST /api/weekly-goals {best_pace_min_km target=5.5}")
    r = requests.post(
        f"{BASE}/weekly-goals",
        headers=HEADERS,
        json={"type": "best_pace_min_km", "target": 5.5},
        timeout=20,
    )
    assert_eq(r.status_code, 200, "status")
    pace_goal_id = r.json().get("goal_id")
    assert_true(pace_goal_id and pace_goal_id.startswith("wg_"), "goal_id wg_*")

    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=20)
    body = r.json()
    pg = next((x for x in body.get("goals", []) if x.get("goal_id") == pace_goal_id), None)
    assert_true(pg is not None, "pace goal active")
    print(f"     pace progress = {pg.get('progress')}, percent = {pg.get('percent')}")
    assert_eq(pg.get("lower_better"), True, "lower_better=True")
    assert_eq(pg.get("category"), "running", "category=running")
    progress = pg.get("progress")
    percent = pg.get("percent")
    assert_true(isinstance(progress, (int, float)), "progress numeric")
    if progress == 0:
        assert_eq(percent, 0, "percent=0 when no runs")
    else:
        # Should equal min(5.5/progress, 1.0)*100 rounded to 1 decimal
        expected_pct = round(min(5.5 / progress, 1.0) * 100, 1)
        assert_eq(percent, expected_pct, f"percent computed correctly (5.5/{progress}*100)")

    # ---------- Test 11: DELETE pace ----------
    print("\n[T11] DELETE pace goal")
    r = requests.delete(f"{BASE}/weekly-goals/{pace_goal_id}", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")

    # ---------- Test 12: Final clean state ----------
    print("\n[T12] GET final state - empty")
    r = requests.get(f"{BASE}/weekly-goals", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")
    body = r.json()
    assert_eq(body.get("goals"), [], "goals empty")
    assert_eq(body.get("completed_goals"), [], "completed_goals empty")

    # ---------- Regression ----------
    print("\n[REG] GET /api/auth/me")
    r = requests.get(f"{BASE}/auth/me", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")
    me = r.json()
    assert_eq(me.get("is_pro"), False, "is_pro=false")

    print("\n[REG] GET /api/streak")
    r = requests.get(f"{BASE}/streak", headers=HEADERS, timeout=20)
    assert_eq(r.status_code, 200, "status")

    print("\n" + "=" * 70)
    print("ALL TESTS PASSED ✓")
    print("=" * 70)


if __name__ == "__main__":
    main()
