"""Smoke test for backend refactor — subscription + coach routers."""
import os
import sys
import time
import asyncio

import requests
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}

# Discover real Mongo URL + DB name from backend/.env
mongo_url = "mongodb://localhost:27017"
db_name = "test_database"
try:
    with open("/app/backend/.env", "r") as fh:
        for line in fh:
            line = line.strip()
            if line.startswith("DB_NAME"):
                db_name = line.split("=", 1)[1].strip().strip('"').strip("'")
            if line.startswith("MONGO_URL"):
                mongo_url = line.split("=", 1)[1].strip().strip('"').strip("'")
except Exception as e:
    print(f"[warn] .env read: {e}")

client = AsyncIOMotorClient(mongo_url)
db = client[db_name]

results = []
def record(name, ok, info=""):
    status = "PASS" if ok else "FAIL"
    msg = f"[{status}] {name}"
    if info:
        msg += f" — {info}"
    print(msg)
    results.append((name, ok, info))


def get(path, **kw):
    return requests.get(BASE_URL + path, headers=HEADERS, timeout=60, **kw)
def post(path, data=None, **kw):
    return requests.post(BASE_URL + path, headers=HEADERS, json=data or {}, timeout=60, **kw)
def delete(path, **kw):
    return requests.delete(BASE_URL + path, headers=HEADERS, timeout=60, **kw)


async def cleanup():
    await db.users.update_one({"user_id": USER_ID}, {"$set": {"is_pro": False, "pro_expiry_date": None}})
    await db.coach_chats.delete_many({"user_id": USER_ID})
    await db.iap_purchases.delete_many({"user_id": USER_ID})


def test_subscription_router():
    print("\n=== SUBSCRIPTION ROUTER ===")

    r = get("/profile")
    ok = r.status_code == 200
    body = r.json() if ok else {}
    needed = ["user_id", "email", "name", "streak", "level", "xp",
              "total_workouts", "total_prs", "achievements_count", "nutrition_goals"]
    missing = [k for k in needed if k not in body]
    record("GET /api/profile", ok and not missing,
           f"status={r.status_code} missing={missing}")

    r = get("/subscription/status")
    body = r.json() if r.status_code == 200 else {}
    ok = r.status_code == 200 and "is_pro" in body and body.get("is_pro") is False
    record("GET /api/subscription/status (free)", ok,
           f"status={r.status_code} body={body}")

    r = get("/ai/usage")
    body = r.json() if r.status_code == 200 else {}
    ok = r.status_code == 200 and all(k in body for k in ("count", "limit", "is_pro"))
    record("GET /api/ai/usage", ok, f"status={r.status_code} body={body}")

    r = get("/subscription/plans")
    body = r.json() if r.status_code == 200 else {}
    plans = body.get("plans", [])
    ok = r.status_code == 200 and isinstance(plans, list) and len(plans) == 2
    record("GET /api/subscription/plans", ok,
           f"status={r.status_code} n_plans={len(plans)}")

    payload = {"purchase_token": "test-token", "product_id": "fitkeep_pro_monthly", "platform": "android"}
    r = post("/subscription/validate", payload)
    body = r.json() if r.status_code == 200 else {}
    ok = (r.status_code == 200 and body.get("is_pro") is True and body.get("pro_expiry_date"))
    record("POST /api/subscription/validate", ok,
           f"status={r.status_code} is_pro={body.get('is_pro')} expiry={body.get('pro_expiry_date')}")

    r = post("/subscription/restore", {})
    body = r.json() if r.status_code == 200 else {}
    ok = r.status_code == 200 and body.get("is_pro") is True
    record("POST /api/subscription/restore (after validate)", ok,
           f"status={r.status_code} is_pro={body.get('is_pro')}")

    r = post("/subscription/cancel", {})
    body = r.json() if r.status_code == 200 else {}
    ok = r.status_code == 200 and body.get("is_pro") is False
    record("POST /api/subscription/cancel", ok,
           f"status={r.status_code} is_pro={body.get('is_pro')}")


def test_coach_router():
    print("\n=== COACH ROUTER ===")

    r = get("/ai/coach/quota")
    body = r.json() if r.status_code == 200 else {}
    needed = ("is_pro", "limit", "used", "remaining")
    ok = r.status_code == 200 and all(k in body for k in needed)
    record("GET /api/ai/coach/quota", ok, f"status={r.status_code} body={body}")

    r = get("/ai/coach/history")
    body = r.json() if r.status_code == 200 else {}
    initial_msgs = body.get("messages", [])
    ok = r.status_code == 200 and isinstance(initial_msgs, list)
    record("GET /api/ai/coach/history (initial)", ok,
           f"status={r.status_code} n={len(initial_msgs)}")

    print("    [...] Calling GPT-5.2 — may take 5-10s")
    t0 = time.time()
    r = post("/ai/coach/chat", {"message": "Como está meu progresso essa semana?"})
    elapsed = time.time() - t0
    body = r.json() if r.status_code == 200 else {}
    reply = body.get("reply", "")
    ok = r.status_code == 200 and isinstance(reply, str) and len(reply) > 10
    record("POST /api/ai/coach/chat (GPT-5.2)", ok,
           f"status={r.status_code} elapsed={elapsed:.1f}s reply_len={len(reply)} preview={reply[:120]!r}")

    r = get("/ai/coach/history")
    body = r.json() if r.status_code == 200 else {}
    msgs = body.get("messages", [])
    roles = [m.get("role") for m in msgs]
    ok = (r.status_code == 200
          and "user" in roles
          and "assistant" in roles
          and len(msgs) >= len(initial_msgs) + 2)
    record("GET /api/ai/coach/history (after chat)", ok,
           f"status={r.status_code} n={len(msgs)} last_roles={roles[-4:]}")

    r = delete("/ai/coach/history")
    body = r.json() if r.status_code == 200 else {}
    ok = (r.status_code == 200
          and isinstance(body.get("deleted"), int)
          and body.get("deleted") >= 2)
    record("DELETE /api/ai/coach/history", ok,
           f"status={r.status_code} body={body}")

    r = post("/ai/coach/chat", {"message": ""})
    ok = r.status_code == 400
    record("POST /api/ai/coach/chat (empty message) → 400", ok,
           f"status={r.status_code} body={r.text[:120]}")


def test_regression():
    print("\n=== REGRESSION ===")
    for path in ("/auth/me", "/dashboard", "/workouts", "/water"):
        r = get(path)
        record(f"GET /api{path}", r.status_code == 200, f"status={r.status_code}")


def main():
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    loop.run_until_complete(cleanup())
    try:
        test_subscription_router()
        test_coach_router()
        test_regression()
    finally:
        loop.run_until_complete(cleanup())

    print("\n=== SUMMARY ===")
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"{passed}/{total} passed")
    for n, ok, info in results:
        if not ok:
            print(f"  FAIL: {n} — {info}")
    sys.exit(0 if passed == total else 1)

if __name__ == "__main__":
    main()
