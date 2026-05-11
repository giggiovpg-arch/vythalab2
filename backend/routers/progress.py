"""Progress aggregations (nutrition / volume / runs).

Extracted from server.py (PROGRESS ROUTES).
"""
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Request

from core.auth import get_current_user
from core.db import db

router = APIRouter()


@router.get("/progress/nutrition")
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
        result.append({
            "date": date,
            "calories": total_cal,
            "protein": total_prot,
            "carbs": total_carbs,
            "fat": total_fat,
        })
    return list(reversed(result))


@router.get("/progress/volume")
async def get_volume_progress(request: Request, days: int = 30):
    user = await get_current_user(request)
    if not user.get("is_pro", False):
        days = min(days, 7)
    user_id = user["user_id"]
    result = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        sessions = await db.workout_sessions.find(
            {"user_id": user_id, "date": date}, {"_id": 0}
        ).to_list(50)
        total_vol = sum(s.get("total_volume", 0) for s in sessions)
        result.append({"date": date, "volume": total_vol})
    return list(reversed(result))


@router.get("/progress/runs")
async def get_run_progress(request: Request, days: int = 30):
    user = await get_current_user(request)
    user_id = user["user_id"]
    start_date = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    runs = await db.run_sessions.find(
        {"user_id": user_id, "date": {"$gte": start_date}}, {"_id": 0}
    ).sort("date", 1).to_list(100)
    return runs
