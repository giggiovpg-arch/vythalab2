from fastapi import FastAPI, APIRouter, HTTPException, Request, Response
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid
import httpx
from datetime import datetime, timezone, timedelta

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ===== MODELS =====
# Pydantic models extracted to models.py for modularity
from models import (
    UserOut, WorkoutExercise, WorkoutCreate, WorkoutOut,
    WorkoutSessionSet, WorkoutSessionExercise, WorkoutSessionCreate,
    MealItem, MealCreate, NutritionGoals,
    AIWorkoutRequest, AIRecipeRequest,
)
from achievements_catalog import ACHIEVEMENTS, CATEGORIES

# ===== AUTH HELPERS =====

async def get_current_user(request: Request) -> dict:
    session_token = request.cookies.get("session_token")
    if not session_token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            session_token = auth_header[7:]
    if not session_token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    session = await db.user_sessions.find_one({"session_token": session_token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    expires_at = session["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user

# ===== AUTH ROUTES =====

@api_router.post("/auth/session")
async def exchange_session(request: Request, response: Response):
    body = await request.json()
    session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id required")
    async with httpx.AsyncClient() as http_client:
        resp = await http_client.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id}
        )
    if resp.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid session_id")
    data = resp.json()
    email = data["email"]
    name = data["name"]
    picture = data.get("picture", "")
    session_token = data["session_token"]
    existing_user = await db.users.find_one({"email": email}, {"_id": 0})
    if existing_user:
        user_id = existing_user["user_id"]
        await db.users.update_one({"email": email}, {"$set": {"name": name, "picture": picture}})
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "nutrition_goals": {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70},
            "streak": 0,
            "level": 1,
            "xp": 0,
            "achievements": []
        })
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc)
    })
    response.set_cookie(
        key="session_token", value=session_token,
        path="/", httponly=True, secure=True, samesite="none",
        max_age=7*24*60*60
    )
    return {"user_id": user_id, "email": email, "name": name, "picture": picture, "session_token": session_token}

@api_router.get("/auth/me")
async def get_me(request: Request):
    user = await get_current_user(request)
    return UserOut(**user)

@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    session_token = request.cookies.get("session_token")
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    response.delete_cookie(key="session_token", path="/")
    return {"message": "Logged out"}

@api_router.delete("/auth/delete-account")
async def delete_account(request: Request):
    """
    Permanently delete the current user account and ALL associated data.
    Required for LGPD/GDPR compliance and Google Play "Account deletion" requirement.
    """
    user = await get_current_user(request)
    user_id = user["user_id"]

    # Cascade-delete every collection that holds user data
    collections_to_purge = [
        db.workouts,
        db.workout_sessions,
        db.run_sessions,
        db.meals,
        db.body_measurements,
        db.water_intake,
        db.supplements,
        db.supplement_log,
        db.personal_records,
        db.schedules,
        db.custom_reminders,
        db.notification_prefs,
        db.ai_usage,
        db.iap_purchases,
        db.user_sessions,
    ]
    deletion_summary = {}
    for col in collections_to_purge:
        try:
            res = await col.delete_many({"user_id": user_id})
            deletion_summary[col.name] = res.deleted_count
        except Exception as e:
            logger.error(f"Failed to delete from {col.name} for user {user_id}: {e}")
            deletion_summary[col.name] = -1

    # Finally delete the user document itself
    try:
        await db.users.delete_one({"user_id": user_id})
        deletion_summary["users"] = 1
    except Exception as e:
        logger.error(f"Failed to delete user {user_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete account")

    logger.info(f"Account deleted for user {user_id}: {deletion_summary}")
    return {"message": "Account deleted successfully", "deleted": deletion_summary}

@api_router.patch("/auth/onboarding")
async def complete_onboarding(request: Request):
    """Save onboarding data and mark user as onboarded."""
    user = await get_current_user(request)
    body = await request.json()
    update_fields = {"has_onboarded": True, "onboarded_at": datetime.now(timezone.utc).isoformat()}
    for k in ["primary_goal", "training_frequency", "experience_level", "weight_kg", "height_cm", "age", "sex", "body_fat"]:
        if k in body and body[k] is not None:
            update_fields[k] = body[k]
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": update_fields})
    return {"ok": True, "saved": update_fields}

# ===== AI RECIPE GENERATOR (PRO) =====

@api_router.post("/ai/recipe")
async def generate_recipe(data: AIRecipeRequest, request: Request):
    """Generate a recipe with full nutrition breakdown via GPT-5.2. PRO ONLY."""
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        raise HTTPException(status_code=403, detail="PRO_ONLY")
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI module not available: {e}")
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="EMERGENT_LLM_KEY missing")
    chat = LlmChat(
        api_key=api_key,
        session_id=f"recipe-{user['user_id']}-{uuid.uuid4().hex[:6]}",
        system_message="You are a Brazilian nutrition expert. Generate concise, practical recipes in Portuguese (pt-BR) with realistic macros."
    ).with_model("openai", "gpt-5.2")
    target = ""
    if data.target_calories:
        target += f"~{int(data.target_calories)} kcal totais. "
    if data.target_protein:
        target += f"~{int(data.target_protein)}g de proteína. "
    pref = f"Restrições/preferências: {data.dietary_preferences}. " if data.dietary_preferences else ""
    prompt = f"""Crie uma receita brasileira simples usando estes ingredientes: {', '.join(data.ingredients)}.
{target}{pref}

Responda APENAS com JSON válido neste formato exato (sem texto extra, sem markdown):
{{"name": "Nome da Receita", "prep_time_min": 15, "servings": 2, "ingredients": [{{"item": "Frango grelhado", "amount": "300g"}}], "instructions": ["Passo 1...", "Passo 2..."], "totals_per_serving": {{"calories": 450, "protein": 38, "carbs": 30, "fat": 12}}}}"""
    try:
        resp = await chat.send_message(UserMessage(text=prompt))
        text = resp.strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:].strip()
        import json as _json
        data_out = _json.loads(text)
        return data_out
    except Exception as e:
        logger.error(f"Recipe generation failed: {e}")
        raise HTTPException(status_code=500, detail=f"Recipe generation failed: {e}")

# ===== MEAL PLANNER (PRO) =====

@api_router.get("/meal-plans")
async def get_meal_plans(request: Request):
    user = await get_current_user(request)
    plans = await db.meal_plans.find({"user_id": user["user_id"]}, {"_id": 0}).sort("week_start", -1).limit(10).to_list(10)
    return plans

@api_router.post("/meal-plans")
async def create_meal_plan(request: Request):
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        raise HTTPException(status_code=403, detail="PRO_ONLY")
    body = await request.json()
    plan = {
        "plan_id": f"mp_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "week_start": body.get("week_start"),
        "name": body.get("name", "Plano Semanal"),
        "days": body.get("days", []),  # [{date, meals: [{type, items: [{name, calories, ...}]}]}]
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.meal_plans.insert_one(plan)
    plan.pop("_id", None)
    return plan

@api_router.delete("/meal-plans/{plan_id}")
async def delete_meal_plan(plan_id: str, request: Request):
    user = await get_current_user(request)
    res = await db.meal_plans.delete_one({"plan_id": plan_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Plan not found")
    return {"ok": True}

@api_router.get("/meal-plans/{plan_id}/shopping-list")
async def get_shopping_list(plan_id: str, request: Request):
    """Aggregate all unique meal items across the week into a shopping list."""
    user = await get_current_user(request)
    plan = await db.meal_plans.find_one({"plan_id": plan_id, "user_id": user["user_id"]}, {"_id": 0})
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    counter = {}
    for day in plan.get("days", []):
        for meal in day.get("meals", []):
            for item in meal.get("items", []):
                name = item.get("name", "").strip()
                if not name:
                    continue
                counter[name] = counter.get(name, 0) + 1
    items = [{"name": k, "count": v} for k, v in sorted(counter.items(), key=lambda x: -x[1])]
    return {"plan_id": plan_id, "items": items, "total": len(items)}


# ===== FIXED WEEKLY MEAL PLANNER (single doc per user) =====

DEFAULT_PLANNER_PLAN = {str(d): {"breakfast": [], "snack": [], "lunch": [], "dinner": [], "pre_workout": [], "post_workout": []} for d in range(7)}

@api_router.get("/meal-planner")
async def get_meal_planner(request: Request):
    """Get the user's persistent fixed-weekly meal planner."""
    user = await get_current_user(request)
    doc = await db.meal_planner.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        return {"user_id": user["user_id"], "plan": DEFAULT_PLANNER_PLAN, "updated_at": None}
    # Backfill missing meal types for backward-compat
    plan = doc.get("plan") or {}
    for d in range(7):
        day = plan.setdefault(str(d), {})
        for mt in ["breakfast", "snack", "lunch", "dinner", "pre_workout", "post_workout"]:
            day.setdefault(mt, [])
    doc["plan"] = plan
    return doc

class PlannerSlotItem(BaseModel):
    slot_id: str
    name: str
    recipe_id: Optional[str] = None
    calories: float = 0
    protein: float = 0
    carbs: float = 0
    fat: float = 0
    serving: Optional[str] = "1 porção"

class PlannerUpdateRequest(BaseModel):
    plan: dict  # {"0": {"breakfast": [{slot_id,name,...}], ...}, ...}

@api_router.put("/meal-planner")
async def update_meal_planner(data: PlannerUpdateRequest, request: Request):
    user = await get_current_user(request)
    plan = data.plan or {}
    # Sanitize: only allow expected day keys (0-6) and slot keys
    valid_slots = {"breakfast", "snack", "lunch", "dinner", "pre_workout", "post_workout"}
    sanitized: dict = {}
    for d in range(7):
        day_in = plan.get(str(d), {}) or {}
        sanitized[str(d)] = {k: (day_in.get(k) or []) for k in valid_slots}
    await db.meal_planner.update_one(
        {"user_id": user["user_id"]},
        {"$set": {
            "user_id": user["user_id"],
            "plan": sanitized,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )
    return {"ok": True, "plan": sanitized}

class PlannerLogRequest(BaseModel):
    slot_id: str
    name: str
    meal_type: str  # breakfast/snack/lunch/dinner/pre_workout/post_workout
    calories: float = 0
    protein: float = 0
    carbs: float = 0
    fat: float = 0
    serving: Optional[str] = "1 porção"
    recipe_id: Optional[str] = None
    date: Optional[str] = None

@api_router.post("/meal-planner/log")
async def log_planner_slot(data: PlannerLogRequest, request: Request):
    """Log a planner slot to today's meals. Creates a meal entry that counts toward daily totals."""
    user = await get_current_user(request)
    date = data.date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    # Map non-standard meal types to standard ones for compat with existing 'meal_type' field
    meal_type_map = {"pre_workout": "pre_workout", "post_workout": "post_workout"}
    meal_type = meal_type_map.get(data.meal_type, data.meal_type)
    meal = {
        "meal_id": f"ml_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "meal_type": meal_type,
        "type": meal_type,
        "date": date,
        "items": [{
            "name": data.name,
            "calories": data.calories,
            "protein": data.protein,
            "carbs": data.carbs,
            "fat": data.fat,
            "serving": data.serving or "1 porção",
            "from_recipe": data.recipe_id,
            "from_planner_slot": data.slot_id,
        }],
        "total_calories": data.calories,
        "total_protein": data.protein,
        "total_carbs": data.carbs,
        "total_fat": data.fat,
        "from_planner_slot": data.slot_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.meals.insert_one(meal)
    meal.pop("_id", None)
    return meal

@api_router.get("/meal-planner/logged-today")
async def get_planner_logged_today(request: Request, date: Optional[str] = None):
    """Returns map { slot_id: meal_id } of today's planner-derived meals (so checkboxes persist)."""
    user = await get_current_user(request)
    date = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    cur = db.meals.find({"user_id": user["user_id"], "date": date, "from_planner_slot": {"$exists": True}}, {"_id": 0, "from_planner_slot": 1, "meal_id": 1})
    items = await cur.to_list(200)
    return {sl: m for sl, m in [(it.get("from_planner_slot"), it.get("meal_id")) for it in items] if sl and m}


# ===== FREQUENT / RECENT MEALS =====

@api_router.get("/meals/frequent")
async def get_frequent_meals(request: Request, limit: int = 10):
    """Top N most frequently logged meal items in the last 30 days."""
    user = await get_current_user(request)
    since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    pipeline = [
        {"$match": {"user_id": user["user_id"], "created_at": {"$gte": since}}},
        {"$unwind": "$items"},
        {"$group": {
            "_id": "$items.name",
            "count": {"$sum": 1},
            "last_calories": {"$last": "$items.calories"},
            "last_protein": {"$last": "$items.protein"},
            "last_carbs": {"$last": "$items.carbs"},
            "last_fat": {"$last": "$items.fat"},
        }},
        {"$sort": {"count": -1}},
        {"$limit": limit},
    ]
    results = await db.meals.aggregate(pipeline).to_list(limit)
    return [
        {
            "name": r["_id"],
            "count": r["count"],
            "calories": r.get("last_calories", 0),
            "protein": r.get("last_protein", 0),
            "carbs": r.get("last_carbs", 0),
            "fat": r.get("last_fat", 0),
        }
        for r in results if r["_id"]
    ]

@api_router.get("/meals/yesterday")
async def get_yesterday_meals(request: Request):
    """Yesterday's meals — for the 'Repeat yesterday' feature."""
    user = await get_current_user(request)
    yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    meals = await db.meals.find(
        {"user_id": user["user_id"], "date": yesterday},
        {"_id": 0}
    ).to_list(20)
    return meals

# ===== STREAK (A.1) =====

@api_router.get("/streak")
async def get_streak(request: Request):
    """Calculate current consecutive-day workout streak + best streak."""
    user = await get_current_user(request)
    sessions = await db.workout_sessions.find(
        {"user_id": user["user_id"]}, {"_id": 0, "started_at": 1, "created_at": 1}
    ).to_list(500)
    # Collect distinct workout dates (UTC)
    dates = set()
    for s in sessions:
        ts = s.get("started_at") or s.get("created_at")
        if not ts:
            continue
        try:
            d = datetime.fromisoformat(ts.replace("Z", "+00:00")).date()
            dates.add(d)
        except Exception:
            pass
    if not dates:
        return {"current_streak": 0, "best_streak": user.get("best_streak", 0), "trained_today": False, "last_7_days": [False] * 7}
    sorted_dates = sorted(dates, reverse=True)
    today = datetime.now(timezone.utc).date()
    yesterday = today - timedelta(days=1)
    # Current streak: starts from today (or yesterday if today not done yet)
    current = 0
    cursor = today if today in dates else (yesterday if yesterday in dates else None)
    if cursor:
        while cursor in dates:
            current += 1
            cursor = cursor - timedelta(days=1)
    # Best streak (all-time)
    best = 0
    run = 0
    sd = sorted(dates)
    prev = None
    for d in sd:
        if prev is None or (d - prev).days == 1:
            run += 1
        else:
            run = 1
        best = max(best, run)
        prev = d
    # Persist best
    if best > user.get("best_streak", 0):
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"best_streak": best}})
    # Last 7 days array (Mon-most-recent first → past 7 days)
    last_7 = []
    for i in range(6, -1, -1):
        last_7.append((today - timedelta(days=i)) in dates)
    return {
        "current_streak": current,
        "best_streak": max(best, user.get("best_streak", 0)),
        "trained_today": today in dates,
        "last_7_days": last_7,
    }

# ===== WEEKLY SUMMARY (A.2) =====

@api_router.get("/insights/weekly-summary")
async def get_weekly_summary(request: Request):
    """Auto-generated weekly recap with workouts, volume, nutrition, PRs."""
    user = await get_current_user(request)
    now = datetime.now(timezone.utc)
    # Current week (Mon-Sun)
    monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    sunday = monday + timedelta(days=7)
    prev_monday = monday - timedelta(days=7)
    prev_sunday = monday

    async def stats_for(start, end):
        sessions = await db.workout_sessions.find({
            "user_id": user["user_id"],
            "$or": [
                {"started_at": {"$gte": start.isoformat(), "$lt": end.isoformat()}},
                {"created_at": {"$gte": start.isoformat(), "$lt": end.isoformat()}},
            ],
        }, {"_id": 0}).to_list(50)
        total_volume = sum(s.get("total_volume", 0) for s in sessions)
        meals = await db.meals.find({
            "user_id": user["user_id"],
            "date": {"$gte": start.date().isoformat(), "$lt": end.date().isoformat()},
        }, {"_id": 0}).to_list(200)
        # Aggregate macros
        kcal = prot = carb = fat = 0.0
        days_logged = set()
        for m in meals:
            for it in m.get("items", []):
                kcal += it.get("calories", 0)
                prot += it.get("protein", 0)
                carb += it.get("carbs", 0)
                fat += it.get("fat", 0)
            if m.get("date"):
                days_logged.add(m["date"])
        n = max(len(days_logged), 1)
        return {
            "workouts": len(sessions),
            "total_volume_kg": round(total_volume, 1),
            "avg_kcal": round(kcal / n, 0),
            "avg_protein": round(prot / n, 1),
            "avg_carbs": round(carb / n, 1),
            "avg_fat": round(fat / n, 1),
            "days_logged_food": len(days_logged),
        }

    cur = await stats_for(monday, sunday)
    prev = await stats_for(prev_monday, prev_sunday)

    # Recent PRs from this week
    prs = await db.personal_records.find({
        "user_id": user["user_id"],
        "date": {"$gte": monday.isoformat()},
    }, {"_id": 0}).sort("date", -1).limit(5).to_list(5)

    def delta_pct(a, b):
        if not b:
            return 0
        return round((a - b) / b * 100, 0)

    return {
        "week_start": monday.date().isoformat(),
        "week_end": (sunday - timedelta(days=1)).date().isoformat(),
        "current": cur,
        "previous": prev,
        "deltas": {
            "workouts": cur["workouts"] - prev["workouts"],
            "volume_pct": delta_pct(cur["total_volume_kg"], prev["total_volume_kg"]),
            "kcal_pct": delta_pct(cur["avg_kcal"], prev["avg_kcal"]),
            "protein_pct": delta_pct(cur["avg_protein"], prev["avg_protein"]),
        },
        "top_prs": prs[:3],
        "total_prs": len(prs),
    }

# ===== FAVORITE EXERCISES (A.3) =====

@api_router.get("/users/favorites")
async def get_favorite_exercises(request: Request):
    user = await get_current_user(request)
    return {"favorites": user.get("favorite_exercises", []), "recents": user.get("recent_exercises", [])}

@api_router.post("/users/favorites/toggle")
async def toggle_favorite(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    name = body.get("exercise_name", "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="exercise_name required")
    favs = user.get("favorite_exercises", [])
    if name in favs:
        favs.remove(name)
        added = False
    else:
        favs.append(name)
        added = True
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"favorite_exercises": favs}})
    return {"favorite": added, "favorites": favs}

# ===== TDEE AUTO-RECALC (F.1, PRO) =====

@api_router.get("/insights/tdee-recalc")
async def tdee_recalc(request: Request):
    """Recalculate TDEE based on actual weight changes vs calorie intake (last 4 weeks)."""
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        raise HTTPException(status_code=403, detail="PRO_ONLY")
    now = datetime.now(timezone.utc)
    four_weeks_ago = now - timedelta(days=28)
    measurements = await db.body_measurements.find({
        "user_id": user["user_id"],
        "date": {"$gte": four_weeks_ago.date().isoformat()},
    }, {"_id": 0}).sort("date", 1).to_list(60)
    # Filter only docs that have a usable weight value (schema field is `weight`, but support `weight_kg` for legacy)
    measurements = [m for m in measurements if (m.get("weight") is not None or m.get("weight_kg") is not None)]
    if len(measurements) < 2:
        return {"insufficient_data": True, "reason": "Adicione pelo menos 2 pesagens nos últimos 28 dias.", "weighings_count": len(measurements)}
    meals = await db.meals.find({
        "user_id": user["user_id"],
        "date": {"$gte": four_weeks_ago.date().isoformat()},
    }, {"_id": 0}).to_list(500)
    days_kcal: Dict[str, float] = {}
    for m in meals:
        d = m.get("date")
        if not d:
            continue
        for it in m.get("items", []):
            days_kcal[d] = days_kcal.get(d, 0) + it.get("calories", 0)
    if not days_kcal:
        return {"insufficient_data": True, "reason": "Registre suas refeições por mais alguns dias.", "logged_days": 0}
    avg_kcal = sum(days_kcal.values()) / len(days_kcal)
    first_w = measurements[0].get("weight") if measurements[0].get("weight") is not None else measurements[0].get("weight_kg")
    last_w = measurements[-1].get("weight") if measurements[-1].get("weight") is not None else measurements[-1].get("weight_kg")
    days_span = max((datetime.fromisoformat(measurements[-1]["date"]).date() - datetime.fromisoformat(measurements[0]["date"]).date()).days, 1)
    weight_delta_kg = last_w - first_w
    weekly_delta = weight_delta_kg / days_span * 7
    # Energy: 7700 kcal ≈ 1kg of body fat (rough approximation)
    actual_tdee = avg_kcal - (weight_delta_kg * 7700 / days_span)
    actual_tdee = round(actual_tdee, 0)
    # Current goal
    current_goal = user.get("nutrition_goals", {}).get("calories", 2000)
    primary_goal = user.get("primary_goal", "maintenance")
    if primary_goal == "weight_loss":
        suggested_goal = max(int(actual_tdee - 400), 1200)
    elif primary_goal == "hypertrophy":
        suggested_goal = int(actual_tdee + 250)
    else:
        suggested_goal = int(actual_tdee)
    return {
        "actual_tdee": actual_tdee,
        "previous_tdee_estimate": round(current_goal / 0.8 if primary_goal == "weight_loss" else current_goal, 0),
        "avg_kcal_consumed": round(avg_kcal, 0),
        "weight_change_kg": round(weight_delta_kg, 2),
        "weekly_delta_kg": round(weekly_delta, 2),
        "days_span": days_span,
        "weighings_count": len(measurements),
        "current_goal": current_goal,
        "suggested_goal": suggested_goal,
        "suggested_protein_g": round(last_w * 2, 0),
        "suggested_fat_g": round(suggested_goal * 0.25 / 9, 0),
        "suggested_carbs_g": round((suggested_goal - last_w * 2 * 4 - (suggested_goal * 0.25)) / 4, 0),
        "primary_goal": primary_goal,
    }

# ===== MACROS AI COACH (F.2, PRO) =====

@api_router.get("/insights/macros-coach")
async def macros_coach(request: Request):
    """Weekly AI nutrition coach analysis powered by GPT-5.2."""
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        raise HTTPException(status_code=403, detail="PRO_ONLY")
    now = datetime.now(timezone.utc)
    week_ago = now - timedelta(days=7)
    meals = await db.meals.find({
        "user_id": user["user_id"],
        "date": {"$gte": week_ago.date().isoformat()},
    }, {"_id": 0}).to_list(200)
    if len(meals) < 5:
        return {"insufficient_data": True, "reason": "Registre refeições por pelo menos 5 dias na última semana."}
    days: Dict[str, Dict[str, float]] = {}
    for m in meals:
        d = m.get("date", "")
        if d not in days:
            days[d] = {"kcal": 0, "p": 0, "c": 0, "f": 0}
        for it in m.get("items", []):
            days[d]["kcal"] += it.get("calories", 0)
            days[d]["p"] += it.get("protein", 0)
            days[d]["c"] += it.get("carbs", 0)
            days[d]["f"] += it.get("fat", 0)
    n = len(days)
    avg_kcal = sum(d["kcal"] for d in days.values()) / n
    avg_p = sum(d["p"] for d in days.values()) / n
    avg_c = sum(d["c"] for d in days.values()) / n
    avg_f = sum(d["f"] for d in days.values()) / n
    goals = user.get("nutrition_goals", {})
    target_kcal = goals.get("calories", 2000)
    target_p = goals.get("protein", 150)
    primary = user.get("primary_goal", "hypertrophy")
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI module not available: {e}")
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="EMERGENT_LLM_KEY missing")
    chat = LlmChat(
        api_key=api_key,
        session_id=f"macros-coach-{user['user_id']}-{uuid.uuid4().hex[:6]}",
        system_message="Você é um nutricionista esportivo brasileiro. Analise dados nutricionais e dê insights curtos, acionáveis e específicos em português."
    ).with_model("openai", "gpt-5.2")
    prompt = f"""Analise a última semana ({n} dias logados) deste usuário com objetivo de {primary}:

Médias diárias: {round(avg_kcal)} kcal, {round(avg_p)}g proteína, {round(avg_c)}g carb, {round(avg_f)}g gordura.
Metas: {round(target_kcal)} kcal, {round(target_p)}g proteína.

Responda APENAS com JSON válido (sem markdown):
{{"summary": "1-2 frases personalizadas e motivacionais", "insights": [{{"severity": "good|warn|bad", "icon": "💧", "title": "Título curto", "description": "Descrição com 1 frase"}}], "action_plan": ["Ação 1 concreta", "Ação 2", "Ação 3"]}}

Inclua 3-4 insights cobrindo: aderência calórica, proteína, padrões problemáticos."""
    try:
        resp = await chat.send_message(UserMessage(text=prompt))
        text = resp.strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:].strip()
        import json as _json
        ai_data = _json.loads(text)
        return {
            "week_stats": {
                "avg_kcal": round(avg_kcal, 0),
                "avg_protein": round(avg_p, 1),
                "avg_carbs": round(avg_c, 1),
                "avg_fat": round(avg_f, 1),
                "days_logged": n,
                "target_kcal": target_kcal,
                "target_protein": target_p,
            },
            **ai_data,
        }
    except Exception as e:
        logger.error(f"Macros coach failed: {e}")
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {e}")

