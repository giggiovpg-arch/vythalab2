"""
FitPulse new endpoint tests:
A) GET /api/progress/muscle-heatmap
B) POST /api/ai/photo-calories
C) Regression checks
"""
import asyncio
import base64
import os
import sys
from datetime import datetime, timezone

import httpx
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = "https://fitness-tracker-dev-5.preview.emergentagent.com/api"
TOKEN = "test_session_fitpulse_123"
USER_ID = "test-user-fitpulse"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "fitpulse_db")

results = []


def rec(name, ok, details=""):
    results.append((name, ok, details))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}")
    if details:
        # truncate long details
        d = details if len(details) < 1200 else details[:1200] + "...[truncated]"
        print(f"        -> {d}")


async def get_food_image_base64() -> str:
    url = "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=400"
    async with httpx.AsyncClient(timeout=30) as ac:
        r = await ac.get(url)
        r.raise_for_status()
        return base64.b64encode(r.content).decode("ascii")


async def reset_user(db):
    await db.users.update_one(
        {"user_id": USER_ID},
        {"$set": {"is_pro": False, "pro_expiry_date": None}},
    )
    await db.ai_usage.delete_many({"user_id": USER_ID})
    await db.iap_purchases.delete_many({"user_id": USER_ID})


async def set_ai_usage(db, count):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.ai_usage.update_one(
        {"user_id": USER_ID, "date": today},
        {"$set": {"count": count, "user_id": USER_ID, "date": today}},
        upsert=True,
    )


