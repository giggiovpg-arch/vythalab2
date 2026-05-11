"""Backend test for /api/ai/generate-workout focus parameter.
Tests 4 cases: upper, lower, full_body, and backward compat (no focus field).
"""
import os
import json
import requests
import sys

BASE = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
H = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

LOWER_KEYWORDS = [
    "squat", "agachamento", "leg press", "lunge", "avanço", "avanco",
    "stiff", "deadlift", "terra", "romanian",
    "calf", "panturrilha", "leg curl", "cadeira", "flexora", "extensora",
    "glute", "gluteo", "glúteo", "hip thrust", "bulgaro", "búlgaro",
    "good morning", "step up", "pistol", "sumo",
]
UPPER_KEYWORDS = [
    "bench", "supino", "press", "desenvolvimento", "shoulder",
    "curl", "rosca", "row", "remada", "pulldown", "puxada",
    "pull up", "barra fixa", "chin up", "dip", "mergulho",
    "fly", "crucifixo", "peck", "lateral raise", "elevação", "elevacao",
    "tricep", "triceps", "tríceps", "bicep", "biceps", "bíceps",
    "pullover", "shrug", "encolhimento", "skullcrusher", "testa",
    "chest", "peito", "push up", "flexao", "flexão",
]

def has_keyword(name: str, kws):
    n = (name or "").lower()
    return any(k in n for k in kws)

def activate_pro():
    r = requests.post(f"{BASE}/subscription/validate",
                       headers=H,
                       json={"purchase_token": "test", "product_id": "fitkeep_pro_monthly"},
                       timeout=30)
    print(f"  [setup] /subscription/validate -> {r.status_code}")
    return r.ok

def cancel_pro():
    r = requests.post(f"{BASE}/subscription/cancel", headers=H, timeout=30)
    print(f"  [cleanup] /subscription/cancel -> {r.status_code}")
    return r.ok

def call_generate(body):
    r = requests.post(f"{BASE}/ai/generate-workout", headers=H, json=body, timeout=120)
    return r

def validate_shape(data):
    assert isinstance(data, dict), f"response not dict: {type(data)}"
    assert isinstance(data.get("name"), str) and data["name"], f"name missing/empty: {data.get('name')!r}"
    exs = data.get("exercises")
    assert isinstance(exs, list) and len(exs) > 0, f"exercises must be non-empty list: {exs!r}"
    for i, ex in enumerate(exs):
        assert isinstance(ex, dict), f"exercise[{i}] not dict"
        assert "name" in ex and isinstance(ex["name"], str), f"exercise[{i}].name bad"
        # sets/reps/weight/rest_seconds should be numeric; sometimes LLM returns ranges as string.
        for fld in ["sets", "reps"]:
            assert fld in ex, f"exercise[{i}].{fld} missing"
        # weight and rest_seconds — flexible: some LLMs may omit weight when bodyweight
        # require at least rest_seconds present
        assert "rest_seconds" in ex or "rest" in ex, f"exercise[{i}].rest_seconds missing"

def run_test(label, body, check_focus=None):
    print(f"\n=== {label} ===")
    print(f"body: {json.dumps(body)}")
    r = call_generate(body)
    print(f"HTTP {r.status_code}")
    if r.status_code != 200:
        print(f"BODY: {r.text[:600]}")
        return False
    try:
        data = r.json()
    except Exception as e:
        print(f"JSON parse fail: {e}; body={r.text[:600]}")
        return False
    try:
        validate_shape(data)
    except AssertionError as e:
        print(f"SHAPE FAIL: {e}")
        print(f"raw: {json.dumps(data)[:800]}")
        return False
    print(f"name: {data['name']}")
    ex_names = [e.get("name", "") for e in data["exercises"]]
    for n in ex_names:
        print(f"  - {n}")

    # Classify each exercise: lower keywords take precedence (e.g. "leg press", "leg curl" are LOWER)
    def classify(n):
        if has_keyword(n, LOWER_KEYWORDS):
            return "lower"
        if has_keyword(n, UPPER_KEYWORDS):
            return "upper"
        return "unknown"

    if check_focus == "upper":
        bad = [n for n in ex_names if classify(n) == "lower"]
        if bad:
            print(f"❌ UPPER focus violated; lower-body exercises found: {bad}")
            return False
        up = [n for n in ex_names if classify(n) == "upper"]
        print(f"✓ {len(up)}/{len(ex_names)} classified as upper-body (no lower-body leaks)")
    elif check_focus == "lower":
        bad = [n for n in ex_names if classify(n) == "upper"]
        if bad:
            print(f"❌ LOWER focus violated; upper-body exercises found: {bad}")
            return False
        lo = [n for n in ex_names if classify(n) == "lower"]
        print(f"✓ {len(lo)}/{len(ex_names)} classified as lower-body (no upper-body leaks)")
    elif check_focus == "full":
        up = sum(1 for n in ex_names if has_keyword(n, UPPER_KEYWORDS))
        lo = sum(1 for n in ex_names if has_keyword(n, LOWER_KEYWORDS))
        print(f"full_body: upper={up} lower={lo}")
        if up == 0 or lo == 0:
            print(f"⚠️ full_body may not be balanced: upper={up}, lower={lo}")
            # Do not fail hard; LLM may vary. Report as warning.
    return True


def main():
    print(f"BASE={BASE}")
    # Activate Pro to bypass 3/day AI limit
    if not activate_pro():
        print("Could not activate Pro; aborting")
        sys.exit(1)

    results = {}

    results["T1 upper"] = run_test(
        "TEST 1 — focus=upper",
        {"goal": "hypertrophy", "focus": "upper",
         "equipment": ["dumbbells", "barbell"],
         "duration_minutes": 45, "experience_level": "intermediate"},
        check_focus="upper",
    )

    results["T2 lower"] = run_test(
        "TEST 2 — focus=lower",
        {"goal": "hypertrophy", "focus": "lower",
         "equipment": ["barbell", "machines"],
         "duration_minutes": 45, "experience_level": "intermediate"},
        check_focus="lower",
    )

    results["T3 full_body"] = run_test(
        "TEST 3 — focus=full_body",
        {"goal": "strength", "focus": "full_body",
         "equipment": ["barbell"],
         "duration_minutes": 60, "experience_level": "intermediate"},
        check_focus="full",
    )

    results["T4 no focus"] = run_test(
        "TEST 4 — backward compat (no focus)",
        {"goal": "hypertrophy",
         "equipment": ["dumbbells"],
         "duration_minutes": 45, "experience_level": "intermediate"},
        check_focus=None,
    )

    cancel_pro()

    print("\n=== SUMMARY ===")
    passed = 0
    for k, v in results.items():
        print(f"  {k}: {'PASS' if v else 'FAIL'}")
        if v:
            passed += 1
    print(f"\n{passed}/{len(results)} tests passed")
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