# ===== WEEKLY GOALS (Free: 1 active max | Pro: unlimited) =====

GOAL_TYPES_INFO = {
    "workouts_count": {"label": "Treinos", "unit": "treinos", "default": 4, "icon": "🏋️", "category": "training"},
    "volume_kg": {"label": "Volume Total", "unit": "kg", "default": 10000, "icon": "📊", "category": "training"},
    "water_cups_avg": {"label": "Média de Água/dia", "unit": "copos", "default": 7, "icon": "💧", "category": "nutrition"},
    "kcal_avg": {"label": "Média Kcal/dia", "unit": "kcal", "default": 2000, "icon": "🍎", "category": "nutrition"},
    "protein_avg": {"label": "Média Proteína/dia", "unit": "g", "default": 150, "icon": "🥩", "category": "nutrition"},
    "cardio_minutes": {"label": "Minutos de Cardio", "unit": "min", "default": 60, "icon": "🏃", "category": "running"},
    "new_prs": {"label": "Novos Recordes (PRs)", "unit": "PRs", "default": 1, "icon": "🏆", "category": "training"},
    "streak_days": {"label": "Dias Seguidos", "unit": "dias", "default": 7, "icon": "🔥", "category": "training"},
    # Body composition (target = absolute value to reach)
    "weight_target": {"label": "Atingir Peso", "unit": "kg", "default": 75, "icon": "⚖️", "category": "body", "absolute": True},
    "body_fat_target": {"label": "Atingir % Gordura", "unit": "%", "default": 15, "icon": "💪", "category": "body", "absolute": True},
    "muscle_mass_target": {"label": "Atingir Massa Muscular", "unit": "kg", "default": 40, "icon": "🦾", "category": "body", "absolute": True},
    # Muscle measurements (cm)
    "biceps_target": {"label": "Atingir Bíceps", "unit": "cm", "default": 40, "icon": "💪", "category": "body", "absolute": True},
    "chest_target": {"label": "Atingir Peito", "unit": "cm", "default": 105, "icon": "🫁", "category": "body", "absolute": True},
    "shoulders_target": {"label": "Atingir Ombros", "unit": "cm", "default": 120, "icon": "🦴", "category": "body", "absolute": True},
    "waist_target": {"label": "Atingir Cintura", "unit": "cm", "default": 80, "icon": "📏", "category": "body", "absolute": True},
    "thighs_target": {"label": "Atingir Coxas", "unit": "cm", "default": 65, "icon": "🦵", "category": "body", "absolute": True},
    "calves_target": {"label": "Atingir Panturrilha", "unit": "cm", "default": 40, "icon": "🦶", "category": "body", "absolute": True},
    # Running performance
    "distance_total_km": {"label": "Distância Total", "unit": "km", "default": 30, "icon": "🏃", "category": "running"},
    "best_pace_min_km": {"label": "Pace (atingir min/km)", "unit": "min/km", "default": 5.5, "icon": "⏱️", "category": "running", "absolute": True, "lower_better": True},
}


def _current_week_bounds() -> tuple[str, str]:
    """Return (week_start_iso, week_end_iso) where week starts Monday in UTC."""
    today = datetime.now(timezone.utc).date()
    monday = today - timedelta(days=today.weekday())
    sunday = monday + timedelta(days=6)
    return monday.isoformat(), sunday.isoformat()


async def _compute_goal_progress(user_id: str, goal_type: str, week_start: str, week_end: str) -> float:
    """Compute current progress for a weekly goal."""
    start_dt = datetime.fromisoformat(week_start).replace(tzinfo=timezone.utc)
    end_dt = (datetime.fromisoformat(week_end) + timedelta(days=1)).replace(tzinfo=timezone.utc)
    if goal_type == "workouts_count":
        return float(await db.workout_sessions.count_documents({
            "user_id": user_id,
            "created_at": {"$gte": start_dt.isoformat(), "$lt": end_dt.isoformat()},
        }))
    if goal_type == "volume_kg":
        cursor = db.workout_sessions.find({
            "user_id": user_id,
            "created_at": {"$gte": start_dt.isoformat(), "$lt": end_dt.isoformat()},
        })
        total = 0.0
        async for s in cursor:
            total += float(s.get("total_volume", 0) or 0)
        return round(total, 1)
    if goal_type == "cardio_minutes":
        cursor = db.run_sessions.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        })
        total = 0.0
        async for r in cursor:
            total += float(r.get("duration_minutes", 0) or 0)
        return round(total, 1)
    if goal_type == "new_prs":
        return float(await db.personal_records.count_documents({
            "user_id": user_id,
            "created_at": {"$gte": start_dt.isoformat(), "$lt": end_dt.isoformat()},
        }))
    if goal_type == "water_cups_avg":
        days = []
        async for w in db.water_intake.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        }):
            days.append(int(w.get("cups", 0) or 0))
        return round(sum(days) / len(days), 1) if days else 0.0
    if goal_type in ("kcal_avg", "protein_avg"):
        meals_cursor = db.meals.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        })
        days_map: Dict[str, float] = {}
        field = "calories" if goal_type == "kcal_avg" else "protein"
        async for m in meals_cursor:
            d = m.get("date", "")
            for it in m.get("items", []):
                days_map[d] = days_map.get(d, 0) + float(it.get(field, 0) or 0)
        return round(sum(days_map.values()) / len(days_map), 1) if days_map else 0.0
    if goal_type == "streak_days":
        # Reuse streak logic: count consecutive recent training days
        sessions = await db.workout_sessions.find(
            {"user_id": user_id}, {"date": 1, "_id": 0}
        ).sort("date", -1).to_list(60)
        if not sessions:
            return 0.0
        dates = sorted({s["date"] for s in sessions if s.get("date")}, reverse=True)
        today = datetime.now(timezone.utc).date()
        streak = 0
        cursor_date = today
        # Allow today missing (counted from yesterday)
        if dates[0] != today.isoformat():
            cursor_date = today - timedelta(days=1)
        for d in dates:
            if d == cursor_date.isoformat():
                streak += 1
                cursor_date -= timedelta(days=1)
            elif d < cursor_date.isoformat():
                break
        return float(streak)
    # Body composition (use latest measurement)
    if goal_type in ("weight_target", "body_fat_target", "muscle_mass_target",
                     "biceps_target", "chest_target", "shoulders_target",
                     "waist_target", "thighs_target", "calves_target"):
        field_map = {
            "weight_target": "weight",
            "body_fat_target": "body_fat",
            "muscle_mass_target": "muscle_mass",
            "biceps_target": "biceps",
            "chest_target": "chest",
            "shoulders_target": "shoulders",
            "waist_target": "waist",
            "thighs_target": "thighs",
            "calves_target": "calves",
        }
        field = field_map[goal_type]
        latest = await db.body_measurements.find_one(
            {"user_id": user_id, field: {"$gt": 0}},
            {"_id": 0},
            sort=[("date", -1)],
        )
        if not latest:
            return 0.0
        return float(latest.get(field, 0) or 0)
    # Running performance
    if goal_type == "distance_total_km":
        cursor = db.run_sessions.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        })
        total = 0.0
        async for r in cursor:
            total += float(r.get("distance_km", 0) or 0)
        return round(total, 2)
    if goal_type == "best_pace_min_km":
        # Best (lowest) pace across runs in user's history
        cursor = db.run_sessions.find({"user_id": user_id})
        best_pace = None
        async for r in cursor:
            pace_str = r.get("avg_pace") or ""
            try:
                if ":" in pace_str:
                    parts = pace_str.split(":")
                    pace = float(parts[0]) + float(parts[1]) / 60
                else:
                    pace = float(pace_str)
                if pace > 0 and (best_pace is None or pace < best_pace):
                    best_pace = pace
            except Exception:
                pass
        return round(best_pace, 2) if best_pace is not None else 0.0
    return 0.0


@api_router.get("/weekly-goals/types")
async def list_goal_types(request: Request):
    """Public list of available goal types."""
    await get_current_user(request)
    return {"types": [{"id": k, **v} for k, v in GOAL_TYPES_INFO.items()]}


@api_router.get("/weekly-goals")
async def list_weekly_goals(request: Request):
    """List all goals (active + completed) with computed progress.
    Active goals: completed_at is None. Auto-mark complete when progress hits target.
    """
    user = await get_current_user(request)
    week_start, week_end = _current_week_bounds()
    raw = await db.weekly_goals.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)

    active = []
    completed = []
    for g in raw:
        info = GOAL_TYPES_INFO.get(g["type"], {})
        target = float(g.get("target", 0) or 0)
        # Display label: use custom name if present, else type label
        display_label = g.get("name") or info.get("label", g["type"])
        is_custom = g.get("type") == "custom" or not info
        # If goal already concluded, just hydrate metadata
        if g.get("completed_at"):
            stored_progress = float(g.get("final_progress", target))
            completed.append({
                **g,
                "progress": stored_progress,
                "percent": 100.0,
                "completed": True,
                "label": display_label,
                "unit": info.get("unit", "") if not is_custom else "",
                "icon": info.get("icon", "🎯"),
                "is_custom": is_custom,
            })
            continue
        # Custom (text-only) goals: no progress computation, no auto-complete
        if is_custom:
            active.append({
                **g,
                "progress": 0,
                "percent": 0,
                "completed": False,
                "label": display_label,
                "unit": "",
                "icon": "🎯",
                "is_custom": True,
            })
            continue
        # Active goal: compute live progress
        progress = await _compute_goal_progress(user["user_id"], g["type"], g["week_start"], g["week_end"])
        # For "lower_better" goals (e.g. pace), progress is reaching <= target
        lower_better = bool(info.get("lower_better"))
        # "absolute" goals (body composition, single-value targets) should NOT auto-complete
        # because the user defines whether they're cutting/bulking and knows when satisfied.
        absolute_goal = bool(info.get("absolute"))
        if lower_better:
            # If user has not run yet (progress=0), pct=0. Else compare.
            if progress > 0:
                pct = min(target / progress, 1.0) if progress > 0 else 0.0
                hit_target = progress <= target
            else:
                pct = 0.0
                hit_target = False
        else:
            pct = min(progress / target, 1.0) if target > 0 else 0.0
            hit_target = progress >= target and target > 0
        # Auto-complete on hitting target (skip for absolute body goals)
        if hit_target and not absolute_goal:
            now_iso = datetime.now(timezone.utc).isoformat()
            await db.weekly_goals.update_one(
                {"goal_id": g["goal_id"]},
                {"$set": {"completed_at": now_iso, "final_progress": progress}},
            )
            g["completed_at"] = now_iso
            completed.append({
                **g,
                "progress": progress,
                "percent": 100.0,
                "completed": True,
                "auto_completed": True,
                "label": display_label,
                "unit": info.get("unit", ""),
                "icon": info.get("icon", "🎯"),
                "category": info.get("category", "training"),
                "lower_better": lower_better,
                "is_custom": False,
            })
        else:
            active.append({
                **g,
                "progress": progress,
                "percent": round(pct * 100, 1),
                "completed": False,
                "label": display_label,
                "unit": info.get("unit", ""),
                "icon": info.get("icon", "🎯"),
                "category": info.get("category", "training"),
                "lower_better": lower_better,
                "is_custom": False,
            })

    return {
        "week_start": week_start,
        "week_end": week_end,
        "goals": active,
        "completed_goals": completed,
        "limit": 999 if user.get("is_pro") else 1,
        "is_pro": bool(user.get("is_pro")),
    }