async def main():
    cli = AsyncIOMotorClient(MONGO_URL)
    db = cli[DB_NAME]
    await reset_user(db)

    async with httpx.AsyncClient(timeout=120) as ac:
        # ============= A) MUSCLE HEATMAP =============
        print("\n=== A) Muscle Heatmap ===")
        # A.1-A.4: days=7 (Free)
        r = await ac.get(f"{BASE_URL}/progress/muscle-heatmap?days=7", headers=HEADERS)
        if r.status_code != 200:
            rec("A.1 muscle-heatmap days=7 returns 200", False, f"status={r.status_code} body={r.text[:300]}")
        else:
            data = r.json()
            required = {"days", "start_date", "end_date", "intensity",
                        "total_sets", "total_volume_kg", "most_trained", "least_trained"}
            missing = required - set(data.keys())
            rec("A.1 heatmap shape (all required keys)", not missing,
                f"missing={missing}; got keys={list(data.keys())}")

            ALL_MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "forearms",
                           "abs", "obliques", "glutes", "quads", "hamstrings", "calves"]
            intensity = data.get("intensity", {})
            missing_m = [m for m in ALL_MUSCLES if m not in intensity]
            rec("A.2 intensity contains all 12 muscles", not missing_m,
                f"missing muscles: {missing_m}; intensity keys: {list(intensity.keys())}")
            in_range = all(0.0 <= v <= 1.0 for v in intensity.values())
            rec("A.2 all intensity values in [0,1]",
                in_range,
                f"intensity={intensity}")

            chest = intensity.get("chest")
            triceps = intensity.get("triceps")
            shoulders = intensity.get("shoulders")
            rec("A.3 chest intensity == 1.0 (max)",
                abs((chest or 0) - 1.0) < 1e-6,
                f"chest={chest}, triceps={triceps}, shoulders={shoulders}, intensity={intensity}")
            # Triceps and shoulders should be top after chest
            sorted_m = sorted(intensity.items(), key=lambda kv: kv[1], reverse=True)
            top3 = [m for m, _ in sorted_m[:3]]
            rec("A.3 chest/triceps/shoulders are top-3 trained muscles",
                set(top3) == {"chest", "triceps", "shoulders"},
                f"top3={top3}, full sorted={sorted_m}")

            rec("A.4 most_trained == 'chest'",
                data.get("most_trained") == "chest",
                f"most_trained={data.get('most_trained')}")

            # A.5: Free user days=30 should clamp to 7
            r2 = await ac.get(f"{BASE_URL}/progress/muscle-heatmap?days=30", headers=HEADERS)
            d2 = r2.json() if r2.status_code == 200 else {}
            rec("A.5 Free user days=30 clamped to 7",
                r2.status_code == 200 and d2.get("days") == 7,
                f"status={r2.status_code} days_in_response={d2.get('days')}")

        # A.6: After Pro, days=30 should be allowed
        # Activate Pro via subscription/validate (used for review test C as well)
        rv = await ac.post(
            f"{BASE_URL}/subscription/validate",
            headers=HEADERS,
            json={"purchase_token": "test_token_heatmap", "product_id": "fitpulse_pro_monthly"},
        )
        if rv.status_code != 200:
            rec("A.6 prereq: subscription/validate succeeds (Pro on)", False,
                f"status={rv.status_code} body={rv.text[:300]}")
        else:
            r3 = await ac.get(f"{BASE_URL}/progress/muscle-heatmap?days=30", headers=HEADERS)
            d3 = r3.json() if r3.status_code == 200 else {}
            rec("A.6 Pro user days=30 returns days=30",
                r3.status_code == 200 and d3.get("days") == 30,
                f"status={r3.status_code} days_in_response={d3.get('days')} keys={list(d3.keys())[:5]}")

        # Reset back to Free for the AI tests
        await reset_user(db)

        # ============= B) PHOTO -> CALORIES =============
        print("\n=== B) Photo -> Calories AI ===")

        # Build base64 of a real food photo
        try:
            img_b64 = await get_food_image_base64()
            print(f"  fetched food image: {len(img_b64)} bytes b64")
        except Exception as e:
            rec("B.0 fetch food photo from Unsplash", False, f"error={e}")
            img_b64 = None

        # B.2: First call (Free user, count=0) -> 200 with required fields
        if img_b64:
            r = await ac.post(
                f"{BASE_URL}/ai/photo-calories",
                headers=HEADERS,
                json={"image_base64": img_b64},
            )
            if r.status_code != 200:
                rec("B.2 photo-calories returns 200", False,
                    f"status={r.status_code} body={r.text[:500]}")
            else:
                d = r.json()
                req_fields = {"name", "description", "calories", "protein", "carbs", "fat", "confidence"}
                missing = req_fields - set(d.keys())
                rec("B.2 response has all 7 required fields",
                    not missing,
                    f"missing={missing}; got={d}")
                num_ok = all(
                    isinstance(d.get(k), int) and d.get(k) >= 0
                    for k in ["calories", "protein", "carbs", "fat"]
                )
                rec("B.2 all numeric values are int >= 0",
                    num_ok,
                    f"calories={d.get('calories')} (type {type(d.get('calories')).__name__}), "
                    f"protein={d.get('protein')}, carbs={d.get('carbs')}, fat={d.get('fat')}")
                print(f"  AI response: name='{d.get('name')}' calories={d.get('calories')} "
                      f"P={d.get('protein')} C={d.get('carbs')} F={d.get('fat')} conf={d.get('confidence')}")

        # B.3: Seed ai_usage count=3 -> next call should 403
        await set_ai_usage(db, 3)
        if img_b64:
            r = await ac.post(
                f"{BASE_URL}/ai/photo-calories",
                headers=HEADERS,
                json={"image_base64": img_b64},
            )
            ok = r.status_code == 403 and "AI_LIMIT_REACHED" in r.text
            rec("B.3 rate limit returns 403 AI_LIMIT_REACHED",
                ok, f"status={r.status_code} body={r.text[:300]}")

        # B.4: Reset usage, set is_pro=true, post same image with full count -> bypass
        await db.ai_usage.delete_many({"user_id": USER_ID})
        # Activate Pro
        rv = await ac.post(
            f"{BASE_URL}/subscription/validate",
            headers=HEADERS,
            json={"purchase_token": "test_token_pro", "product_id": "fitpulse_pro_monthly"},
        )
        if rv.status_code != 200:
            rec("B.4 prereq: activate Pro for bypass test", False, f"status={rv.status_code}")
        else:
            await set_ai_usage(db, 3)  # full count
            if img_b64:
                r = await ac.post(
                    f"{BASE_URL}/ai/photo-calories",
                    headers=HEADERS,
                    json={"image_base64": img_b64},
                )
                ok = r.status_code == 200
                rec("B.4 Pro user bypasses rate limit (count=3)",
                    ok, f"status={r.status_code} body={r.text[:300]}")

        # Reset back to Free for invalid base64 test (also reset usage)
        await reset_user(db)

        # B.5: Invalid base64 -> 502 with "AI error"
        r = await ac.post(
            f"{BASE_URL}/ai/photo-calories",
            headers=HEADERS,
            json={"image_base64": "not-valid-base64-!@#"},
        )
        ok = r.status_code == 502 and ("AI error" in r.text or "AI " in r.text)
        rec("B.5 invalid base64 returns 502 with AI error",
            ok, f"status={r.status_code} body={r.text[:300]}")

        # ============= C) REGRESSION CHECKS =============
        print("\n=== C) Regression checks ===")

        r = await ac.get(f"{BASE_URL}/dashboard", headers=HEADERS)
        rec("C.1 GET /dashboard 200",
            r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")

        r = await ac.get(f"{BASE_URL}/runs", headers=HEADERS)
        if r.status_code == 200:
            arr = r.json()
            count = len(arr) if isinstance(arr, list) else 0
            rec("C.2 GET /runs 200",
                True, f"runs returned: {count} (review expected 8)")
            if count != 8:
                rec("C.2b /runs returns 8 seeded runs", False,
                    f"expected 8, got {count}")
            else:
                rec("C.2b /runs returns 8 seeded runs", True)
        else:
            rec("C.2 GET /runs 200", False, f"status={r.status_code} body={r.text[:200]}")

        r = await ac.get(f"{BASE_URL}/subscription/plans")
        rec("C.3 GET /subscription/plans 200",
            r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")

        r = await ac.post(
            f"{BASE_URL}/subscription/validate",
            headers=HEADERS,
            json={"purchase_token": "test_token_regression", "product_id": "fitpulse_pro_monthly"},
        )
        rec("C.4 POST /subscription/validate 200",
            r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")

        r = await ac.post(f"{BASE_URL}/subscription/cancel", headers=HEADERS)
        rec("C.5 POST /subscription/cancel 200",
            r.status_code == 200, f"status={r.status_code} body={r.text[:200]}")

    # CLEANUP: Ensure user is back to Free + ai_usage cleared
    await reset_user(db)
    # Verify cleanup
    u = await db.users.find_one({"user_id": USER_ID}, {"_id": 0})
    aiu = await db.ai_usage.count_documents({"user_id": USER_ID})
    print(f"\nCLEANUP: is_pro={u.get('is_pro')} pro_expiry={u.get('pro_expiry_date')} ai_usage_records={aiu}")

    # Summary
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    passed = sum(1 for _, ok, _ in results if ok)
    failed = sum(1 for _, ok, _ in results if not ok)
    for name, ok, details in results:
        marker = "PASS" if ok else "FAIL"
        print(f"  [{marker}] {name}")
    print(f"\nTotal: {passed}/{len(results)} passed, {failed} failed.")
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    asyncio.run(main())
