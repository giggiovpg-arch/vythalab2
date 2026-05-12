"""Weekly schedule (calendário) endpoints.

Schema evolved: each day now holds a LIST of items so users can stack multiple
workouts/runs in the same day. "rest" is mutually exclusive (a rest day must
have no workout/run, and a day with any workout/run cannot be marked as rest).

Backward compatibility: legacy docs storing a single ScheduleItem per day are
auto-migrated to a single-element list on read.
"""
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from core.auth import get_current_user
from core.db import db

router = APIRouter()

# Day keys used by the frontend
VALID_DAY_KEYS = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
VALID_SCHEDULE_TYPES = {"workout", "running", "rest"}
DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]

# Python weekday() returns 0=Monday .. 6=Sunday
WEEKDAY_TO_KEY = {0: "mon", 1: "tue", 2: "wed", 3: "thu", 4: "fri", 5: "sat", 6: "sun"}


class ScheduleItem(BaseModel):
    type: str  # "workout" | "running" | "rest"
    workout_id: Optional[str] = None
    workout_name: Optional[str] = None


class ScheduleUpdate(BaseModel):
    # Each day key maps to a LIST of items.
    schedule: Dict[str, List[ScheduleItem]]
    repeat_weekly: bool = True


def _empty_schedule() -> Dict[str, List]:
    return {k: [] for k in DAY_ORDER}


def _normalize_day_value(raw: Any) -> List[Dict[str, Any]]:
    """Accept legacy single-item dicts and convert to list-of-items."""
    if raw is None:
        return []
    if isinstance(raw, list):
        return [x for x in raw if isinstance(x, dict)]
    if isinstance(raw, dict):
        # legacy single item
        return [raw]
    return []


@router.get("/schedule")
async def get_schedule(request: Request):
    user = await get_current_user(request)
    doc = await db.schedules.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        return {"schedule": _empty_schedule(), "repeat_weekly": True}
    sched_raw = doc.get("schedule") or {}
    merged = _empty_schedule()
    for k in DAY_ORDER:
        merged[k] = _normalize_day_value(sched_raw.get(k))
    return {
        "schedule": merged,
        "repeat_weekly": doc.get("repeat_weekly", True),
    }


@router.put("/schedule")
async def update_schedule(body: ScheduleUpdate, request: Request):
    user = await get_current_user(request)
    clean_schedule: Dict[str, List[Dict[str, Any]]] = {}
    for k in DAY_ORDER:
        items_in = body.schedule.get(k) or []
        clean_items: List[Dict[str, Any]] = []

        # Detect mutual-exclusion between rest and activity
        has_rest = any(i.type == "rest" for i in items_in)
        has_activity = any(i.type in {"workout", "running"} for i in items_in)
        if has_rest and has_activity:
            raise HTTPException(
                status_code=400,
                detail=f"{k}: dia de Descanso não pode conter Treino ou Corrida.",
            )

        for v in items_in:
            if v.type not in VALID_SCHEDULE_TYPES:
                raise HTTPException(status_code=400, detail=f"Invalid type for {k}")
            item: Dict[str, Any] = {"type": v.type}
            if v.type == "workout":
                if not v.workout_id:
                    raise HTTPException(status_code=400, detail=f"workout_id required for {k}")
                w = await db.workouts.find_one(
                    {"workout_id": v.workout_id, "user_id": user["user_id"]}, {"_id": 0}
                )
                if not w:
                    raise HTTPException(status_code=404, detail=f"workout not found for {k}")
                item["workout_id"] = v.workout_id
                item["workout_name"] = w.get("name", v.workout_name or "Treino")
            clean_items.append(item)

        # Collapse multiple "rest" entries to just one
        if has_rest:
            clean_items = [{"type": "rest"}]

        clean_schedule[k] = clean_items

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
    """Returns today's scheduled items list for Dashboard widget.

    Response: {day, items: [hydrated_item, ...], item: legacy_first_item}
    The single-item `item` key is kept for backward compatibility with older
    frontends.
    """
    user = await get_current_user(request)
    today_key = WEEKDAY_TO_KEY[datetime.utcnow().weekday()]
    doc = await db.schedules.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        return {"day": today_key, "items": [], "item": None}
    sched = doc.get("schedule") or {}
    raw = _normalize_day_value(sched.get(today_key))

    hydrated: List[Dict[str, Any]] = []
    for item in raw:
        if item.get("type") == "workout" and item.get("workout_id"):
            w = await db.workouts.find_one(
                {"workout_id": item["workout_id"], "user_id": user["user_id"]}, {"_id": 0}
            )
            if w:
                hydrated.append({
                    **item,
                    "workout_name": w.get("name", item.get("workout_name")),
                    "workout": w,
                })
                continue
        hydrated.append(item)

    return {
        "day": today_key,
        "items": hydrated,
        "item": hydrated[0] if hydrated else None,  # backward compat
    }