@api_router.post("/weekly-goals")
async def create_weekly_goal(request: Request):
    """Create a goal. Free users limited to 1 ACTIVE (non-completed) goal.
    Goals persist until manually completed or deleted.
    Simplified format: just a `name` (text). Backwards-compatible with type/target.
    """
    user = await get_current_user(request)
    body = await request.json()
    # New simplified format: just name
    name = (body.get("name") or "").strip()
    goal_type = body.get("type")
    target = body.get("target")
    # Validate: either name OR type+target
    if not name and goal_type not in GOAL_TYPES_INFO:
        raise HTTPException(status_code=400, detail="Forneça um nome para a meta")
    target_num = 0.0
    if goal_type and goal_type in GOAL_TYPES_INFO:
        try:
            target_num = float(target or 0)
        except (TypeError, ValueError):
            target_num = 0.0
    week_start, week_end = _current_week_bounds()
    # Free limit: 1 ACTIVE goal
    if not user.get("is_pro"):
        active_count = await db.weekly_goals.count_documents({
            "user_id": user["user_id"],
            "completed_at": None,
        })
        if active_count >= 1:
            raise HTTPException(status_code=403, detail="WEEKLY_GOAL_LIMIT_REACHED")
    goal = {
        "goal_id": f"wg_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "type": goal_type or "custom",
        "name": name or (GOAL_TYPES_INFO.get(goal_type, {}).get("label", "Meta")),
        "target": target_num,
        "week_start": week_start,
        "week_end": week_end,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": None,
    }
    await db.weekly_goals.insert_one(goal)
    goal.pop("_id", None)
    return goal


@api_router.post("/weekly-goals/{goal_id}/complete")
async def complete_weekly_goal(goal_id: str, request: Request):
    """Manually mark a goal as complete (move to Concluídas)."""
    user = await get_current_user(request)
    goal = await db.weekly_goals.find_one({"goal_id": goal_id, "user_id": user["user_id"]})
    if not goal:
        raise HTTPException(status_code=404, detail="Meta não encontrada")
    if goal.get("completed_at"):
        return {"ok": True, "already_completed": True}
    progress = await _compute_goal_progress(user["user_id"], goal["type"], goal["week_start"], goal["week_end"])
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.weekly_goals.update_one(
        {"goal_id": goal_id},
        {"$set": {"completed_at": now_iso, "final_progress": progress}},
    )
    return {"ok": True, "completed_at": now_iso, "final_progress": progress}


