"""Nutrition routes: meals CRUD, daily totals, goals, dashboard summary.

Combines what was the NUTRITION ROUTES + DASHBOARD ROUTES blocks of
server.py. Both touch the same meal-aggregation logic.
"""
import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import APIRouter, HTTPException, Request

from core.auth import get_current_user
from core.db import db
from models import MealCreate, NutritionGoals

router = APIRouter()


# ===== MEALS / NUTRITION =====

@router.post("/meals")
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
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.meals.insert_one(meal)
    meal.pop("_id", None)
    return meal


@router.get("/meals")
async def get_meals(request: Request, date: Optional[str] = None):
    user = await get_current_user(request)
    query = {"user_id": user["user_id"]}
    if date:
        query["date"] = date
    meals = await db.meals.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    return meals


@router.delete("/meals/{meal_id}")
async def delete_meal(meal_id: str, request: Request):
    user = await get_current_user(request)
    result = await db.meals.delete_one({"meal_id": meal_id, "user_id": user["user_id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Meal not found")
    return {"message": "Deleted"}


@router.get("/nutrition/daily")
async def get_daily_nutrition(request: Request, date: Optional[str] = None):
    user = await get_current_user(request)
    date = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    meals = await db.meals.find(
        {"user_id": user["user_id"], "date": date}, {"_id": 0}
    ).to_list(100)
    totals = {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}
    for m in meals:
        # Prefer top-level totals; fallback to summing items[] for legacy records
        if "total_calories" in m or "total_protein" in m:
            totals["calories"] += m.get("total_calories", 0) or 0
            totals["protein"] += m.get("total_protein", 0) or 0
            totals["carbs"] += m.get("total_carbs", 0) or 0
            totals["fat"] += m.get("total_fat", 0) or 0
        else:
            for it in m.get("items") or []:
                totals["calories"] += it.get("calories", 0) or 0
                totals["protein"] += it.get("protein", 0) or 0
                totals["carbs"] += it.get("carbs", 0) or 0
                totals["fat"] += it.get("fat", 0) or 0
    user_goals = user.get(
        "nutrition_goals",
        {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70},
    )
    return {"date": date, "totals": totals, "goals": user_goals, "meals": meals}


@router.put("/nutrition/goals")
async def update_nutrition_goals(goals: NutritionGoals, request: Request):
    user = await get_current_user(request)
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"nutrition_goals": goals.dict()}},
    )
    return goals.dict()


# ===== DASHBOARD =====

@router.get("/dashboard")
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
    today_meals = await db.meals.find(
        {"user_id": user_id, "date": today}, {"_id": 0}
    ).to_list(50)
    today_calories = 0
    today_protein = 0
    for m in today_meals:
        if "total_calories" in m or "total_protein" in m:
            today_calories += m.get("total_calories", 0) or 0
            today_protein += m.get("total_protein", 0) or 0
        else:
            for it in m.get("items") or []:
                today_calories += it.get("calories", 0) or 0
                today_protein += it.get("protein", 0) or 0
    # Streak and level
    streak = user.get("streak", 0)
    level = user.get("level", 1)
    xp = user.get("xp", 0)
    level_names = [
        "Novato", "Iniciante", "Regular", "Intermediário", "Avançado",
        "Elite", "Mestre", "Lendário", "Imortal", "Divino",
    ]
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
        "nutrition_goals": user.get(
            "nutrition_goals",
            {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70},
        ),
    }
