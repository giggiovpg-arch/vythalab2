"""Authentication routes.

Handles Google OAuth session exchange, account info, logout, account
deletion (LGPD/GDPR + Google Play requirement), and onboarding completion.

Extracted from server.py (AUTH ROUTES section).
"""
import uuid
from datetime import datetime, timezone, timedelta

import httpx
from fastapi import APIRouter, HTTPException, Request, Response

from core.auth import get_current_user
from core.db import db
from core.logging import logger
from models import UserOut

router = APIRouter()


@router.post("/auth/session")
async def exchange_session(request: Request, response: Response):
    body = await request.json()
    session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id required")
    async with httpx.AsyncClient() as http_client:
        resp = await http_client.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id},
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
        await db.users.update_one(
            {"email": email}, {"$set": {"name": name, "picture": picture}}
        )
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
            "achievements": [],
        })
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc),
    })
    response.set_cookie(
        key="session_token",
        value=session_token,
        path="/",
        httponly=True,
        secure=True,
        samesite="none",
        max_age=7 * 24 * 60 * 60,
    )
    return {
        "user_id": user_id,
        "email": email,
        "name": name,
        "picture": picture,
        "session_token": session_token,
    }


@router.get("/auth/me")
async def get_me(request: Request):
    user = await get_current_user(request)
    return UserOut(**user)


@router.post("/auth/logout")
async def logout(request: Request, response: Response):
    session_token = request.cookies.get("session_token")
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    response.delete_cookie(key="session_token", path="/")
    return {"message": "Logged out"}


@router.delete("/auth/delete-account")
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


@router.patch("/auth/onboarding")
async def complete_onboarding(request: Request):
    """Save onboarding data and mark user as onboarded."""
    user = await get_current_user(request)
    body = await request.json()
    update_fields = {
        "has_onboarded": True,
        "onboarded_at": datetime.now(timezone.utc).isoformat(),
    }
    for k in [
        "primary_goal",
        "training_frequency",
        "experience_level",
        "weight_kg",
        "height_cm",
        "age",
        "sex",
        "body_fat",
    ]:
        if k in body and body[k] is not None:
            update_fields[k] = body[k]
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": update_fields})
    return {"ok": True, "saved": update_fields}