@api_router.delete("/weekly-goals/{goal_id}")
async def delete_weekly_goal(goal_id: str, request: Request):
    user = await get_current_user(request)
    res = await db.weekly_goals.delete_one({"goal_id": goal_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Meta não encontrada")
    return {"ok": True}


@api_router.patch("/weekly-goals/{goal_id}")
async def update_weekly_goal(goal_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    update = {}
    if "target" in body:
        try:
            t = float(body["target"])
            if t <= 0:
                raise ValueError()
            update["target"] = t
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Target inválido")
    if not update:
        raise HTTPException(status_code=400, detail="Nada para atualizar")
    res = await db.weekly_goals.update_one({"goal_id": goal_id, "user_id": user["user_id"]}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Meta não encontrada")
    return {"ok": True}


# ===== MY RECIPES (Minhas Receitas) =====
# User-saved meals with macros, for quick logging or planner integration

@api_router.get("/recipes")
async def list_my_recipes(request: Request):
    user = await get_current_user(request)
    recipes = await db.user_recipes.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return {
        "recipes": recipes,
        "limit": 999 if user.get("is_pro") else 3,
        "is_pro": bool(user.get("is_pro")),
        "count": len(recipes),
    }


@api_router.post("/recipes")
async def create_my_recipe(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    name = (body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Nome obrigatório")
    # Free limit: 3 recipes
    if not user.get("is_pro"):
        existing = await db.user_recipes.count_documents({"user_id": user["user_id"]})
        if existing >= 3:
            raise HTTPException(status_code=403, detail="RECIPE_LIMIT_REACHED")
    try:
        calories = float(body.get("calories", 0) or 0)
        protein = float(body.get("protein", 0) or 0)
        carbs = float(body.get("carbs", 0) or 0)
        fat = float(body.get("fat", 0) or 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Macros devem ser numéricos")
    if calories < 0 or protein < 0 or carbs < 0 or fat < 0:
        raise HTTPException(status_code=400, detail="Macros não podem ser negativos")
    serving = (body.get("serving") or "1 porção").strip()
    notes = (body.get("notes") or "").strip()
    recipe = {
        "recipe_id": f"r_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "name": name,
        "calories": round(calories, 1),
        "protein": round(protein, 1),
        "carbs": round(carbs, 1),
        "fat": round(fat, 1),
        "serving": serving,
        "notes": notes,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.user_recipes.insert_one(recipe)
    recipe.pop("_id", None)
    return recipe


@api_router.patch("/recipes/{recipe_id}")
async def update_my_recipe(recipe_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    update: Dict[str, Any] = {}
    for k in ("name", "serving", "notes"):
        if k in body:
            update[k] = (body.get(k) or "").strip()
    for k in ("calories", "protein", "carbs", "fat"):
        if k in body:
            try:
                update[k] = round(float(body[k]), 1)
            except (TypeError, ValueError):
                raise HTTPException(status_code=400, detail=f"{k} deve ser número")
    if not update:
        raise HTTPException(status_code=400, detail="Nada para atualizar")
    res = await db.user_recipes.update_one({"recipe_id": recipe_id, "user_id": user["user_id"]}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Receita não encontrada")
    return {"ok": True}


@api_router.delete("/recipes/{recipe_id}")
async def delete_my_recipe(recipe_id: str, request: Request):
    user = await get_current_user(request)
    res = await db.user_recipes.delete_one({"recipe_id": recipe_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Receita não encontrada")
    return {"ok": True}


@api_router.post("/recipes/{recipe_id}/log")
async def log_recipe_as_meal(recipe_id: str, request: Request):
    """Quick-add a saved recipe as a meal entry for today (or any date)."""
    user = await get_current_user(request)
    recipe = await db.user_recipes.find_one({"recipe_id": recipe_id, "user_id": user["user_id"]})
    if not recipe:
        raise HTTPException(status_code=404, detail="Receita não encontrada")
    body_raw = await request.body()
    body = await request.json() if body_raw else {}
    meal_type = body.get("meal_type") or "lunch"
    date = body.get("date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        qty = float(body.get("quantity", 1) or 1)
    except (TypeError, ValueError):
        qty = 1.0
    item_calories = round(recipe["calories"] * qty, 1)
    item_protein = round(recipe["protein"] * qty, 1)
    item_carbs = round(recipe["carbs"] * qty, 1)
    item_fat = round(recipe["fat"] * qty, 1)
    meal = {
        "meal_id": f"ml_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "meal_type": meal_type,
        "type": meal_type,  # backwards-compat
        "date": date,
        "items": [{
            "name": recipe["name"],
            "calories": item_calories,
            "protein": item_protein,
            "carbs": item_carbs,
            "fat": item_fat,
            "from_recipe": recipe["recipe_id"],
            "quantity": qty,
            "serving": recipe.get("serving", "1 porção"),
        }],
        # Top-level totals so /nutrition/daily and /dashboard count them
        "total_calories": item_calories,
        "total_protein": item_protein,
        "total_carbs": item_carbs,
        "total_fat": item_fat,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.meals.insert_one(meal)
    meal.pop("_id", None)
    return meal



# ===== TRAINING TIME ANALYSIS (Análise de horário de treino) =====

@api_router.get("/insights/training-time")
async def training_time_analysis(request: Request, weeks: int = 8, tz_offset: int = -3):
    """Analyze when user trains best.
    Buckets: madrugada (0-4), manhã (5-11), tarde (12-17), noite (18-22), late_night (23).
    Returns per-bucket frequency, avg volume, best day, suggestion.
    Default tz_offset=-3 (Brasília). Caller can override.
    """
    user = await get_current_user(request)
    weeks = max(1, min(weeks, 26))
    since = datetime.now(timezone.utc) - timedelta(weeks=weeks)
    sessions = await db.workout_sessions.find({
        "user_id": user["user_id"],
        "created_at": {"$gte": since.isoformat()},
    }, {"_id": 0}).sort("created_at", 1).to_list(500)
    if not sessions:
        return {"insufficient_data": True, "reason": "Conclua pelo menos 1 treino para ver análises de horário."}

    def bucket_for_hour(h: int) -> str:
        if 0 <= h <= 4:
            return "madrugada"
        if 5 <= h <= 11:
            return "manha"
        if 12 <= h <= 17:
            return "tarde"
        if 18 <= h <= 22:
            return "noite"
        return "madrugada"  # 23

    BUCKET_LABELS = {
        "madrugada": {"label": "Madrugada", "icon": "🌙", "range": "23h–04h"},
        "manha": {"label": "Manhã", "icon": "🌅", "range": "05h–11h"},
        "tarde": {"label": "Tarde", "icon": "☀️", "range": "12h–17h"},
        "noite": {"label": "Noite", "icon": "🌃", "range": "18h–22h"},
    }
    DAY_LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]

    bucket_stats: Dict[str, Dict[str, Any]] = {b: {"count": 0, "volume_total": 0.0, "duration_total": 0.0} for b in BUCKET_LABELS}
    day_stats: Dict[int, Dict[str, Any]] = {i: {"count": 0, "volume_total": 0.0} for i in range(7)}
    heatmap: Dict[str, Dict[str, int]] = {b: {d: 0 for d in DAY_LABELS} for b in BUCKET_LABELS}
    hour_counts: Dict[int, int] = {h: 0 for h in range(24)}
    weeks_with_session: set = set()

    for s in sessions:
        try:
            ts = datetime.fromisoformat(s["created_at"].replace("Z", "+00:00"))
        except Exception:
            continue
        local = ts + timedelta(hours=tz_offset)
        h_local = local.hour
        weekday = local.weekday()
        bucket = bucket_for_hour(h_local)
        vol = float(s.get("total_volume", 0) or 0)
        dur = float(s.get("duration_minutes", 0) or 0)
        bucket_stats[bucket]["count"] += 1
        bucket_stats[bucket]["volume_total"] += vol
        bucket_stats[bucket]["duration_total"] += dur
        day_stats[weekday]["count"] += 1
        day_stats[weekday]["volume_total"] += vol
        heatmap[bucket][DAY_LABELS[weekday]] += 1
        hour_counts[h_local] += 1
        # Year-week tuple
        iso_y, iso_w, _ = local.isocalendar()
        weeks_with_session.add((iso_y, iso_w))

    total_sessions = len(sessions)

    # Compute averages
    bucket_summary = []
    for b, info in BUCKET_LABELS.items():
        st = bucket_stats[b]
        avg_vol = round(st["volume_total"] / st["count"], 1) if st["count"] else 0
        avg_dur = round(st["duration_total"] / st["count"], 1) if st["count"] else 0
        bucket_summary.append({
            "id": b,
            **info,
            "count": st["count"],
            "percent": round(st["count"] / total_sessions * 100, 1) if total_sessions else 0,
            "avg_volume_kg": avg_vol,
            "avg_duration_min": avg_dur,
        })

    # Most frequent bucket and best volume bucket
    most_frequent = max(bucket_summary, key=lambda x: x["count"])
    best_volume = max(bucket_summary, key=lambda x: x["avg_volume_kg"])

    # Most frequent hour
    most_hour = max(hour_counts.items(), key=lambda kv: kv[1])
    peak_hour = most_hour[0] if most_hour[1] > 0 else None

    # Day distribution
    day_summary = []
    for i, name in enumerate(DAY_LABELS):
        d = day_stats[i]
        avg_vol = round(d["volume_total"] / d["count"], 1) if d["count"] else 0
        day_summary.append({
            "day": name,
            "count": d["count"],
            "avg_volume_kg": avg_vol,
        })
    best_day = max(day_summary, key=lambda x: x["count"])

    # Consistency: % of weeks where user trained at preferred bucket
    weeks_count = max(len(weeks_with_session), 1)
    weeks_with_preferred = set()
    for s in sessions:
        try:
            ts = datetime.fromisoformat(s["created_at"].replace("Z", "+00:00"))
            local = ts + timedelta(hours=tz_offset)
            if bucket_for_hour(local.hour) == most_frequent["id"]:
                iso_y, iso_w, _ = local.isocalendar()
                weeks_with_preferred.add((iso_y, iso_w))
        except Exception:
            pass
    consistency = round(len(weeks_with_preferred) / weeks_count * 100, 1)

    # Suggestion text
    suggestion = (
        f"Você treina {most_frequent['percent']}% das vezes pela {most_frequent['label'].lower()} "
        f"({most_frequent['range']}). Sua melhor performance acontece pela {best_volume['label'].lower()} "
        f"com volume médio de {best_volume['avg_volume_kg']}kg por sessão."
    )
    if best_volume["id"] != most_frequent["id"]:
        suggestion += f" Considere mudar mais treinos para o período da {best_volume['label'].lower()} para maximizar performance."

    return {
        "insufficient_data": False,
        "weeks_analyzed": weeks,
        "total_sessions": total_sessions,
        "tz_offset": tz_offset,
        "buckets": bucket_summary,
        "days": day_summary,
        "heatmap": heatmap,  # {bucket: {day: count}}
        "most_frequent_bucket": most_frequent,
        "best_volume_bucket": best_volume,
        "best_day": best_day,
        "peak_hour": peak_hour,
        "consistency_percent": consistency,
        "suggestion": suggestion,
    }



# ===== WORKOUT ROUTES =====

@api_router.get("/workouts")
async def get_workouts(request: Request):
    user = await get_current_user(request)
    workouts = await db.workouts.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(100)
    return workouts

@api_router.post("/workouts")
async def create_workout(data: WorkoutCreate, request: Request):
    user = await get_current_user(request)
    # Free users limited to 3 saved workouts
    if not user.get("is_pro", False):
        existing_count = await db.workouts.count_documents({"user_id": user["user_id"]})
        if existing_count >= 3:
            raise HTTPException(status_code=403, detail="WORKOUT_LIMIT_REACHED")
    workout = {
        "workout_id": f"wk_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "name": data.name,
        "exercises": [e.dict() for e in data.exercises],
        "day_of_week": data.day_of_week,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.workouts.insert_one(workout)
    workout.pop("_id", None)
    return workout

@api_router.delete("/workouts/{workout_id}")
async def delete_workout(workout_id: str, request: Request):
    user = await get_current_user(request)
    result = await db.workouts.delete_one({"workout_id": workout_id, "user_id": user["user_id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Workout not found")
    return {"message": "Deleted"}

@api_router.put("/workouts/{workout_id}")
async def update_workout(workout_id: str, data: WorkoutCreate, request: Request):
    """Edit an existing workout (name, exercises, sets/reps/weight)."""
    user = await get_current_user(request)
    existing = await db.workouts.find_one(
        {"workout_id": workout_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Workout not found")
    update_doc = {
        "name": data.name,
        "exercises": [e.dict() for e in data.exercises],
        "day_of_week": data.day_of_week,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.workouts.update_one(
        {"workout_id": workout_id, "user_id": user["user_id"]},
        {"$set": update_doc},
    )
    updated = await db.workouts.find_one(
        {"workout_id": workout_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    return updated

@api_router.post("/workout-sessions")
async def create_workout_session(data: WorkoutSessionCreate, request: Request):
    user = await get_current_user(request)
    session = {
        "session_id": f"ws_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "workout_id": data.workout_id,
        "workout_name": data.workout_name,
        "exercises": [e.dict() for e in data.exercises],
        "total_volume": data.total_volume,
        "duration_minutes": data.duration_minutes,
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.workout_sessions.insert_one(session)
    session.pop("_id", None)
    # ===== PR DETECTION (FREE feature) =====
    # Detect PRs in: max weight, e1RM (Epley), and best reps@weight.
    prs_hit: List[Dict[str, Any]] = []
    for ex in data.exercises:
        completed_sets = [s for s in ex.sets if s.completed]
        if not completed_sets:
            continue
        # Compute top set + best e1RM in this session
        top_set = max(completed_sets, key=lambda s: s.weight)
        max_weight = top_set.weight
        best_e1rm = max(s.weight * (1 + s.reps / 30) for s in completed_sets)
        best_e1rm_round = round(best_e1rm, 1)
        existing_pr = await db.personal_records.find_one(
            {"user_id": user["user_id"], "exercise_name": ex.exercise_name}, {"_id": 0}
        )
        prev_weight = (existing_pr or {}).get("weight", 0)
        prev_e1rm = (existing_pr or {}).get("e1rm", 0)
        new_pr_doc: Dict[str, Any] = {**(existing_pr or {})}
        new_pr_doc["user_id"] = user["user_id"]
        new_pr_doc["exercise_name"] = ex.exercise_name
        date_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        # Weight PR
        if max_weight > prev_weight:
            new_pr_doc["weight"] = max_weight
            new_pr_doc["weight_reps"] = top_set.reps
            new_pr_doc["weight_date"] = date_str
            prs_hit.append({
                "exercise_name": ex.exercise_name,
                "type": "weight",
                "new_value": max_weight,
                "previous_value": prev_weight,
                "reps": top_set.reps,
            })
        # e1RM PR
        if best_e1rm_round > prev_e1rm:
            new_pr_doc["e1rm"] = best_e1rm_round
            new_pr_doc["e1rm_date"] = date_str
            if max_weight <= prev_weight:
                # Only emit e1RM PR celebration if weight PR didn't already
                prs_hit.append({
                    "exercise_name": ex.exercise_name,
                    "type": "e1rm",
                    "new_value": best_e1rm_round,
                    "previous_value": prev_e1rm,
                    "reps": top_set.reps,
                })
        if new_pr_doc.keys() - {"user_id", "exercise_name"}:
            await db.personal_records.update_one(
                {"user_id": user["user_id"], "exercise_name": ex.exercise_name},
                {"$set": new_pr_doc},
                upsert=True,
            )
    # Persist prs_hit on the session for later display
    if prs_hit:
        await db.workout_sessions.update_one(
            {"session_id": session["session_id"]}, {"$set": {"prs_hit": prs_hit}}
        )
        session["prs_hit"] = prs_hit
    # Update streak and XP
    await update_streak_and_xp(user["user_id"])
    return session

@api_router.get("/workout-sessions")
async def get_workout_sessions(request: Request, limit: int = 20):
    user = await get_current_user(request)
    sessions = await db.workout_sessions.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    return sessions

@api_router.get("/workout-sessions/previous/{workout_id}")
async def get_previous_session(workout_id: str, request: Request):
    user = await get_current_user(request)
    session = await db.workout_sessions.find_one(
        {"user_id": user["user_id"], "workout_id": workout_id},
        {"_id": 0},
        sort=[("created_at", -1)]
    )
    return session or {}

@api_router.get("/workout-sessions/{session_id}")
async def get_workout_session(session_id: str, request: Request):
    """Detail of a single completed workout session for History summary card."""
    user = await get_current_user(request)
    s = await db.workout_sessions.find_one(
        {"session_id": session_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")
    # Compute summary stats
    total_sets = 0
    completed_sets = 0
    exercises_summary = []
    for ex in s.get("exercises", []):
        sets = ex.get("sets", [])
        comp = [st for st in sets if st.get("completed")]
        total_sets += len(sets)
        completed_sets += len(comp)
        max_w = max((st.get("weight", 0) for st in comp), default=0)
        top_reps = max((st.get("reps", 0) for st in comp), default=0)
        ex_volume = sum(st.get("weight", 0) * st.get("reps", 0) for st in comp)
        exercises_summary.append({
            "exercise_name": ex.get("exercise_name"),
            "sets_completed": len(comp),
            "sets_total": len(sets),
            "max_weight": max_w,
            "top_reps": top_reps,
            "volume": round(ex_volume, 1),
        })
    return {
        **s,
        "summary": {
            "total_sets": total_sets,
            "completed_sets": completed_sets,
            "exercises": exercises_summary,
        },
    }

@api_router.get("/exercise-history/{exercise_name}")
async def get_exercise_history(exercise_name: str, request: Request, limit: int = 20):
    user = await get_current_user(request)
    sessions = await db.workout_sessions.find(
        {"user_id": user["user_id"], "exercises.exercise_name": exercise_name},
        {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    history = []
    for s in sessions:
        for ex in s.get("exercises", []):
            if ex["exercise_name"] == exercise_name:
                completed_sets = [st for st in ex.get("sets", []) if st.get("completed")]
                if completed_sets:
                    max_weight = max(st.get("weight", 0) for st in completed_sets)
                    total_volume = sum(st.get("weight", 0) * st.get("reps", 0) for st in completed_sets)
                    best_set = max(completed_sets, key=lambda st: st.get("weight", 0))
                    history.append({
                        "date": s.get("date", ""),
                        "sets": len(completed_sets),
                        "max_weight": max_weight,
                        "total_volume": total_volume,
                        "best_set": f"{best_set.get('reps', 0)}x{best_set.get('weight', 0)}kg",
                    })
                break
    return history

@api_router.get("/personal-records")
async def get_personal_records(request: Request):
    user = await get_current_user(request)
    prs = await db.personal_records.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(100)
    return prs

# ===== NUTRITION ROUTES =====

@api_router.post("/meals")
async def create_meal(data: MealCreate, request: Request):
    user = await get_current_user(request)
    date = data.date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    meal = {
        "meal_id": f"ml_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "meal_type": data.meal_type,
        "items": [item.dict() for item in data.items],
        "date": date,
        "total_calories": sum(i.calories for i in data.items),
        "total_protein": sum(i.protein for i in data.items),
        "total_carbs": sum(i.carbs for i in data.items),
        "total_fat": sum(i.fat for i in data.items),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.meals.insert_one(meal)
    meal.pop("_id", None)
    return meal

@api_router.get("/meals")
async def get_meals(request: Request, date: Optional[str] = None):
    user = await get_current_user(request)
    query = {"user_id": user["user_id"]}
    if date:
        query["date"] = date
    meals = await db.meals.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    return meals

@api_router.delete("/meals/{meal_id}")
async def delete_meal(meal_id: str, request: Request):
    user = await get_current_user(request)
    result = await db.meals.delete_one({"meal_id": meal_id, "user_id": user["user_id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Meal not found")
    return {"message": "Deleted"}

@api_router.get("/nutrition/daily")
async def get_daily_nutrition(request: Request, date: Optional[str] = None):
    user = await get_current_user(request)
    date = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    meals = await db.meals.find({"user_id": user["user_id"], "date": date}, {"_id": 0}).to_list(100)
    totals = {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}
    for m in meals:
        # Prefer top-level totals; fallback to summing items[] for legacy records
        if "total_calories" in m or "total_protein" in m:
            totals["calories"] += m.get("total_calories", 0) or 0
            totals["protein"] += m.get("total_protein", 0) or 0
            totals["carbs"] += m.get("total_carbs", 0) or 0
            totals["fat"] += m.get("total_fat", 0) or 0
        else:
            for it in (m.get("items") or []):
                totals["calories"] += it.get("calories", 0) or 0
                totals["protein"] += it.get("protein", 0) or 0
                totals["carbs"] += it.get("carbs", 0) or 0
                totals["fat"] += it.get("fat", 0) or 0
    user_goals = user.get("nutrition_goals", {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70})
    return {"date": date, "totals": totals, "goals": user_goals, "meals": meals}

@api_router.put("/nutrition/goals")
async def update_nutrition_goals(goals: NutritionGoals, request: Request):
    user = await get_current_user(request)
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"nutrition_goals": goals.dict()}}
    )
    return goals.dict()

# ===== DASHBOARD ROUTES =====

@api_router.get("/dashboard")
async def get_dashboard(request: Request):
    user = await get_current_user(request)
    user_id = user["user_id"]
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")
    # Weekly workout sessions
    sessions_this_week = await db.workout_sessions.find(
        {"user_id": user_id, "date": {"$gte": week_ago}}, {"_id": 0}
    ).to_list(50)
    total_volume_week = sum(s.get("total_volume", 0) for s in sessions_this_week)
    workouts_this_week = len(sessions_this_week)
    # Today's nutrition (resilient: prefer total_*, fallback to items[])
    today_meals = await db.meals.find({"user_id": user_id, "date": today}, {"_id": 0}).to_list(50)
    today_calories = 0
    today_protein = 0
    for m in today_meals:
        if "total_calories" in m or "total_protein" in m:
            today_calories += m.get("total_calories", 0) or 0
            today_protein += m.get("total_protein", 0) or 0
        else:
            for it in (m.get("items") or []):
                today_calories += it.get("calories", 0) or 0
                today_protein += it.get("protein", 0) or 0
    # Streak and level
    streak = user.get("streak", 0)
    level = user.get("level", 1)
    xp = user.get("xp", 0)
    level_names = ["Novato", "Iniciante", "Regular", "Intermediário", "Avançado", "Elite", "Mestre", "Lendário", "Imortal", "Divino"]
    level_name = level_names[min(level - 1, len(level_names) - 1)]
    return {
        "workouts_this_week": workouts_this_week,
        "total_volume_week": total_volume_week,
        "today_calories": today_calories,
        "today_protein": today_protein,
        "streak": streak,
        "level": level,
        "level_name": level_name,
        "xp": xp,
        "xp_to_next_level": level * 500,
        "nutrition_goals": user.get("nutrition_goals", {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70})
    }

# ===== ACHIEVEMENTS LEGACY (deprecated — replaced by /api/achievements catalog endpoint below) =====
# Old hardcoded list removed; new full catalog with 110+ items lives in achievements_catalog.py and is served by the new GET /api/achievements handler further down.

async def update_streak_and_xp(user_id: str):
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not user:
        return
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    yesterday = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")
    last_activity = user.get("last_activity_date", "")
    if last_activity == today:
        return
    if last_activity == yesterday:
        new_streak = user.get("streak", 0) + 1
    else:
        new_streak = 1
    xp = user.get("xp", 0) + 25
    level = max(1, xp // 500 + 1)
    # Check streak achievements
    new_achievements = list(user.get("achievements", []))
    total_sessions = await db.workout_sessions.count_documents({"user_id": user_id})
    total_meals = await db.meals.count_documents({"user_id": user_id})
    total_prs = await db.personal_records.count_documents({"user_id": user_id})
    if total_sessions >= 1 and "first_workout" not in new_achievements:
        new_achievements.append("first_workout")
        xp += 50
    if new_streak >= 3 and "streak_3" not in new_achievements:
        new_achievements.append("streak_3")
        xp += 100
    if new_streak >= 7 and "streak_7" not in new_achievements:
        new_achievements.append("streak_7")
        xp += 200
    if new_streak >= 30 and "streak_30" not in new_achievements:
        new_achievements.append("streak_30")
        xp += 500
    if total_sessions >= 10 and "workouts_10" not in new_achievements:
        new_achievements.append("workouts_10")
        xp += 200
    if total_sessions >= 50 and "workouts_50" not in new_achievements:
        new_achievements.append("workouts_50")
        xp += 500
    if total_meals >= 10 and "meals_logged_10" not in new_achievements:
        new_achievements.append("meals_logged_10")
        xp += 100
    if total_meals >= 50 and "meals_logged_50" not in new_achievements:
        new_achievements.append("meals_logged_50")
        xp += 250
    if total_prs >= 1 and "pr_first" not in new_achievements:
        new_achievements.append("pr_first")
        xp += 100
    if total_prs >= 10 and "pr_10" not in new_achievements:
        new_achievements.append("pr_10")
        xp += 250
    level = max(1, xp // 500 + 1)
    await db.users.update_one(
        {"user_id": user_id},
        {"$set": {
            "streak": new_streak,
            "xp": xp,
            "level": level,
            "achievements": new_achievements,
            "last_activity_date": today
        }}
    )

# ===== AI ROUTES =====

@api_router.post("/ai/generate-workout")
async def generate_workout(data: AIWorkoutRequest, request: Request):
    user = await get_current_user(request)
    if not await check_ai_limit(user):
        raise HTTPException(status_code=403, detail="AI_LIMIT_REACHED")
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="AI key not configured")
    chat = LlmChat(
        api_key=api_key,
        session_id=f"workout_gen_{uuid.uuid4().hex[:8]}",
        system_message="You are a professional fitness trainer. Generate workout plans in JSON format. Always respond with valid JSON only, no markdown."
    ).with_model("openai", "gpt-5.2")
    focus_label = {
        "upper": "UPPER BODY ONLY (chest, back, shoulders, arms — NO legs/glutes)",
        "lower": "LOWER BODY ONLY (legs, glutes, calves — NO upper body)",
        "full_body": "FULL BODY (balanced upper + lower)",
    }.get((data.focus or "full_body").lower(), "FULL BODY")
    prompt = f"""Generate a workout plan with the following requirements:
- Goal: {data.goal}
- Focus: {focus_label}
- Available equipment: {', '.join(data.equipment)}
- Duration: {data.duration_minutes} minutes
- Experience level: {data.experience_level}

IMPORTANT: Strictly respect the Focus area. If "UPPER BODY ONLY", do not include any leg/glute exercises. If "LOWER BODY ONLY", do not include any upper body exercises.

Respond with ONLY valid JSON in this exact format:
{{"name": "Workout Name", "exercises": [{{"name": "Exercise Name", "sets": 3, "reps": 12, "weight": 0, "rest_seconds": 60}}]}}"""
    try:
        response = await chat.send_message(UserMessage(text=prompt))
        import json
        # Try to parse the response
        clean = response.strip()
        if clean.startswith("```"):
            clean = clean.split("\n", 1)[1].rsplit("```", 1)[0]
        workout_data = json.loads(clean)
        await increment_ai_usage(user["user_id"])
        # Add achievement
        achievements = user.get("achievements", [])
        if "ai_workout" not in achievements:
            achievements.append("ai_workout")
            await db.users.update_one(
                {"user_id": user["user_id"]},
                {"$set": {"achievements": achievements}, "$inc": {"xp": 50}}
            )
        return workout_data
    except Exception as e:
        logger.error(f"AI workout generation error: {e}")
        raise HTTPException(status_code=500, detail="Failed to generate workout")

@api_router.post("/ai/calculate-meal-nutrients")
async def calculate_meal_nutrients(data: AIRecipeRequest, request: Request):
    """Pro-only: User describes a meal in free text, AI returns full nutritional breakdown."""
    user = await get_current_user(request)
    if not user.get("is_pro"):
        raise HTTPException(status_code=403, detail="PRO_ONLY")
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="AI key not configured")
    # Use ingredients field as free-text meal description
    meal_text = ", ".join(data.ingredients) if data.ingredients else ""
    if not meal_text.strip():
        raise HTTPException(status_code=400, detail="meal description required")
    chat = LlmChat(
        api_key=api_key,
        session_id=f"meal_calc_{uuid.uuid4().hex[:8]}",
        system_message=(
            "You are a precise nutrition database. Given a meal description in Portuguese (Brazilian) "
            "with ingredients and quantities, compute realistic nutritional values per item and totals. "
            "Use Brazilian/USDA average values. Always respond with valid JSON only, no markdown."
        ),
    ).with_model("openai", "gpt-5.2")
    prompt = f"""Calcule os nutrientes para esta refeição. Texto pode incluir gramatura, unidades (colher, xícara) ou itens em pt-br:

\"\"\"{meal_text}\"\"\"

Considere os ingredientes em estado cozido/preparado (a menos que claramente cru). Responda EXCLUSIVAMENTE em JSON:
{{
  "name": "Nome curto sugerido para a refeição",
  "items": [
    {{"name": "Frango grelhado 200g", "calories": 330, "protein": 62, "carbs": 0, "fat": 7}},
    {{"name": "Arroz branco cozido 100g", "calories": 130, "protein": 2.7, "carbs": 28, "fat": 0.3}}
  ],
  "totals": {{"calories": 460, "protein": 64.7, "carbs": 28, "fat": 7.3}},
  "notes": "Valores aproximados baseados em médias USDA/TACO"
}}

Importante: arredonde calorias para inteiro; macros para 1 casa decimal. Inclua TODOS os itens citados. Se quantidade não foi especificada, assuma porção média (100g)."""
    try:
        response = await chat.send_message(UserMessage(text=prompt))
        import json
        clean = response.strip()
        if clean.startswith("```"):
            clean = clean.split("\n", 1)[1].rsplit("```", 1)[0]
        result = json.loads(clean)
        await increment_ai_usage(user["user_id"])
        return result
    except Exception as e:
        logger.error(f"AI meal calc error: {e}")
        raise HTTPException(status_code=500, detail="Failed to calculate meal nutrients")


# ===== AI RECIPE MACRO CALCULATOR (1/day free, unlimited Pro) =====

class RecipeIngredient(BaseModel):
    name: str
    quantity: str  # free text like "200g", "1 colher de sopa", "2 unidades"

class RecipeMacroRequest(BaseModel):
    name: str
    ingredients: List[RecipeIngredient]
    servings: Optional[int] = 1  # how many portions the recipe yields

async def _check_recipe_calc_limit(user: dict) -> bool:
    """Free: 1/day. Pro: unlimited. Returns True if allowed."""
    if user.get("is_pro", False):
        return True
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    usage = await db.recipe_calc_usage.find_one({"user_id": user["user_id"], "date": today}, {"_id": 0})
    count = usage.get("count", 0) if usage else 0
    return count < 1

async def _increment_recipe_calc_usage(user_id: str):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.recipe_calc_usage.update_one(
        {"user_id": user_id, "date": today},
        {"$inc": {"count": 1}, "$set": {"date": today, "user_id": user_id}},
        upsert=True,
    )

@api_router.get("/ai/recipe-calc/usage")
async def get_recipe_calc_usage(request: Request):
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    usage = await db.recipe_calc_usage.find_one({"user_id": user["user_id"], "date": today}, {"_id": 0})
    count = usage.get("count", 0) if usage else 0
    is_pro = user.get("is_pro", False)
    return {"count": count, "limit": 9999 if is_pro else 1, "is_pro": is_pro}

@api_router.post("/ai/calculate-recipe-macros")
async def calculate_recipe_macros(data: RecipeMacroRequest, request: Request):
    """Calculate total recipe macros from ingredients list. Free: 1/day, Pro: unlimited.
    Returns macros per serving (calories/protein/carbs/fat) ready to be saved as a recipe.
    """
    user = await get_current_user(request)
    if not await _check_recipe_calc_limit(user):
        raise HTTPException(status_code=403, detail="RECIPE_CALC_LIMIT_REACHED")
    if not data.name.strip():
        raise HTTPException(status_code=400, detail="recipe name required")
    if not data.ingredients or len(data.ingredients) == 0:
        raise HTTPException(status_code=400, detail="ingredients required")

    from emergentintegrations.llm.chat import LlmChat, UserMessage
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="AI key not configured")

    servings = max(1, int(data.servings or 1))
    ing_text = "\n".join([f"- {i.name}: {i.quantity}" for i in data.ingredients])

    chat = LlmChat(
        api_key=api_key,
        session_id=f"recipe_calc_{uuid.uuid4().hex[:8]}",
        system_message=(
            "You are a precise nutrition database for Brazilian recipes. "
            "Given a recipe name, ingredient list with quantities, and serving count, "
            "compute realistic total nutritional values. Use TACO/USDA averages for cooked Brazilian foods. "
            "Respond with valid JSON only, no markdown, no commentary."
        ),
    ).with_model("openai", "gpt-5.2")

    prompt = f"""Calcule os macros TOTAIS desta receita (em pt-br) e divida pelas porções.

Receita: \"{data.name}\"
Rendimento: {servings} porção(ões)
Ingredientes:
{ing_text}

Considere ingredientes no estado preparado padrão (cozido/grelhado quando aplicável, cru quando óbvio: frutas/saladas).
Responda EXCLUSIVAMENTE em JSON, valores POR PORÇÃO (1 porção):
{{
  "name": "{data.name}",
  "calories": 450,
  "protein": 38.5,
  "carbs": 42.0,
  "fat": 12.3,
  "serving": "1 porção",
  "notes": "Aproximação baseada em TACO/USDA. Ingredientes principais: frango, arroz, feijão."
}}

Importante: arredonde calories=int; protein/carbs/fat=1 casa decimal. Os valores devem ser POR 1 porção (não totais)."""

    try:
        response = await chat.send_message(UserMessage(text=prompt))
        import json
        clean = response.strip()
        if clean.startswith("```"):
            clean = clean.split("\n", 1)[1].rsplit("```", 1)[0]
        result = json.loads(clean)
        # Sanitize numeric fields
        result["calories"] = int(round(float(result.get("calories", 0))))
        result["protein"] = round(float(result.get("protein", 0)), 1)
        result["carbs"] = round(float(result.get("carbs", 0)), 1)
        result["fat"] = round(float(result.get("fat", 0)), 1)
        result["serving"] = result.get("serving") or "1 porção"
        result["name"] = result.get("name") or data.name
        await _increment_recipe_calc_usage(user["user_id"])
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"AI recipe calc error: {e}")
        raise HTTPException(status_code=500, detail="Failed to calculate recipe macros")


# ===== ACHIEVEMENTS (110+ catalog) =====

async def _compute_user_metrics(user_id: str) -> dict:
    """Compute all metric values used as triggers for achievements."""
    now = datetime.now(timezone.utc)
    today_str = now.strftime("%Y-%m-%d")
    user_doc = await db.users.find_one({"user_id": user_id}, {"_id": 0}) or {}

    # Counts
    workouts_total = await db.workout_sessions.count_documents({"user_id": user_id, "completed": True})
    workouts_strength = await db.workout_sessions.count_documents({"user_id": user_id, "completed": True, "type": "strength"})
    workouts_pre_planned = await db.workout_sessions.count_documents({"user_id": user_id, "completed": True, "from_schedule": True})
    runs_total = await db.runs.count_documents({"user_id": user_id})
    meals_total = await db.meals.count_documents({"user_id": user_id})
    meals_with_macros = await db.meals.count_documents({"user_id": user_id, "total_protein": {"$gt": 0}, "total_carbs": {"$gt": 0}, "total_fat": {"$gt": 0}})
    recipes_saved = await db.user_recipes.count_documents({"user_id": user_id})
    recipes_logged = await db.meals.count_documents({"user_id": user_id, "items.from_recipe": {"$exists": True, "$ne": None}})
    supplements_logged = await db.supplement_logs.count_documents({"user_id": user_id}) if "supplement_logs" in (await db.list_collection_names()) else 0
    weight_logs = await db.weight_logs.count_documents({"user_id": user_id}) if "weight_logs" in (await db.list_collection_names()) else 0
    coach_messages = await db.coach_chats.count_documents({"user_id": user_id, "role": "user"}) if "coach_chats" in (await db.list_collection_names()) else 0
    ai_workouts_used = await db.ai_workouts.count_documents({"user_id": user_id}) if "ai_workouts" in (await db.list_collection_names()) else 0
    ai_recipes_used = await db.ai_recipes.count_documents({"user_id": user_id}) if "ai_recipes" in (await db.list_collection_names()) else 0
    ai_calc_total_pipeline = [{"$match": {"user_id": user_id}}, {"$group": {"_id": None, "total": {"$sum": "$count"}}}]
    ai_calc_doc = await db.recipe_calc_usage.aggregate(ai_calc_total_pipeline).to_list(1)
    ai_calc_used = ai_calc_doc[0]["total"] if ai_calc_doc else 0

    # Aggregates: total km
    runs_agg = db.runs.aggregate([
        {"$match": {"user_id": user_id}},
        {"$group": {"_id": None, "total_km": {"$sum": "$distance_km"}, "max_km": {"$max": "$distance_km"}}}
    ])
    runs_doc = await runs_agg.to_list(1)
    runs_total_km = runs_doc[0].get("total_km", 0) if runs_doc else 0
    runs_max_distance_km = runs_doc[0].get("max_km", 0) if runs_doc else 0

    # Pace under 5 / 4 (avg_pace_seconds_per_km)
    runs_pace_under_5 = await db.runs.count_documents({"user_id": user_id, "avg_pace_seconds": {"$lt": 300, "$gt": 0}})
    runs_pace_under_4 = await db.runs.count_documents({"user_id": user_id, "avg_pace_seconds": {"$lt": 240, "$gt": 0}})

    # Water totals
    water_agg = db.water_logs.aggregate([
        {"$match": {"user_id": user_id}},
        {"$group": {"_id": None, "total_ml": {"$sum": "$amount_ml"}}}
    ]) if "water_logs" in (await db.list_collection_names()) else None
    water_total_ml = 0
    if water_agg:
        wd = await water_agg.to_list(1)
        water_total_ml = wd[0].get("total_ml", 0) if wd else 0

    # Water perfect days: days where sum(amount_ml) >= goal (default 2000)
    water_goal = (user_doc.get("nutrition_goals") or {}).get("water_ml", 2000)
    water_perfect_pipeline = [
        {"$match": {"user_id": user_id}},
        {"$group": {"_id": "$date", "sum": {"$sum": "$amount_ml"}}},
        {"$match": {"sum": {"$gte": water_goal}}},
        {"$count": "days"},
    ]
    water_perfect_days = 0
    if "water_logs" in (await db.list_collection_names()):
        w_pd = await db.water_logs.aggregate(water_perfect_pipeline).to_list(1)
        water_perfect_days = w_pd[0]["days"] if w_pd else 0

    # Streak
    streak_doc = await db.streaks.find_one({"user_id": user_id}, {"_id": 0}) if "streaks" in (await db.list_collection_names()) else None
    streak_days = streak_doc.get("current", 0) if streak_doc else 0
    streak_max = streak_doc.get("max", streak_days) if streak_doc else streak_days

    # Weekly goals completed
    weekly_goals_completed = await db.weekly_goals.count_documents({"user_id": user_id, "is_completed": True})

    # Planner slots filled
    planner_doc = await db.meal_planner.find_one({"user_id": user_id}, {"_id": 0})
    planner_slots_filled = 0
    if planner_doc and planner_doc.get("plan"):
        for d in planner_doc["plan"].values():
            for items in d.values():
                planner_slots_filled += len(items or [])
    planner_meals_logged = await db.meals.count_documents({"user_id": user_id, "from_planner_slot": {"$exists": True}})

    # Account age
    created_at_str = user_doc.get("created_at")
    account_age_days = 0
    if created_at_str:
        try:
            created_dt = datetime.fromisoformat(created_at_str.replace("Z", "+00:00"))
            account_age_days = (now - created_dt).days
        except Exception:
            account_age_days = 0

    # Profile completed
    profile_completed = 1 if all([
        user_doc.get("name"), user_doc.get("goal"),
        (user_doc.get("body_metrics") or {}).get("weight"),
        (user_doc.get("body_metrics") or {}).get("height"),
        (user_doc.get("body_metrics") or {}).get("age"),
    ]) else 0

    # Workouts by time of day
    workouts_morning = 0
    workouts_evening = 0
    async for ws in db.workout_sessions.find({"user_id": user_id, "completed": True, "completed_at": {"$exists": True}}, {"completed_at": 1}):
        try:
            t = ws.get("completed_at")
            if isinstance(t, str):
                hh = int(t[11:13])
            else:
                hh = t.hour if t else -1
            if 0 <= hh < 8:
                workouts_morning += 1
            elif hh >= 20:
                workouts_evening += 1
        except Exception:
            pass

    # Workout variety: distinct types
    types = await db.workout_sessions.distinct("type", {"user_id": user_id, "completed": True})
    workout_variety = len(types or [])

    # Perfect weeks: weeks with 5+ workouts
    perfect_week = 0
    pw_pipeline = [
        {"$match": {"user_id": user_id, "completed": True}},
        {"$project": {"yearweek": {"$dateToString": {"format": "%G-W%V", "date": {"$ifNull": ["$completed_at", "$created_at"]}}}}},
        {"$group": {"_id": "$yearweek", "count": {"$sum": 1}}},
        {"$match": {"count": {"$gte": 5}}},
        {"$count": "weeks"},
    ]
    try:
        pw_doc = await db.workout_sessions.aggregate(pw_pipeline).to_list(1)
        perfect_week = pw_doc[0]["weeks"] if pw_doc else 0
    except Exception:
        pass

    # Jornada completa: ≥1 workout + ≥1 meal + ≥1 water + ≥1 supp on same day (today only for simplicity)
    jc_w = await db.workout_sessions.count_documents({"user_id": user_id, "completed": True, "$or": [{"completed_at": {"$regex": f"^{today_str}"}}, {"created_at": {"$regex": f"^{today_str}"}}]})
    jc_m = await db.meals.count_documents({"user_id": user_id, "date": today_str})
    jc_water_q = {"user_id": user_id, "date": today_str}
    jc_water = await db.water_logs.count_documents(jc_water_q) if "water_logs" in (await db.list_collection_names()) else 0
    jc_supp = await db.supplement_logs.count_documents({"user_id": user_id, "date": today_str}) if "supplement_logs" in (await db.list_collection_names()) else 0
    jornada_completa = 1 if (jc_w >= 1 and jc_m >= 1 and jc_water >= 1 and jc_supp >= 1) else 0

    return {
        "workouts_total": workouts_total,
        "workouts_strength": workouts_strength,
        "workouts_pre_planned": workouts_pre_planned,
        "workouts_morning": workouts_morning,
        "workouts_evening": workouts_evening,
        "workout_variety": workout_variety,
        "perfect_week": perfect_week,
        "runs_total": runs_total,
        "runs_total_km": round(runs_total_km, 1),
        "runs_max_distance_km": round(runs_max_distance_km, 1),
        "runs_pace_under_5": runs_pace_under_5,
        "runs_pace_under_4": runs_pace_under_4,
        "meals_total": meals_total,
        "meals_with_macros": meals_with_macros,
        "water_total_ml": int(water_total_ml or 0),
        "water_perfect_days": water_perfect_days,
        "recipes_saved": recipes_saved,
        "recipes_logged": recipes_logged,
        "supplements_logged": supplements_logged,
        "weight_logs": weight_logs,
        "coach_messages": coach_messages,
        "ai_workouts_used": ai_workouts_used,
        "ai_recipes_used": ai_recipes_used,
        "ai_calc_used": ai_calc_used,
        "planner_slots_filled": planner_slots_filled,
        "planner_meals_logged": planner_meals_logged,
        "weekly_goals_completed": weekly_goals_completed,
        "streak_days": streak_days,
        "streak_max": streak_max,
        "account_age_days": account_age_days,
        "profile_completed": profile_completed,
        "is_pro": 1 if user_doc.get("is_pro") else 0,
        "jornada_completa": jornada_completa,
    }

@api_router.get("/achievements")
async def get_achievements(request: Request, category: Optional[str] = None):
    """Returns full achievements catalog with per-user progress.

    Free users: see all metadata but only first 10 are unlockable
    (rest show as 'Pro to unlock'). Pro users: full access.
    """
    user = await get_current_user(request)
    is_pro = bool(user.get("is_pro", False))
    metrics = await _compute_user_metrics(user["user_id"])

    out = []
    unlocked_total = 0
    for idx, ach in enumerate(ACHIEVEMENTS):
        if category and ach.get("category") != category:
            continue
        metric_value = metrics.get(ach["trigger"], 0) or 0
        threshold = ach["threshold"]
        progress_ratio = min(1.0, metric_value / threshold) if threshold > 0 else 0
        is_unlocked = metric_value >= threshold
        # Free user: only first 10 in catalog (regardless of category) are claimable
        free_claimable = (idx < 10)
        is_pro_locked = (ach.get("pro_only", False) and not is_pro)
        # If pro-locked, treat as locked even if metric reached
        effective_unlocked = is_unlocked and not is_pro_locked
        if effective_unlocked:
            unlocked_total += 1
        out.append({
            **ach,
            "progress": metric_value,
            "progress_ratio": round(progress_ratio, 3),
            "is_unlocked": effective_unlocked,
            "is_pro_locked": is_pro_locked,
            "is_free_preview": (not is_pro) and (not free_claimable) and (not ach.get("pro_only", False)),
        })

    return {
        "achievements": out,
        "categories": CATEGORIES,
        "total": len(ACHIEVEMENTS),
        "unlocked_count": unlocked_total,
        "is_pro": is_pro,
    }


# ===== USER PROFILE =====

@api_router.get("/profile")
async def get_profile(request: Request):
    user = await get_current_user(request)
    total_sessions = await db.workout_sessions.count_documents({"user_id": user["user_id"]})
    total_prs = await db.personal_records.count_documents({"user_id": user["user_id"]})
    return {
        "user_id": user["user_id"],
        "email": user.get("email", ""),
        "name": user.get("name", ""),
        "picture": user.get("picture", ""),
        "streak": user.get("streak", 0),
        "level": user.get("level", 1),
        "xp": user.get("xp", 0),
        "total_workouts": total_sessions,
        "total_prs": total_prs,
        "achievements_count": len(user.get("achievements", [])),
        "nutrition_goals": user.get("nutrition_goals", {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70})
    }

# ===== SUBSCRIPTION & FEATURE GATING =====

@api_router.get("/subscription/status")
async def get_subscription_status(request: Request):
    user = await get_current_user(request)
    is_pro = user.get("is_pro", False)
    pro_expiry = user.get("pro_expiry_date")
    if pro_expiry and isinstance(pro_expiry, str):
        from datetime import datetime as dt
        pro_expiry_dt = dt.fromisoformat(pro_expiry)
        if pro_expiry_dt < datetime.now(timezone.utc):
            is_pro = False
            await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"is_pro": False}})
    return {"is_pro": is_pro, "pro_expiry_date": pro_expiry}

@api_router.get("/ai/usage")
async def get_ai_usage(request: Request):
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    usage = await db.ai_usage.find_one({"user_id": user["user_id"], "date": today}, {"_id": 0})
    count = usage.get("count", 0) if usage else 0
    is_pro = user.get("is_pro", False)
    return {"count": count, "limit": 999 if is_pro else 3, "is_pro": is_pro}

async def check_ai_limit(user: dict):
    """Check if user has reached AI generation limit. Returns True if allowed."""
    if user.get("is_pro", False):
        return True
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    usage = await db.ai_usage.find_one({"user_id": user["user_id"], "date": today}, {"_id": 0})
    count = usage.get("count", 0) if usage else 0
    return count < 3

async def increment_ai_usage(user_id: str):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.ai_usage.update_one(
        {"user_id": user_id, "date": today},
        {"$inc": {"count": 1}, "$set": {"date": today, "user_id": user_id}},
        upsert=True
    )

# ===== GOOGLE PLAY BILLING / IAP =====

class IAPValidate(BaseModel):
    purchase_token: str
    product_id: str  # e.g. fitkeep_pro_monthly / fitkeep_pro_yearly
    transaction_id: Optional[str] = None
    platform: str = "android"  # android | ios

@api_router.get("/subscription/plans")
async def get_subscription_plans():
    """Returns available subscription plans. Product IDs are placeholders -
    update with real Google Play Console / App Store Connect SKUs after creation."""
    return {
        "plans": [
            {
                "product_id": "fitkeep_pro_monthly",
                "title": "FitKeep Pro Mensal",
                "price_text": "R$ 9,90",
                "period": "month",
                "billing_period_days": 30,
                "description": "Cobrado mensalmente. Cancele quando quiser."
            },
            {
                "product_id": "fitkeep_pro_yearly",
                "title": "FitKeep Pro Anual",
                "price_text": "R$ 99,90",
                "period": "year",
                "billing_period_days": 365,
                "description": "2 meses grátis! Cobrado anualmente.",
                "savings_text": "Economize 16%",
                "badge": "MELHOR VALOR"
            }
        ]
    }

@api_router.post("/subscription/validate")
async def validate_iap_purchase(data: IAPValidate, request: Request):
    """Validate an IAP purchase. PLACEHOLDER - in production, validate purchase_token
    via Google Play Developer API (androidpublisher) or App Store StoreKit verifyReceipt.
    For now we trust the client-side purchase since the Google Play SDK has already
    verified it on-device, and we record it with the proper expiry."""
    user = await get_current_user(request)
    # Determine expiry based on product
    days = 30
    if data.product_id == "fitkeep_pro_yearly" or data.product_id == "fitpulse_pro_yearly":
        days = 365
    elif data.product_id == "fitkeep_pro_monthly" or data.product_id == "fitpulse_pro_monthly":
        days = 30
    new_expiry = datetime.now(timezone.utc) + timedelta(days=days)
    # Persist purchase record
    await db.iap_purchases.insert_one({
        "purchase_id": f"iap_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "purchase_token": data.purchase_token,
        "product_id": data.product_id,
        "transaction_id": data.transaction_id,
        "platform": data.platform,
        "validated": True,  # MOCKED: real validation pending Google Play API setup
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": new_expiry.isoformat()
    })
    # Activate Pro
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {
            "is_pro": True,
            "pro_expiry_date": new_expiry.isoformat(),
            "pro_product_id": data.product_id
        }}
    )
    return {
        "is_pro": True,
        "pro_expiry_date": new_expiry.isoformat(),
        "product_id": data.product_id,
        "message": "Assinatura Pro ativada!"
    }

@api_router.post("/subscription/restore")
async def restore_subscription(request: Request):
    """Look up the latest valid IAP record for this user and reactivate Pro if not expired."""
    user = await get_current_user(request)
    purchase = await db.iap_purchases.find_one(
        {"user_id": user["user_id"]},
        {"_id": 0},
        sort=[("created_at", -1)]
    )
    if not purchase:
        return {"is_pro": False, "message": "Nenhuma assinatura encontrada"}
    expires_at = purchase.get("expires_at", "")
    if expires_at:
        exp_dt = datetime.fromisoformat(expires_at)
        if exp_dt.tzinfo is None:
            exp_dt = exp_dt.replace(tzinfo=timezone.utc)
        if exp_dt > datetime.now(timezone.utc):
            await db.users.update_one(
                {"user_id": user["user_id"]},
                {"$set": {
                    "is_pro": True,
                    "pro_expiry_date": expires_at,
                    "pro_product_id": purchase.get("product_id")
                }}
            )
            return {"is_pro": True, "pro_expiry_date": expires_at, "message": "Assinatura restaurada!"}
    return {"is_pro": False, "message": "Sua assinatura expirou"}

@api_router.post("/subscription/cancel")
async def cancel_subscription_dev(request: Request):
    """DEV-ONLY: Cancel Pro status. In production, cancellation happens via Google Play.
    This endpoint helps testing the free flow."""
    user = await get_current_user(request)
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"is_pro": False, "pro_expiry_date": None}}
    )
    return {"is_pro": False, "message": "Pro desativado (modo dev)"}

# ===== AI: PHOTO -> CALORIES (Gemini Vision) =====

class PhotoCaloriesRequest(BaseModel):
    image_base64: str  # raw base64 (no data: prefix); JPEG/PNG/WEBP

@api_router.post("/ai/photo-calories")
async def analyze_food_photo(data: PhotoCaloriesRequest, request: Request):
    user = await get_current_user(request)
    if not await check_ai_limit(user):
        raise HTTPException(status_code=403, detail="AI_LIMIT_REACHED")

    from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="AI key not configured")

    img_b64 = data.image_base64
    if "," in img_b64 and img_b64.startswith("data:"):
        img_b64 = img_b64.split(",", 1)[1]

    chat = LlmChat(
        api_key=api_key,
        session_id=f"photo-cal-{user['user_id']}-{datetime.now().timestamp()}",
        system_message=(
            "Você é um nutricionista AI especializado em estimar valores nutricionais "
            "de pratos a partir de fotos. Sempre responde em JSON puro sem texto extra."
        ),
    ).with_model("gemini", "gemini-2.5-flash")

    prompt = (
        "Analise esta foto de comida e responda APENAS com um JSON nesta estrutura exata "
        "(sem markdown):\n"
        '{"name": "Nome curto do prato em português", '
        '"description": "1 frase descrevendo o que tem no prato", '
        '"calories": 600, "protein": 35, "carbs": 70, "fat": 18, '
        '"confidence": "high|medium|low"}\n\n'
        "Estime para a porção visível inteira. Use 0 para qualquer macro que não dê pra estimar. "
        "Se não for comida, responda {\"error\": \"not_food\"}."
    )

    try:
        import json as _json
        response = await chat.send_message(UserMessage(
            text=prompt,
            file_contents=[ImageContent(image_base64=img_b64)],
        ))
        clean = (response or "").strip()
        if clean.startswith("```"):
            clean = clean.split("```", 2)[1]
            if clean.startswith("json"):
                clean = clean[4:]
            clean = clean.strip()
        result = _json.loads(clean)
        if result.get("error") == "not_food":
            raise HTTPException(status_code=400, detail="NOT_FOOD")
        for k, default in [("name", "Refeição"), ("description", ""), ("confidence", "medium")]:
            result.setdefault(k, default)
        for k in ["calories", "protein", "carbs", "fat"]:
            try:
                result[k] = max(0, int(round(float(result.get(k, 0) or 0))))
            except (TypeError, ValueError):
                result[k] = 0
        await increment_ai_usage(user["user_id"])
        return result
    except HTTPException:
        raise
    except _json.JSONDecodeError as e:
        raise HTTPException(status_code=502, detail=f"AI returned invalid JSON: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"AI error: {str(e)}")

EXERCISE_MUSCLE_MAP = [
    # most-specific first
    (["supino reto"], {"chest": 1.0, "triceps": 0.4, "shoulders": 0.3}),
    (["supino inclinado"], {"chest": 0.9, "shoulders": 0.5, "triceps": 0.4}),
    (["supino declinado"], {"chest": 0.9, "triceps": 0.4}),
    (["supino"], {"chest": 1.0, "triceps": 0.4, "shoulders": 0.3}),
    (["crucifixo"], {"chest": 1.0, "shoulders": 0.2}),
    (["peck deck", "voador"], {"chest": 1.0}),
    (["flexao", "flexão", "push up"], {"chest": 0.9, "triceps": 0.6, "shoulders": 0.4, "abs": 0.3}),
    (["levantamento terra", "deadlift"], {"back": 0.9, "glutes": 0.9, "hamstrings": 0.8, "quads": 0.4, "forearms": 0.4}),
    (["puxada frontal", "pulldown"], {"back": 1.0, "biceps": 0.5}),
    (["puxada"], {"back": 1.0, "biceps": 0.5}),
    (["remada"], {"back": 1.0, "biceps": 0.5, "forearms": 0.3}),
    (["barra fixa", "pull up"], {"back": 1.0, "biceps": 0.6}),
    (["pullover"], {"back": 0.8, "chest": 0.4}),
    (["desenvolvimento", "shoulder press", "arnold press"], {"shoulders": 1.0, "triceps": 0.5}),
    (["elevação lateral", "elevacao lateral"], {"shoulders": 1.0}),
    (["elevação frontal", "elevacao frontal"], {"shoulders": 1.0}),
    (["elevação posterior", "elevacao posterior", "pec deck reverso"], {"shoulders": 1.0, "back": 0.4}),
    (["encolhimento", "shrug"], {"shoulders": 0.4, "back": 0.7}),
    (["rosca direta"], {"biceps": 1.0, "forearms": 0.4}),
    (["rosca alternada"], {"biceps": 1.0, "forearms": 0.4}),
    (["rosca martelo", "hammer"], {"biceps": 0.8, "forearms": 0.7}),
    (["rosca scott"], {"biceps": 1.0}),
    (["rosca"], {"biceps": 1.0, "forearms": 0.3}),
    (["triceps testa", "tríceps testa"], {"triceps": 1.0}),
    (["triceps pulley", "tríceps pulley", "pulley triceps"], {"triceps": 1.0}),
    (["triceps francês", "triceps frances", "tríceps francês"], {"triceps": 1.0}),
    (["mergulho", "dip"], {"triceps": 0.9, "chest": 0.5, "shoulders": 0.3}),
    (["triceps", "tríceps"], {"triceps": 1.0}),
    (["agachamento"], {"quads": 1.0, "glutes": 0.7, "hamstrings": 0.4, "abs": 0.3}),
    (["leg press"], {"quads": 1.0, "glutes": 0.6, "hamstrings": 0.3}),
    (["cadeira extensora", "extensora"], {"quads": 1.0}),
    (["cadeira flexora", "mesa flexora", "flexora"], {"hamstrings": 1.0}),
    (["stiff"], {"hamstrings": 1.0, "glutes": 0.6, "back": 0.4}),
    (["hip thrust"], {"glutes": 1.0, "hamstrings": 0.5}),
    (["avanço", "lunge", "búlgaro", "bulgaro"], {"quads": 0.9, "glutes": 0.8, "hamstrings": 0.5}),
    (["glúteo", "gluteo", "kickback"], {"glutes": 1.0}),
    (["panturrilha", "gemeo", "gêmeo", "calf"], {"calves": 1.0}),
    (["prancha", "plank"], {"abs": 1.0, "obliques": 0.4}),
    (["abdominal", "crunch", "abs"], {"abs": 1.0}),
    (["oblique", "lateral"], {"obliques": 1.0}),
    (["punho", "antebraço", "antebraco"], {"forearms": 1.0}),
]

ALL_MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "abs", "obliques", "glutes", "quads", "hamstrings", "calves"]

def lookup_muscles(name: str) -> dict:
    n = (name or "").lower()
    for keywords, muscles in EXERCISE_MUSCLE_MAP:
        if any(k in n for k in keywords):
            return muscles
    return {}

@api_router.get("/progress/muscle-heatmap")
async def muscle_heatmap(request: Request, days: int = 7):
    user = await get_current_user(request)
    user_id = user["user_id"]
    if not user.get("is_pro", False):
        days = min(days, 7)
    start_date = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    end_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    # Aggregate across workout sessions in window
    sessions = await db.workout_sessions.find(
        {"user_id": user_id, "date": {"$gte": start_date}}, {"_id": 0}
    ).to_list(500)

    sets_per_muscle: dict[str, float] = {m: 0.0 for m in ALL_MUSCLES}
    volume_per_muscle: dict[str, float] = {m: 0.0 for m in ALL_MUSCLES}

    for sess in sessions:
        # Try to use session.exercises (real data) first, fall back to workout template
        exercises = sess.get("exercises") or []
        if not exercises and sess.get("workout_id"):
            wk = await db.workouts.find_one(
                {"workout_id": sess["workout_id"]}, {"_id": 0}
            )
            if wk:
                exercises = [
                    {
                        "exercise_name": ex.get("name"),
                        "sets": [{"reps": ex.get("reps", 0), "weight": ex.get("weight", 0), "completed": True}] * ex.get("sets", 0),
                    }
                    for ex in wk.get("exercises", [])
                ]
        for ex in exercises:
            ex_name = ex.get("exercise_name") or ex.get("name") or ""
            muscles = lookup_muscles(ex_name)
            if not muscles:
                continue
            sets_arr = ex.get("sets") or []
            completed_sets = [s for s in sets_arr if s.get("completed", True)]
            n_sets = len(completed_sets) if completed_sets else 0
            vol = sum(
                (s.get("reps", 0) or 0) * (s.get("weight", 0) or 0)
                for s in completed_sets
            )
            for m, w in muscles.items():
                if m in sets_per_muscle:
                    sets_per_muscle[m] += n_sets * w
                    volume_per_muscle[m] += vol * w

    # Normalize 0..1 by max sets
    max_sets = max(sets_per_muscle.values()) if sets_per_muscle else 0
    intensity = {m: (s / max_sets if max_sets > 0 else 0.0) for m, s in sets_per_muscle.items()}

    # Most/least trained
    items = sorted(sets_per_muscle.items(), key=lambda kv: kv[1], reverse=True)
    trained = [m for m, v in items if v > 0]
    most_trained = trained[0] if trained else None
    least_trained = trained[-1] if len(trained) > 1 else None

    return {
        "days": days,
        "start_date": start_date,
        "end_date": end_date,
        "intensity": intensity,
        "total_sets": {m: round(v, 1) for m, v in sets_per_muscle.items()},
        "total_volume_kg": {m: round(v, 1) for m, v in volume_per_muscle.items()},
        "most_trained": most_trained,
        "least_trained": least_trained,
    }


# ===== AI: NEXT SET SUGGESTION (Progressive Overload) — Pro feature =====

# Compound lifts get smaller relative jumps, isolation gets bigger %
COMPOUND_KEYWORDS = [
    "supino", "agachamento", "levantamento terra", "deadlift", "puxada",
    "remada", "barra fixa", "desenvolvimento", "shoulder press", "leg press",
    "stiff", "hip thrust", "front squat", "back squat",
]

def is_compound(name: str) -> bool:
    n = (name or "").lower()
    return any(k in n for k in COMPOUND_KEYWORDS)

class NextSetRequest(BaseModel):
    exercise_name: str

@api_router.post("/ai/next-set-suggestion")
async def next_set_suggestion(data: NextSetRequest, request: Request):
    """Suggest next session weight/reps based on RPE history.
    100% local rule-based algorithm — no LLM call. Pro feature."""
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        raise HTTPException(status_code=403, detail="PRO_ONLY")

    user_id = user["user_id"]
    name_lower = data.exercise_name.lower()
    # Pull last 5 sessions where this exercise appeared
    sessions = await db.workout_sessions.find(
        {"user_id": user_id, "exercises.exercise_name": {"$regex": data.exercise_name, "$options": "i"}},
        {"_id": 0}
    ).sort("created_at", -1).to_list(5)

    # Extract this exercise from each session
    history = []
    for s in sessions:
        for ex in s.get("exercises", []):
            if (ex.get("exercise_name") or "").lower() == name_lower:
                completed_sets = [st for st in ex.get("sets", []) if st.get("completed")]
                if not completed_sets:
                    continue
                # Top set = heaviest weight
                top = max(completed_sets, key=lambda x: (x.get("weight", 0), x.get("reps", 0)))
                rpes = [st["rpe"] for st in completed_sets if st.get("rpe")]
                history.append({
                    "date": s.get("date"),
                    "weight": top.get("weight", 0),
                    "reps": top.get("reps", 0),
                    "n_sets": len(completed_sets),
                    "avg_rpe": sum(rpes) / len(rpes) if rpes else None,
                    "max_rpe": max(rpes) if rpes else None,
                })

    if not history:
        return {
            "type": "first_time",
            "suggested_weight": None,
            "suggested_reps": None,
            "alternative": None,
            "confidence": "low",
            "reason": "Primeira vez fazendo este exercício. Comece com um peso confortável e foque na forma.",
            "history_count": 0,
        }

    last = history[0]
    last_w = last["weight"]
    last_reps = last["reps"]
    last_rpe = last["avg_rpe"]
    last_max_rpe = last["max_rpe"]
    increment = 2.5 if is_compound(data.exercise_name) else 1.25

    # Plateau detection: same weight 3+ sessions with similar reps
    plateau = (
        len(history) >= 3
        and all(abs(h["weight"] - last_w) < 0.01 for h in history[:3])
        and all(abs(h["reps"] - last_reps) <= 1 for h in history[:3])
    )

    # Decision tree
    if plateau:
        deload_w = round((last_w * 0.85) / 2.5) * 2.5
        return {
            "type": "deload",
            "suggested_weight": deload_w,
            "suggested_reps": last_reps + 2,
            "alternative": {"weight": last_w, "reps": last_reps},
            "confidence": "high",
            "reason": f"Você está há 3 sessões em {last_w}kg × {last_reps}. Hora de uma semana leve (deload) e voltar mais forte.",
            "history_count": len(history),
            "last": last,
        }

    if last_rpe is None:
        # No RPE data — conservative: suggest small increase
        return {
            "type": "increase_conservative",
            "suggested_weight": last_w + increment,
            "suggested_reps": last_reps,
            "alternative": {"weight": last_w, "reps": last_reps + 1},
            "confidence": "low",
            "reason": f"Última: {last_w}kg × {last_reps}. Sem dados de RPE — incremento pequeno como teste.",
            "history_count": len(history),
            "last": last,
        }

    if last_rpe <= 7:
        return {
            "type": "increase",
            "suggested_weight": last_w + increment,
            "suggested_reps": last_reps,
            "alternative": {"weight": last_w, "reps": last_reps + 1},
            "confidence": "high",
            "reason": f"Última sessão foi tranquila (RPE {last_rpe:.1f}). Hora de subir para {last_w + increment}kg.",
            "history_count": len(history),
            "last": last,
        }

    if last_rpe <= 8.5 and (last_max_rpe or 0) < 10:
        return {
            "type": "maintain",
            "suggested_weight": last_w,
            "suggested_reps": last_reps,
            "alternative": {"weight": last_w, "reps": last_reps + 1},
            "confidence": "high",
            "reason": f"RPE {last_rpe:.1f} indica peso ideal. Mantenha {last_w}kg e tente +1 rep para progredir.",
            "history_count": len(history),
            "last": last,
        }

    # last_rpe >= 9 → repeat or decrease
    return {
        "type": "decrease",
        "suggested_weight": last_w,
        "suggested_reps": max(1, last_reps - 1),
        "alternative": {"weight": max(0, last_w - increment), "reps": last_reps},
        "confidence": "medium",
        "reason": f"Última sessão foi pesada (RPE {last_rpe:.1f}). Repita {last_w}kg para consolidar antes de subir.",
        "history_count": len(history),
        "last": last,
    }



RECOVERY_HOURS = {
    "chest": 48, "back": 72, "shoulders": 48,
    "biceps": 24, "triceps": 24, "forearms": 24,
    "abs": 24, "obliques": 24,
    "quads": 72, "hamstrings": 72, "glutes": 72, "calves": 24,
}

MUSCLE_LABELS_PT = {
    "chest": "Peito", "back": "Costas", "shoulders": "Ombros",
    "biceps": "Bíceps", "triceps": "Tríceps", "forearms": "Antebraços",
    "abs": "Abdômen", "obliques": "Oblíquos",
    "quads": "Quadríceps", "hamstrings": "Posteriores", "glutes": "Glúteos", "calves": "Panturrilhas",
}

@api_router.get("/dashboard/training-pulse")
async def training_pulse(request: Request, weeks: int = 12):
    user = await get_current_user(request)
    user_id = user["user_id"]
    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=weeks * 7 - 1)

    sessions = await db.workout_sessions.find(
        {"user_id": user_id, "date": {"$gte": start.isoformat()}},
        {"_id": 0, "date": 1, "workout_id": 1, "exercises": 1, "total_volume": 1, "created_at": 1}
    ).sort("date", -1).to_list(2000)

    cal_count: dict = {}
    cal_volume: dict = {}
    for s in sessions:
        d = s.get("date")
        if d:
            cal_count[d] = cal_count.get(d, 0) + 1
            cal_volume[d] = cal_volume.get(d, 0.0) + (s.get("total_volume") or 0)

    cal_array = []
    cur = start
    while cur <= today:
        d = cur.isoformat()
        cal_array.append({
            "date": d,
            "count": cal_count.get(d, 0),
            "volume": round(cal_volume.get(d, 0.0), 1),
        })
        cur += timedelta(days=1)

    weekly = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        weekly.append({
            "date": d.isoformat(),
            "weekday": ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'][d.weekday()],
            "trained": cal_count.get(d.isoformat(), 0) > 0,
            "is_today": (d == today),
        })

    muscle_last: dict = {}
    for s in sessions:
        date_str = s.get("date") or ""
        created = s.get("created_at") or (date_str + "T12:00:00+00:00")
        exercises = s.get("exercises") or []
        if not exercises and s.get("workout_id"):
            wk = await db.workouts.find_one({"workout_id": s["workout_id"]}, {"_id": 0})
            if wk:
                exercises = [{"name": e.get("name")} for e in wk.get("exercises", [])]
        for ex in exercises:
            ex_name = ex.get("exercise_name") or ex.get("name") or ""
            for m in lookup_muscles(ex_name).keys():
                cur_iso = muscle_last.get(m)
                if not cur_iso or created > cur_iso:
                    muscle_last[m] = created

    now = datetime.now(timezone.utc)
    recovery = []
    for m, hrs in RECOVERY_HOURS.items():
        last_iso = muscle_last.get(m)
        if not last_iso:
            recovery.append({
                "muscle": m, "label": MUSCLE_LABELS_PT[m], "status": "fresh",
                "hours_ago": None, "recovery_hours": hrs, "ready_in_hours": 0,
            })
            continue
        try:
            last_dt = datetime.fromisoformat(last_iso.replace("Z", "+00:00"))
            if last_dt.tzinfo is None:
                last_dt = last_dt.replace(tzinfo=timezone.utc)
        except Exception:
            recovery.append({
                "muscle": m, "label": MUSCLE_LABELS_PT[m], "status": "fresh",
                "hours_ago": None, "recovery_hours": hrs, "ready_in_hours": 0,
            })
            continue
        hours_ago = (now - last_dt).total_seconds() / 3600
        status = "ready" if hours_ago >= hrs else "resting"
        recovery.append({
            "muscle": m,
            "label": MUSCLE_LABELS_PT[m],
            "status": status,
            "hours_ago": round(hours_ago, 1),
            "recovery_hours": hrs,
            "ready_in_hours": max(0, round(hrs - hours_ago, 1)),
        })

    return {
        "weeks": weeks,
        "calendar": cal_array,
        "weekly_streak": weekly,
        "recovery": recovery,
        "trained_days_count": sum(1 for c in cal_array if c["count"] > 0),
        "total_days": len(cal_array),
    }


# ===== WATER INTAKE ROUTES =====

@api_router.get("/water")
async def get_water_intake(request: Request):
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    record = await db.water_intake.find_one({"user_id": user["user_id"], "date": today}, {"_id": 0})
    return record or {"user_id": user["user_id"], "date": today, "cups": 0}

@api_router.put("/water")
async def update_water_intake(request: Request):
    body = await request.json()
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    cups = body.get("cups", 0)
    await db.water_intake.update_one(
        {"user_id": user["user_id"], "date": today},
        {"$set": {"cups": cups, "date": today, "user_id": user["user_id"]}},
        upsert=True
    )
    return {"date": today, "cups": cups}

@api_router.get("/water/history")
async def get_water_history(request: Request, days: int = 30):
    user = await get_current_user(request)
    records = await db.water_intake.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("date", -1).to_list(days)
    return list(reversed(records))

# ===== SUPPLEMENTS ROUTES =====

class SupplementCreate(BaseModel):
    name: str
    quantity: str
    unit: str  # grams, scoops, capsules

@api_router.get("/supplements")
async def get_supplements(request: Request):
    user = await get_current_user(request)
    supplements = await db.supplements.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(50)
    return supplements

@api_router.post("/supplements")
async def create_supplement(data: SupplementCreate, request: Request):
    user = await get_current_user(request)
    supp = {
        "supplement_id": f"sup_{uuid.uuid4().hex[:8]}",
        "user_id": user["user_id"],
        "name": data.name,
        "quantity": data.quantity,
        "unit": data.unit,
    }
    await db.supplements.insert_one(supp)
    supp.pop("_id", None)
    return supp

@api_router.delete("/supplements/{supplement_id}")
async def delete_supplement(supplement_id: str, request: Request):
    user = await get_current_user(request)
    await db.supplements.delete_one({"supplement_id": supplement_id, "user_id": user["user_id"]})
    return {"message": "Deleted"}

@api_router.get("/supplements/today")
async def get_supplements_today(request: Request):
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    record = await db.supplement_log.find_one({"user_id": user["user_id"], "date": today}, {"_id": 0})
    return record or {"date": today, "taken": []}

@api_router.put("/supplements/today")
async def update_supplements_today(request: Request):
    body = await request.json()
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    taken = body.get("taken", [])
    await db.supplement_log.update_one(
        {"user_id": user["user_id"], "date": today},
        {"$set": {"taken": taken, "date": today, "user_id": user["user_id"]}},
        upsert=True
    )
    return {"date": today, "taken": taken}

# ===== BODY MEASUREMENTS ROUTES =====

class BodyMeasurement(BaseModel):
    weight: Optional[float] = None
    body_fat: Optional[float] = None
    muscle_mass: Optional[float] = None
    biceps: Optional[float] = None
    chest: Optional[float] = None
    waist: Optional[float] = None
    thighs: Optional[float] = None
    shoulders: Optional[float] = None
    calves: Optional[float] = None

@api_router.post("/measurements")
async def create_measurement(data: BodyMeasurement, request: Request):
    user = await get_current_user(request)
    is_pro = user.get("is_pro", False)
    measurement = {
        "measurement_id": f"ms_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "weight": data.weight,
        "body_fat": data.body_fat,
        "muscle_mass": data.muscle_mass,
        # Detailed body part measurements are PRO-only
        "biceps": data.biceps if is_pro else None,
        "chest": data.chest if is_pro else None,
        "waist": data.waist if is_pro else None,
        "thighs": data.thighs if is_pro else None,
        "shoulders": data.shoulders if is_pro else None,
        "calves": data.calves if is_pro else None,
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.body_measurements.insert_one(measurement)
    measurement.pop("_id", None)
    return measurement

@api_router.get("/measurements")
async def get_measurements(request: Request, limit: int = 60):
    user = await get_current_user(request)
    measurements = await db.body_measurements.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("date", -1).to_list(limit)
    return list(reversed(measurements))

# ===== RUNNING ROUTES =====

class RunSessionCreate(BaseModel):
    distance_km: float
    duration_seconds: int
    avg_pace: Optional[str] = None  # min/km
    calories_burned: float = 0
    route_points: List[Dict[str, float]] = []  # [{lat, lng}]

@api_router.post("/runs")
async def create_run_session(data: RunSessionCreate, request: Request):
    user = await get_current_user(request)
    pace_str = data.avg_pace
    if not pace_str and data.duration_seconds > 0 and data.distance_km > 0:
        pace_sec = data.duration_seconds / data.distance_km
        pace_min = int(pace_sec // 60)
        pace_rem = int(pace_sec % 60)
        pace_str = f"{pace_min}:{pace_rem:02d}"
    run = {
        "run_id": f"run_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "distance_km": data.distance_km,
        "duration_seconds": data.duration_seconds,
        "avg_pace": pace_str,
        "calories_burned": data.calories_burned,
        "route_points": data.route_points[:500],  # limit stored points
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.run_sessions.insert_one(run)
    run.pop("_id", None)
    await update_streak_and_xp(user["user_id"])
    return run

@api_router.get("/runs")
async def get_run_sessions(request: Request, limit: int = 20):
    user = await get_current_user(request)
    runs = await db.run_sessions.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    return runs

# ===== PROGRESS ROUTES =====

@api_router.get("/progress/nutrition")
async def get_nutrition_progress(request: Request, days: int = 7):
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        days = min(days, 7)
    user_id = user["user_id"]
    result = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        meals = await db.meals.find({"user_id": user_id, "date": date}, {"_id": 0}).to_list(100)
        total_cal = sum(m.get("total_calories", 0) for m in meals)
        total_prot = sum(m.get("total_protein", 0) for m in meals)
        total_carbs = sum(m.get("total_carbs", 0) for m in meals)
        total_fat = sum(m.get("total_fat", 0) for m in meals)
        result.append({"date": date, "calories": total_cal, "protein": total_prot, "carbs": total_carbs, "fat": total_fat})
    return list(reversed(result))

@api_router.get("/progress/volume")
async def get_volume_progress(request: Request, days: int = 30):
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        days = min(days, 7)
    user_id = user["user_id"]
    result = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        sessions = await db.workout_sessions.find({"user_id": user_id, "date": date}, {"_id": 0}).to_list(50)
        total_vol = sum(s.get("total_volume", 0) for s in sessions)
        result.append({"date": date, "volume": total_vol})
    return list(reversed(result))

@api_router.get("/progress/runs")
async def get_run_progress(request: Request, days: int = 30):
    user = await get_current_user(request)
    user_id = user["user_id"]
    start_date = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    runs = await db.run_sessions.find(
        {"user_id": user_id, "date": {"$gte": start_date}}, {"_id": 0}
    ).sort("date", 1).to_list(100)
    return runs

# ===== NOTIFICATION PREFERENCES =====

class NotificationPrefs(BaseModel):
    workout_reminder: bool = True
    workout_time: str = "07:00"
    workout_dismissed: bool = False
    meal_reminder: bool = True
    meal_times: List[str] = ["08:00", "12:00", "19:00"]
    meal_dismissed: bool = False
    streak_reminder: bool = True
    streak_time: str = "20:00"
    streak_dismissed: bool = False

@api_router.get("/notifications/preferences")
async def get_notification_prefs(request: Request):
    user = await get_current_user(request)
    prefs = await db.notification_prefs.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not prefs:
        return {
            "user_id": user["user_id"],
            "workout_reminder": True,
            "workout_time": "07:00",
            "workout_dismissed": False,
            "meal_reminder": True,
            "meal_times": ["08:00", "12:00", "19:00"],
            "meal_dismissed": False,
            "streak_reminder": True,
            "streak_time": "20:00",
            "streak_dismissed": False,
        }
    # Backward-compat: ensure dismissed flags exist
    prefs.setdefault("workout_dismissed", False)
    prefs.setdefault("meal_dismissed", False)
    prefs.setdefault("streak_dismissed", False)
    return prefs

@api_router.put("/notifications/preferences")
async def update_notification_prefs(prefs: NotificationPrefs, request: Request):
    user = await get_current_user(request)
    prefs_dict = prefs.dict()
    prefs_dict["user_id"] = user["user_id"]
    await db.notification_prefs.update_one(
        {"user_id": user["user_id"]},
        {"$set": prefs_dict},
        upsert=True
    )
    return prefs_dict


@api_router.post("/notifications/restore-defaults")
async def restore_default_reminders(request: Request):
    """Restore all dismissed default reminders so they appear again in settings."""
    user = await get_current_user(request)
    await db.notification_prefs.update_one(
        {"user_id": user["user_id"]},
        {"$set": {
            "workout_dismissed": False,
            "meal_dismissed": False,
            "streak_dismissed": False,
        }},
        upsert=True,
    )
    prefs = await db.notification_prefs.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return prefs or {"ok": True}

# ===== CUSTOM REMINDERS (user-created with name, time, days) =====

import re as _re_reminders


class CustomReminderCreate(BaseModel):
    name: str
    time: str  # "HH:MM"
    days: List[int]  # 0=Mon..6=Sun
    enabled: bool = True


class CustomReminderUpdate(BaseModel):
    name: Optional[str] = None
    time: Optional[str] = None
    days: Optional[List[int]] = None
    enabled: Optional[bool] = None


_TIME_RE = _re_reminders.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def _validate_reminder(name: str, time: str, days: List[int]):
    if not name or not name.strip():
        raise HTTPException(status_code=400, detail="name required")
    if len(name) > 60:
        raise HTTPException(status_code=400, detail="name too long (max 60)")
    if not _TIME_RE.match(time or ""):
        raise HTTPException(status_code=400, detail="invalid time, use HH:MM")
    if not days or any(d < 0 or d > 6 for d in days):
        raise HTTPException(status_code=400, detail="days must be 0-6 list")


@api_router.get("/notifications/reminders")
async def list_reminders(request: Request):
    user = await get_current_user(request)
    items = await db.custom_reminders.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", 1).to_list(100)
    return items


@api_router.post("/notifications/reminders")
async def create_reminder(body: CustomReminderCreate, request: Request):
    user = await get_current_user(request)
    _validate_reminder(body.name, body.time, body.days)
    rid = f"rem_{uuid.uuid4().hex[:10]}"
    doc = {
        "reminder_id": rid,
        "user_id": user["user_id"],
        "name": body.name.strip(),
        "time": body.time,
        "days": sorted(set(body.days)),
        "enabled": body.enabled,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.custom_reminders.insert_one(doc)
    return {k: v for k, v in doc.items() if k != "_id"}


@api_router.put("/notifications/reminders/{reminder_id}")
async def update_reminder(reminder_id: str, body: CustomReminderUpdate, request: Request):
    user = await get_current_user(request)
    existing = await db.custom_reminders.find_one(
        {"reminder_id": reminder_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="reminder not found")
    upd: Dict[str, Any] = {}
    if body.name is not None:
        if not body.name.strip():
            raise HTTPException(status_code=400, detail="name required")
        upd["name"] = body.name.strip()
    if body.time is not None:
        if not _TIME_RE.match(body.time):
            raise HTTPException(status_code=400, detail="invalid time")
        upd["time"] = body.time
    if body.days is not None:
        if not body.days or any(d < 0 or d > 6 for d in body.days):
            raise HTTPException(status_code=400, detail="invalid days")
        upd["days"] = sorted(set(body.days))
    if body.enabled is not None:
        upd["enabled"] = body.enabled
    if upd:
        await db.custom_reminders.update_one(
            {"reminder_id": reminder_id, "user_id": user["user_id"]},
            {"$set": upd},
        )
    final = await db.custom_reminders.find_one(
        {"reminder_id": reminder_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    return final


@api_router.delete("/notifications/reminders/{reminder_id}")
async def delete_reminder(reminder_id: str, request: Request):
    user = await get_current_user(request)
    res = await db.custom_reminders.delete_one(
        {"reminder_id": reminder_id, "user_id": user["user_id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="reminder not found")
    return {"deleted": True}


# =============================================================
# In-app Notifications — unread badge / mark-as-read
# =============================================================

@api_router.get("/notifications/unread-count")
async def notifications_unread_count(request: Request):
    """Return the number of unread in-app notifications.

    Currently sources from:
      - Newly unlocked achievements (since user last opened the inbox).

    Tracked via user.last_seen_unlocked_count: int (default 0).
    """
    user = await get_current_user(request)
    metrics = await _compute_user_metrics(user["user_id"])
    is_pro = bool(user.get("is_pro", False))
    unlocked_total = 0
    for idx, ach in enumerate(ACHIEVEMENTS):
        metric_value = metrics.get(ach["trigger"], 0) or 0
        threshold = ach["threshold"]
        is_pro_locked = (ach.get("pro_only", False) and not is_pro)
        if (metric_value >= threshold) and not is_pro_locked:
            unlocked_total += 1
    last_seen = int(user.get("last_seen_unlocked_count", 0) or 0)
    unread = max(0, unlocked_total - last_seen)
    return {
        "unread": unread,
        "unlocked_total": unlocked_total,
        "last_seen": last_seen,
    }


@api_router.post("/notifications/mark-all-read")
async def notifications_mark_all_read(request: Request):
    """Mark all current notifications as read by snapshotting the unlocked count."""
    user = await get_current_user(request)
    metrics = await _compute_user_metrics(user["user_id"])
    is_pro = bool(user.get("is_pro", False))
    unlocked_total = 0
    for idx, ach in enumerate(ACHIEVEMENTS):
        metric_value = metrics.get(ach["trigger"], 0) or 0
        threshold = ach["threshold"]
        is_pro_locked = (ach.get("pro_only", False) and not is_pro)
        if (metric_value >= threshold) and not is_pro_locked:
            unlocked_total += 1
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"last_seen_unlocked_count": unlocked_total}},
    )
    return {"unread": 0, "last_seen": unlocked_total}


# =============================================================
# Muscle Recovery — dedicated endpoint (also available embedded
# inside /api/dashboard/training-pulse).
# =============================================================

@api_router.get("/recovery")
async def get_muscle_recovery(request: Request):
    """Per-muscle recovery state based on most recent training session.

    Returns: {
      muscles: [
        { name, label, status: 'ready'|'resting',
          hours_ago, recovery_hours, ready_in_hours }
      ]
    }
    Status semantics: 'ready' once `hours_ago >= RECOVERY_HOURS[muscle]`.
    """
    user = await get_current_user(request)
    # Pull last 14d of sessions to find the most recent training of each muscle
    since = (datetime.now(timezone.utc) - timedelta(days=14)).isoformat()
    sessions = await db.workout_sessions.find(
        {"user_id": user["user_id"], "created_at": {"$gte": since}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(200)

    muscle_last: dict = {}
    for s in sessions:
        date_str = s.get("date") or ""
        created = s.get("created_at") or (date_str + "T12:00:00+00:00")
        exercises = s.get("exercises") or []
        if not exercises and s.get("workout_id"):
            wk = await db.workouts.find_one({"workout_id": s["workout_id"]}, {"_id": 0})
            if wk:
                exercises = [{"name": e.get("name")} for e in wk.get("exercises", [])]
        for ex in exercises:
            ex_name = ex.get("exercise_name") or ex.get("name") or ""
            for m in lookup_muscles(ex_name).keys():
                cur_iso = muscle_last.get(m)
                if not cur_iso or created > cur_iso:
                    muscle_last[m] = created

    now = datetime.now(timezone.utc)
    out = []
    for m, hrs in RECOVERY_HOURS.items():
        last_iso = muscle_last.get(m)
        if not last_iso:
            out.append({
                "muscle": m,
                "name": MUSCLE_LABELS_PT[m],
                "label": MUSCLE_LABELS_PT[m],
                "status": "ready",
                "hours_ago": None,
                "recovery_hours": hrs,
                "ready_in_hours": 0,
            })
            continue
        try:
            last_dt = datetime.fromisoformat(last_iso.replace("Z", "+00:00"))
            if last_dt.tzinfo is None:
                last_dt = last_dt.replace(tzinfo=timezone.utc)
        except Exception:
            out.append({
                "muscle": m,
                "name": MUSCLE_LABELS_PT[m],
                "label": MUSCLE_LABELS_PT[m],
                "status": "ready",
                "hours_ago": None,
                "recovery_hours": hrs,
                "ready_in_hours": 0,
            })
            continue
        hours_ago = (now - last_dt).total_seconds() / 3600
        status = "ready" if hours_ago >= hrs else "resting"
        out.append({
            "muscle": m,
            "name": MUSCLE_LABELS_PT[m],
            "label": MUSCLE_LABELS_PT[m],
            "status": status,
            "hours_ago": round(hours_ago, 1),
            "recovery_hours": hrs,
            "ready_in_hours": max(0, round(hrs - hours_ago, 1)),
        })

    # Sort: resting first (most recently trained / closest to ready), then ready
    out.sort(key=lambda r: (
        0 if r["status"] == "resting" else 1,
        r["ready_in_hours"] if r["status"] == "resting" else (r["hours_ago"] or 0),
    ))
    return {"muscles": out}



# =============================================================
# Weekly Schedule (Calendário) — repeating weekly agenda
# =============================================================

# Day keys used by the frontend (segunda..domingo, Portuguese-safe)
VALID_DAY_KEYS = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
VALID_SCHEDULE_TYPES = {"workout", "running", "rest"}

# Python weekday() returns 0=Monday .. 6=Sunday
WEEKDAY_TO_KEY = {0: "mon", 1: "tue", 2: "wed", 3: "thu", 4: "fri", 5: "sat", 6: "sun"}


class ScheduleItem(BaseModel):
    type: str  # "workout" | "running" | "rest"
    workout_id: Optional[str] = None
    workout_name: Optional[str] = None


class ScheduleUpdate(BaseModel):
    schedule: Dict[str, Optional[ScheduleItem]]  # key = "mon","tue"...
    repeat_weekly: bool = True


def _empty_schedule() -> Dict[str, None]:
    return {k: None for k in ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]}


@api_router.get("/schedule")
async def get_schedule(request: Request):
    user = await get_current_user(request)
    doc = await db.schedules.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        return {"schedule": _empty_schedule(), "repeat_weekly": True}
    # Ensure all 7 keys exist
    sched = doc.get("schedule") or {}
    merged = _empty_schedule()
    for k, v in sched.items():
        if k in VALID_DAY_KEYS:
            merged[k] = v
    return {
        "schedule": merged,
        "repeat_weekly": doc.get("repeat_weekly", True),
    }


@api_router.put("/schedule")
async def update_schedule(body: ScheduleUpdate, request: Request):
    user = await get_current_user(request)
    # Validate input
    clean_schedule: Dict[str, Any] = {}
    for k in ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]:
        v = body.schedule.get(k)
        if v is None:
            clean_schedule[k] = None
            continue
        if v.type not in VALID_SCHEDULE_TYPES:
            raise HTTPException(status_code=400, detail=f"Invalid type for {k}")
        item = {"type": v.type}
        if v.type == "workout":
            if not v.workout_id:
                raise HTTPException(status_code=400, detail=f"workout_id required for {k}")
            # Verify workout exists and belongs to user
            w = await db.workouts.find_one(
                {"workout_id": v.workout_id, "user_id": user["user_id"]}, {"_id": 0}
            )
            if not w:
                raise HTTPException(status_code=404, detail=f"workout not found for {k}")
            item["workout_id"] = v.workout_id
            item["workout_name"] = w.get("name", v.workout_name or "Treino")
        clean_schedule[k] = item

    await db.schedules.update_one(
        {"user_id": user["user_id"]},
        {
            "$set": {
                "user_id": user["user_id"],
                "schedule": clean_schedule,
                "repeat_weekly": body.repeat_weekly,
                "updated_at": datetime.utcnow(),
            }
        },
        upsert=True,
    )
    return {"schedule": clean_schedule, "repeat_weekly": body.repeat_weekly}


@api_router.get("/schedule/today")
async def get_schedule_today(request: Request):
    """Returns today's scheduled item for Dashboard widget."""
    user = await get_current_user(request)
    today_key = WEEKDAY_TO_KEY[datetime.utcnow().weekday()]
    doc = await db.schedules.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        return {"day": today_key, "item": None}
    sched = doc.get("schedule") or {}
    item = sched.get(today_key)
    # If it's a workout and we have the id, hydrate full workout for quick start
    if item and item.get("type") == "workout" and item.get("workout_id"):
        w = await db.workouts.find_one(
            {"workout_id": item["workout_id"], "user_id": user["user_id"]}, {"_id": 0}
        )
        if w:
            item = {
                **item,
                "workout_name": w.get("name", item.get("workout_name")),
                "workout": w,
            }
    return {"day": today_key, "item": item}


# =============================================================
# PR Detector (FREE) + Plateau Detector (PRO)
# =============================================================


@api_router.get("/prs")
async def list_prs(request: Request):
    """List all personal records for the user, sorted by most recent."""
    user = await get_current_user(request)
    docs = await db.personal_records.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(500)
    # Sort by latest date (weight_date or e1rm_date or date)
    def _latest(d: Dict[str, Any]) -> str:
        return d.get("weight_date") or d.get("e1rm_date") or d.get("date") or ""
    docs.sort(key=_latest, reverse=True)
    return docs


@api_router.get("/prs/recent")
async def recent_prs(request: Request, days: int = 30):
    """Return PRs hit in the last N days (from session prs_hit array)."""
    user = await get_current_user(request)
    start = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    sessions = await db.workout_sessions.find(
        {
            "user_id": user["user_id"],
            "created_at": {"$gte": start},
            "prs_hit": {"$exists": True, "$ne": []},
        },
        {"_id": 0, "prs_hit": 1, "created_at": 1, "session_id": 1, "workout_name": 1},
    ).sort("created_at", -1).to_list(100)
    out: List[Dict[str, Any]] = []
    for s in sessions:
        for pr in s.get("prs_hit", []) or []:
            out.append({
                **pr,
                "session_id": s.get("session_id"),
                "workout_name": s.get("workout_name"),
                "created_at": s.get("created_at"),
            })
    return out


# ---- Plateau Detection (PRO ONLY) ----

# Compound lifts get larger plateau-tolerance windows
_COMPOUND_KEYWORDS = [
    "supino", "agachamento", "levantamento terra", "deadlift", "squat",
    "barra fixa", "remada", "puxada", "desenvolvimento", "stiff", "leg press",
    "front squat", "back squat", "hip thrust",
]


def _is_compound(name: str) -> bool:
    n = name.lower()
    return any(k in n for k in _COMPOUND_KEYWORDS)


@api_router.get("/insights/plateaus")
async def insights_plateaus(request: Request, weeks: int = 6):
    """Pro-only. Detects exercises in plateau by analyzing top-set trend across last sessions."""
    user = await get_current_user(request)
    if not user.get("is_pro"):
        raise HTTPException(status_code=403, detail="PRO_ONLY")
    start = (datetime.now(timezone.utc) - timedelta(weeks=weeks)).isoformat()
    sessions = await db.workout_sessions.find(
        {"user_id": user["user_id"], "created_at": {"$gte": start}}, {"_id": 0}
    ).sort("created_at", 1).to_list(500)
    # Group top sets by exercise name (case-insensitive)
    by_ex: Dict[str, List[Dict[str, Any]]] = {}
    for s in sessions:
        for ex in s.get("exercises", []) or []:
            comp = [st for st in ex.get("sets", []) if st.get("completed")]
            if not comp:
                continue
            top = max(comp, key=lambda st: st.get("weight", 0))
            avg_rpe_vals = [st.get("rpe") for st in comp if st.get("rpe") is not None]
            avg_rpe = sum(avg_rpe_vals) / len(avg_rpe_vals) if avg_rpe_vals else None
            key = (ex.get("exercise_name") or "").lower().strip()
            if not key:
                continue
            by_ex.setdefault(key, []).append({
                "exercise_name": ex.get("exercise_name"),
                "weight": top.get("weight", 0),
                "reps": top.get("reps", 0),
                "avg_rpe": avg_rpe,
                "date": s.get("date") or s.get("created_at", "")[:10],
                "created_at": s.get("created_at"),
            })

    plateaus: List[Dict[str, Any]] = []
    for key, hist in by_ex.items():
        if len(hist) < 3:
            continue
        # Use last up-to-7 sessions
        recent = hist[-7:]
        if len(recent) < 3:
            continue
        last = recent[-1]
        # Plateau if last 3+ sessions have <= weight (no PR) and similar reps
        n_stuck = 1
        for prev in reversed(recent[:-1]):
            same_or_lower_w = prev["weight"] >= last["weight"]
            similar_reps = abs(prev["reps"] - last["reps"]) <= 1
            if same_or_lower_w and similar_reps:
                n_stuck += 1
            else:
                break
        if n_stuck < 3:
            continue
        severity = "light" if n_stuck == 3 else "medium" if n_stuck <= 5 else "severe"
        # Determine suggestion
        rpe_vals = [r["avg_rpe"] for r in recent if r["avg_rpe"] is not None]
        avg_rpe_recent = sum(rpe_vals) / len(rpe_vals) if rpe_vals else None
        if severity == "severe" and avg_rpe_recent and avg_rpe_recent >= 9:
            sugg_type = "rest"
            suggestion = f"Você está em overreaching no {last['exercise_name']}. Tire 4-7 dias de descanso desse exercício."
        elif severity in ("medium", "severe"):
            new_w = round((last["weight"] * 0.85) / 2.5) * 2.5
            sugg_type = "deload"
            suggestion = f"Faça uma semana de deload no {last['exercise_name']}: {new_w}kg × {last['reps'] + 2} reps."
        else:
            inc = 2.5 if _is_compound(last["exercise_name"]) else 1.25
            sugg_type = "small_increase"
            suggestion = f"Tente +{inc}kg ou +1 rep na próxima sessão de {last['exercise_name']}."
        plateaus.append({
            "exercise_name": last["exercise_name"],
            "severity": severity,
            "sessions_stuck": n_stuck,
            "current_weight": last["weight"],
            "current_reps": last["reps"],
            "avg_rpe": round(avg_rpe_recent, 1) if avg_rpe_recent else None,
            "suggestion_type": sugg_type,
            "suggestion": suggestion,
            "trend": [{"weight": r["weight"], "reps": r["reps"], "date": r["date"]} for r in recent],
        })
    # Most severe first
    sev_order = {"severe": 0, "medium": 1, "light": 2}
    plateaus.sort(key=lambda p: (sev_order[p["severity"]], -p["sessions_stuck"]))
    return {"plateaus": plateaus, "weeks_analyzed": weeks}





# Include the router (after coach endpoints below)

# ===== AI PERSONAL TRAINER CHAT =====
# GPT-5.2 powered conversational coach with real user context
# Free: 3 messages/day | Pro: unlimited

async def _build_coach_context(user: dict) -> str:
    """Gather user's recent fitness data to inject into the AI prompt."""
    uid = user["user_id"]
    now = datetime.now(timezone.utc)
    today_iso = now.date().isoformat()
    seven_days_ago = (now - timedelta(days=7)).isoformat()

    # Profile basics
    profile = {
        "name": user.get("name", "Atleta"),
        "weight_kg": user.get("weight_kg"),
        "height_cm": user.get("height_cm"),
        "age": user.get("age"),
        "level": user.get("level", "intermediate"),
        "goal": user.get("goal", "hypertrophy"),
        "body_fat_pct": user.get("body_fat_pct"),
        "is_pro": bool(user.get("is_pro")),
    }

    # Last 7 days workouts
    sessions = await db.workout_sessions.find(
        {"user_id": uid, "completed_at": {"$gte": seven_days_ago}},
        {"_id": 0, "exercises": 1, "completed_at": 1, "name": 1},
    ).sort("completed_at", -1).to_list(20)
    recent_workouts = []
    total_volume = 0
    for s in sessions[:5]:
        ex_count = len(s.get("exercises", []))
        recent_workouts.append({
            "name": s.get("name", "Treino"),
            "date": s.get("completed_at", "")[:10],
            "exercises": ex_count,
        })
        for ex in s.get("exercises", []):
            for st in ex.get("sets", []):
                total_volume += float(st.get("weight", 0) or 0) * int(st.get("reps", 0) or 0)
    workouts_summary = {
        "count_7d": len(sessions),
        "total_volume_7d_kg": round(total_volume, 1),
        "recent": recent_workouts,
    }

    # Nutrition today
    meals = await db.meals.find({"user_id": uid, "date": today_iso}, {"_id": 0}).to_list(50)
    n_total = {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}
    for m in meals:
        n_total["calories"] += float(m.get("calories", 0) or 0)
        n_total["protein"] += float(m.get("protein", 0) or 0)
        n_total["carbs"] += float(m.get("carbs", 0) or 0)
        n_total["fat"] += float(m.get("fat", 0) or 0)
    n_goals = user.get("nutrition_goals", {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70})
    nutrition_today = {
        "consumed": {k: round(v, 1) for k, v in n_total.items()},
        "goals": n_goals,
        "remaining_kcal": round(n_goals.get("calories", 2000) - n_total["calories"], 0),
    }

    # Active goals
    g_raw = await db.weekly_goals.find(
        {"user_id": uid, "completed_at": None},
        {"_id": 0, "name": 1, "type": 1, "target": 1},
    ).to_list(20)
    active_goals = [g.get("name") or g.get("type", "Meta") for g in g_raw]

    # Water today
    w = await db.water_logs.find_one({"user_id": uid, "date": today_iso}, {"_id": 0, "cups": 1})
    water_cups = (w or {}).get("cups", 0)

    # Streak
    streak = user.get("current_streak_days", 0)

    # Build context text (compact, focused)
    weight_str = f"{profile['weight_kg']}kg" if profile['weight_kg'] else "n/a"
    height_str = f"{profile['height_cm']}cm" if profile['height_cm'] else "n/a"
    bf_str = f"{profile['body_fat_pct']}%" if profile.get('body_fat_pct') else "n/a"

    ctx = f"""[CONTEXTO DO USUÁRIO — {profile['name']}]
- Perfil: {weight_str}, {height_str}, {profile['age'] or '?'}a, BF: {bf_str}
- Nível: {profile['level']} | Objetivo: {profile['goal']} | Pro: {profile['is_pro']}
- Streak atual: {streak} dia(s)

[TREINOS — últimos 7 dias]
- Total de sessões: {workouts_summary['count_7d']}
- Volume total: {workouts_summary['total_volume_7d_kg']}kg
- Recentes: {recent_workouts[:3] if recent_workouts else 'nenhum'}

[NUTRIÇÃO HOJE]
- Consumido: {n_total['calories']:.0f} kcal | P: {n_total['protein']:.0f}g | C: {n_total['carbs']:.0f}g | G: {n_total['fat']:.0f}g
- Meta: {n_goals['calories']} kcal | P: {n_goals['protein']}g | C: {n_goals['carbs']}g | G: {n_goals['fat']}g
- Restam: {nutrition_today['remaining_kcal']:.0f} kcal

[METAS ATIVAS]
- {', '.join(active_goals) if active_goals else 'nenhuma'}

[OUTROS]
- Água hoje: {water_cups} copos
"""
    return ctx


COACH_SYSTEM_PROMPT_BASE = """Você é o "Coach FitKeep", um personal trainer e nutricionista virtual experiente, falando português brasileiro (pt-BR).

REGRAS:
1. Responda de forma direta, prática e motivadora — como um coach experiente, não um chatbot genérico.
2. SEMPRE use os dados do CONTEXTO DO USUÁRIO para personalizar suas respostas.
3. Cite números reais quando relevante (ex: "Você consumiu 1850 kcal hoje, faltam 550").
4. Respostas curtas: 2-4 parágrafos no máximo. Use bullets quando útil.
5. Se faltar dado para responder com precisão, diga claramente o que precisa ser registrado.
6. NÃO dê conselhos médicos. Em caso de dor/lesão, recomende profissional de saúde.
7. Tom: amigável, motivador, sem ser exagerado. Trate o usuário pelo primeiro nome quando souber.
"""


@api_router.get("/ai/coach/quota")
async def coach_quota(request: Request):
    """How many coach messages user has left today."""
    user = await get_current_user(request)
    if user.get("is_pro"):
        return {"is_pro": True, "limit": -1, "used": 0, "remaining": -1}
    today_iso = datetime.now(timezone.utc).date().isoformat()
    used = await db.coach_chats.count_documents({
        "user_id": user["user_id"],
        "role": "user",
        "date": today_iso,
    })
    limit = 3
    return {"is_pro": False, "limit": limit, "used": used, "remaining": max(0, limit - used)}


@api_router.get("/ai/coach/history")
async def coach_history(request: Request, limit: int = 50):
    """Last N coach chat messages (oldest first)."""
    user = await get_current_user(request)
    msgs = await db.coach_chats.find(
        {"user_id": user["user_id"]},
        {"_id": 0, "user_id": 0},
    ).sort("created_at", -1).to_list(min(limit, 100))
    msgs.reverse()
    return {"messages": msgs}


@api_router.delete("/ai/coach/history")
async def coach_clear_history(request: Request):
    user = await get_current_user(request)
    res = await db.coach_chats.delete_many({"user_id": user["user_id"]})
    return {"ok": True, "deleted": res.deleted_count}


@api_router.post("/ai/coach/chat")
async def coach_chat(request: Request):
    """Send a message to the AI coach and get a contextual reply.
    Body: {"message": "..."}"""
    user = await get_current_user(request)
    body = await request.json()
    message = (body.get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Mensagem vazia")
    if len(message) > 1000:
        raise HTTPException(status_code=400, detail="Mensagem muito longa (max 1000 chars)")

    today_iso = datetime.now(timezone.utc).date().isoformat()
    now_iso = datetime.now(timezone.utc).isoformat()

    # Free quota check (3/day)
    if not user.get("is_pro"):
        used = await db.coach_chats.count_documents({
            "user_id": user["user_id"],
            "role": "user",
            "date": today_iso,
        })
        if used >= 3:
            raise HTTPException(status_code=403, detail="COACH_QUOTA_EXCEEDED")

    # Save user message immediately
    user_msg = {
        "user_id": user["user_id"],
        "role": "user",
        "content": message,
        "date": today_iso,
        "created_at": now_iso,
    }
    await db.coach_chats.insert_one(user_msg)

    # Build context
    try:
        context_text = await _build_coach_context(user)
    except Exception as e:
        logger.warning(f"Coach context build failed: {e}")
        context_text = "[CONTEXTO INDISPONÍVEL]"

    # Get last 6 messages for short conversational memory (excluding the one we just inserted)
    history = await db.coach_chats.find(
        {"user_id": user["user_id"]},
        {"_id": 0, "role": 1, "content": 1},
    ).sort("created_at", -1).to_list(7)
    history.reverse()
    # Drop the just-inserted user message from history (we'll send it fresh)
    if history and history[-1].get("content") == message:
        history = history[:-1]

    # Call GPT-5.2 via Emergent Integrations
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI module not available: {e}")
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="EMERGENT_LLM_KEY missing")

    system_msg = COACH_SYSTEM_PROMPT_BASE + "\n\n" + context_text

    chat = LlmChat(
        api_key=api_key,
        session_id=f"coach-{user['user_id']}-{today_iso}",
        system_message=system_msg,
    ).with_model("openai", "gpt-5.2")

    # Build the full prompt: include short history if any
    if history:
        hist_lines = []
        for h in history[-6:]:
            who = "Usuário" if h.get("role") == "user" else "Coach"
            hist_lines.append(f"{who}: {h.get('content', '')}")
        full_prompt = "Histórico recente da conversa:\n" + "\n".join(hist_lines) + f"\n\nNova mensagem do usuário: {message}"
    else:
        full_prompt = message

    try:
        reply = await chat.send_message(UserMessage(text=full_prompt))
        reply_text = reply if isinstance(reply, str) else str(reply)
    except Exception as e:
        logger.error(f"Coach LLM error: {e}")
        # Roll back the user message so they don't lose quota on error
        await db.coach_chats.delete_one({"created_at": now_iso, "user_id": user["user_id"], "role": "user"})
        raise HTTPException(status_code=500, detail=f"Falha ao gerar resposta: {str(e)[:100]}")

    # Save assistant reply
    assistant_msg = {
        "user_id": user["user_id"],
        "role": "assistant",
        "content": reply_text.strip(),
        "date": today_iso,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.coach_chats.insert_one(assistant_msg)

    return {
        "reply": reply_text.strip(),
        "user_message": {k: v for k, v in user_msg.items() if k not in ("user_id", "_id")},
        "assistant_message": {k: v for k, v in assistant_msg.items() if k not in ("user_id", "_id")},
    }


# ===== END AI COACH =====


# ===== HEALTH CONNECT (wearable sync) =====
from health_connect_routes import build_health_router
health_router = build_health_router(db, get_current_user)


# Include the router (now includes coach endpoints)
app.include_router(api_router)
app.include_router(health_router)

# Pro monetization features (Readiness, Running Plan, Post-Run Analysis, Weekly Insights)
from pro_features import build_pro_router
pro_router = build_pro_router(db, get_current_user)
api_router_pro = APIRouter(prefix="/api")
api_router_pro.include_router(pro_router)
app.include_router(api_router_pro)


app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
