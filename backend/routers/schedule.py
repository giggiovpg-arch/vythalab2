"""Weekly schedule (calendário) endpoints.

Extracted from server.py (Weekly Schedule section).
"""
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from core.auth import get_current_user
from core.db import db

router = APIRouter()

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


@router.get("/schedule")
async def get_schedule(request: Request):
    user = await get_current_user(request)
    doc = await db.schedules.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        return {"schedule": _empty_schedule(), "repeat_weekly": True}
    sched = doc.get("schedule") or {}
    merged = _empty_schedule()
    for k, v in sched.items():
        if k in VALID_DAY_KEYS:
            merged[k] = v
    return {
        "schedule": merged,
        "repeat_weekly": doc.get("repeat_weekly", True),
    }


@router.put("/schedule")
async def update_schedule(body: ScheduleUpdate, request: Request):
    user = await get_current_user(request)
    clean_schedule: Dict[str, Any] = {}
    for k in ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]:
        v = body.schedule.get(k)
        if v is None:
            clean_schedule[k] = None
            continue
        if v.type not in VALID_SCHEDULE_TYPES:
            raise HTTPException(status_code=400, detail=f"Invalid type for {k}")
        item: Dict[str, Any] = {"type": v.type}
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


@router.get("/schedule/today")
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
