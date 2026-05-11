"""Notification preferences and custom reminders.

Does NOT include /notifications/unread-count and /notifications/mark-all-read
because those depend on _compute_user_metrics + ACHIEVEMENTS, which still
live in server.py.

Extracted from server.py (NOTIFICATION PREFERENCES + CUSTOM REMINDERS).
"""
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from core.auth import get_current_user
from core.db import db

router = APIRouter()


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


@router.get("/notifications/preferences")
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
    prefs.setdefault("workout_dismissed", False)
    prefs.setdefault("meal_dismissed", False)
    prefs.setdefault("streak_dismissed", False)
    return prefs


@router.put("/notifications/preferences")
async def update_notification_prefs(prefs: NotificationPrefs, request: Request):
    user = await get_current_user(request)
    prefs_dict = prefs.dict()
    prefs_dict["user_id"] = user["user_id"]
    await db.notification_prefs.update_one(
        {"user_id": user["user_id"]},
        {"$set": prefs_dict},
        upsert=True,
    )
    return prefs_dict


@router.post("/notifications/restore-defaults")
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


_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def _validate_reminder(name: str, time: str, days: List[int]):
    if not name or not name.strip():
        raise HTTPException(status_code=400, detail="name required")
    if len(name) > 60:
        raise HTTPException(status_code=400, detail="name too long (max 60)")
    if not _TIME_RE.match(time or ""):
        raise HTTPException(status_code=400, detail="invalid time, use HH:MM")
    if not days or any(d < 0 or d > 6 for d in days):
        raise HTTPException(status_code=400, detail="days must be 0-6 list")


@router.get("/notifications/reminders")
async def list_reminders(request: Request):
    user = await get_current_user(request)
    items = await db.custom_reminders.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", 1).to_list(100)
    return items


@router.post("/notifications/reminders")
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


@router.put("/notifications/reminders/{reminder_id}")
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


@router.delete("/notifications/reminders/{reminder_id}")
async def delete_reminder(reminder_id: str, request: Request):
    user = await get_current_user(request)
    res = await db.custom_reminders.delete_one(
        {"reminder_id": reminder_id, "user_id": user["user_id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="reminder not found")
    return {"deleted": True}
