"""
Backend tests for PR Detector (FREE) and Plateau Detector (PRO_ONLY) endpoints.
"""
import os
import sys
import requests
from datetime import datetime, timezone, timedelta
from pymongo import MongoClient

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HDR = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

# Direct mongo for seeding/cleanup
mc = MongoClient("mongodb://localhost:27017")
db = mc["fitpulse_db"]

results = []
def record(name, ok, detail=""):
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}: {detail}")
    results.append((name, ok, detail))


def ensure_free():
    r = requests.post(f"{BASE}/subscription/cancel", headers=HDR)
    return r.status_code in (200, 201)


def ensure_pro():
    r = requests.post(f"{BASE}/subscription/validate", headers=HDR,
                      json={"purchase_token": "test", "product_id": "fitkeep_pro_monthly"})
    return r.status_code == 200 and r.json().get("is_pro") is True


def main():
    # ---- Pre-test snapshot ----
    pre_supino = db.personal_records.find_one(
        {"user_id": USER_ID, "exercise_name": "Supino Reto"}, {"_id": 0}
    )
    print(f"Pre-test Supino Reto PR: {pre_supino}")

    # Ensure FREE
    assert ensure_free(), "Could not set free"

    # ---- 1. FREE GET /api/prs ----
    r = requests.get(f"{BASE}/prs", headers=HDR)
    ok = r.status_code == 200 and isinstance(r.json(), list) and len(r.json()) >= 1
    record("1. FREE GET /api/prs returns array with >=1 entry", ok,
           f"status={r.status_code} len={len(r.json()) if r.status_code==200 else '?'}")
    prs_initial = r.json() if r.status_code == 200 else []
    supino_pre = next((p for p in prs_initial if p.get("exercise_name") == "Supino Reto"), None)
    print(f"  Supino Reto pre = {supino_pre}")

    # ---- 2. FREE GET /api/prs/recent?days=30 ----
    r = requests.get(f"{BASE}/prs/recent?days=30", headers=HDR)
    ok = r.status_code == 200 and isinstance(r.json(), list)
    record("2. FREE GET /api/prs/recent?days=30 returns array", ok,
           f"status={r.status_code} len={len(r.json()) if r.status_code==200 else '?'}")

    # ---- 3. FREE GET /api/insights/plateaus -> 403 PRO_ONLY ----
    r = requests.get(f"{BASE}/insights/plateaus", headers=HDR)
    ok = r.status_code == 403 and r.json().get("detail") == "PRO_ONLY"
    record("3. FREE GET /api/insights/plateaus -> 403 PRO_ONLY", ok,
           f"status={r.status_code} body={r.text[:120]}")

    # ---- 4. PR DETECTION on POST ----
    prev_supino_weight = (supino_pre or {}).get("weight", 0)
    body = {
        "workout_id": "wk_peito001",
        "workout_name": "Peito & Tríceps",
        "exercises": [{
            "exercise_name": "Supino Reto",
            "sets": [{"set_number": 1, "reps": 6, "weight": 100, "completed": True, "rpe": 8}]
        }],
        "total_volume": 600,
        "duration_minutes": 20
    }
    r = requests.post(f"{BASE}/workout-sessions", headers=HDR, json=body)
    sess1 = None
    if r.status_code == 200:
        sess1 = r.json()
        prs_hit = sess1.get("prs_hit", [])
        ok = (len(prs_hit) == 1 and
              prs_hit[0]["exercise_name"] == "Supino Reto" and
              prs_hit[0]["type"] == "weight" and
              prs_hit[0]["new_value"] == 100 and
              prs_hit[0]["previous_value"] == prev_supino_weight and
              prs_hit[0]["reps"] == 6)
        record("4. POST workout-session detects WEIGHT PR (Supino 100kg×6)", ok,
               f"prs_hit={prs_hit} expected prev={prev_supino_weight}")
    else:
        record("4. POST workout-session detects WEIGHT PR", False,
               f"status={r.status_code} body={r.text[:200]}")

    sess1_id = sess1.get("session_id") if sess1 else None

    # ---- 5. GET /api/prs after step 4 ----
    r = requests.get(f"{BASE}/prs", headers=HDR)
    if r.status_code == 200:
        prs_after = r.json()
        sup = next((p for p in prs_after if p.get("exercise_name") == "Supino Reto"), None)
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        # e1rm = 100 * (1 + 6/30) = 100 * 1.2 = 120.0
        ok = (sup is not None and
              sup.get("weight") == 100 and
              sup.get("weight_reps") == 6 and
              sup.get("weight_date") == today and
              abs(sup.get("e1rm", 0) - 120.0) < 0.05)
        record("5. PR record updated: weight=100, reps=6, date=today, e1rm=120", ok,
               f"sup={sup}")
    else:
        record("5. GET /api/prs after PR", False, f"status={r.status_code}")

    # ---- 6. GET /api/prs/recent?days=7 ----
    r = requests.get(f"{BASE}/prs/recent?days=7", headers=HDR)
    if r.status_code == 200:
        recent = r.json()
        match = [p for p in recent if p.get("session_id") == sess1_id and
                 p.get("exercise_name") == "Supino Reto" and p.get("type") == "weight"]
        ok = len(match) == 1 and match[0]["new_value"] == 100
        record("6. GET /api/prs/recent?days=7 contains the new PR", ok,
               f"match={match}")
    else:
        record("6. GET /api/prs/recent?days=7", False, f"status={r.status_code}")

    # ---- 7. NO PR scenario ----
    body2 = {
        "workout_id": "wk_peito001",
        "workout_name": "Peito & Tríceps",
        "exercises": [{
            "exercise_name": "Supino Reto",
            "sets": [{"set_number": 1, "reps": 8, "weight": 50, "completed": True, "rpe": 6}]
        }],
        "total_volume": 400,
        "duration_minutes": 15
    }
    r = requests.post(f"{BASE}/workout-sessions", headers=HDR, json=body2)
    sess2_id = None
    if r.status_code == 200:
        s2 = r.json()
        sess2_id = s2.get("session_id")
        prs_hit2 = s2.get("prs_hit", [])
        ok = (not prs_hit2) or len(prs_hit2) == 0
        record("7. NO PR for lower weight (50kg<100kg) -> prs_hit empty/absent", ok,
               f"prs_hit={prs_hit2}")
    else:
        record("7. NO PR scenario POST", False, f"status={r.status_code}")

    # ---- 8. PRO Plateau detection ----
    assert ensure_pro(), "Could not activate Pro"

    # Insert 3 sessions for Rosca Direta. Use recent dates within last 4 weeks.
    now = datetime.now(timezone.utc)
    seed_session_ids = ["ws_test1", "ws_test2", "ws_test3"]
    # Clean any old test sessions first
    db.workout_sessions.delete_many({"session_id": {"$in": seed_session_ids}})

    dates_iso = []
    for i, sid in enumerate(seed_session_ids):
        dt = now - timedelta(days=(20 - i*7))  # 20, 13, 6 days ago
        date_str = dt.strftime("%Y-%m-%d")
        created_at = dt.isoformat()
        dates_iso.append(created_at)
        doc = {
            "session_id": sid,
            "user_id": USER_ID,
            "workout_name": "Test",
            "workout_id": "test",
            "exercises": [{
                "exercise_name": "Rosca Direta",
                "sets": [
                    {"set_number": 1, "weight": 20, "reps": 12, "completed": True, "rpe": 8},
                    {"set_number": 2, "weight": 20, "reps": 12, "completed": True, "rpe": 8},
                ],
            }],
            "date": date_str,
            "created_at": created_at,
            "total_volume": 480,
            "duration_minutes": 15,
        }
        db.workout_sessions.insert_one(doc)

    r = requests.get(f"{BASE}/insights/plateaus?weeks=8", headers=HDR)
    if r.status_code == 200:
        body = r.json()
        plateaus = body.get("plateaus", [])
        weeks = body.get("weeks_analyzed")
        rosca = next((p for p in plateaus if p.get("exercise_name", "").lower() == "rosca direta"), None)
        ok = (rosca is not None and
              rosca.get("severity") == "light" and
              rosca.get("sessions_stuck") == 3 and
              rosca.get("suggestion_type") == "small_increase" and
              ("1.25" in rosca.get("suggestion", "") or "1 rep" in rosca.get("suggestion", "")) and
              weeks == 8)
        record("8. PRO plateau detection: Rosca Direta light/3/small_increase", ok,
               f"rosca={rosca} weeks={weeks}")
    else:
        record("8. PRO plateau detection", False, f"status={r.status_code} body={r.text[:200]}")

    # ---- 9. CLEANUP ----
    cleanup_errors = []
    # Delete seed sessions
    res = db.workout_sessions.delete_many({"session_id": {"$in": seed_session_ids}})
    print(f"  Deleted {res.deleted_count} seed plateau sessions")
    # Delete sessions from step 4 and 7
    extra_ids = [x for x in [sess1_id, sess2_id] if x]
    if extra_ids:
        res = db.workout_sessions.delete_many({"session_id": {"$in": extra_ids}})
        print(f"  Deleted {res.deleted_count} step4/7 sessions")
    # Reset Supino Reto PR to original (weight=80, no other fields)
    if pre_supino:
        # Keep just original fields
        reset_doc = {k: v for k, v in pre_supino.items()}
        db.personal_records.update_one(
            {"user_id": USER_ID, "exercise_name": "Supino Reto"},
            {"$set": reset_doc,
             "$unset": {"e1rm": "", "weight_reps": "", "weight_date": "", "e1rm_date": ""}}
        )
        # Restore original fields if they existed
        if "weight" in pre_supino:
            db.personal_records.update_one(
                {"user_id": USER_ID, "exercise_name": "Supino Reto"},
                {"$set": {"weight": pre_supino["weight"]}}
            )
    else:
        # Just unset and reset weight to 80
        db.personal_records.update_one(
            {"user_id": USER_ID, "exercise_name": "Supino Reto"},
            {"$set": {"weight": 80},
             "$unset": {"e1rm": "", "weight_reps": "", "weight_date": "", "e1rm_date": ""}}
        )
    after_reset = db.personal_records.find_one(
        {"user_id": USER_ID, "exercise_name": "Supino Reto"}, {"_id": 0}
    )
    print(f"  After reset Supino Reto PR: {after_reset}")
    # Cancel Pro
    ensure_free()
    record("9. CLEANUP completed", True, "")

    # Summary
    print("\n=== SUMMARY ===")
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"{passed}/{total} passed")
    for name, ok, detail in results:
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
