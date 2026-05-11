"""Running session endpoints.

Extracted from server.py (RUNNING ROUTES). Calls into core.gamification to
bump streak/XP after a successful run.
"""
import uuid
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

from core.auth import get_current_user
from core.db import db
from core.gamification import update_streak_and_xp

router = APIRouter()


class RunSessionCreate(BaseModel):
    distance_km: float
    duration_seconds: int
    avg_pace: Optional[str] = None  # min/km
    calories_burned: float = 0
    route_points: List[Dict[str, float]] = []  # [{lat, lng}]


@router.post("/runs")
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
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.run_sessions.insert_one(run)
    run.pop("_id", None)
    await update_streak_and_xp(user["user_id"])
    return run


@router.get("/runs")
async def get_run_sessions(request: Request, limit: int = 20):
    user = await get_current_user(request)
    runs = await db.run_sessions.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    return runs
