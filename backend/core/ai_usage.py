"""AI generation quota helpers.

Used by /api/ai/* endpoints to enforce the free-tier 3-per-day limit on
feature gates (workout generation, meal nutrient calc, recipe macros, photo
calories). Pro users bypass the cap.
"""
from datetime import datetime, timezone

from .db import db


async def check_ai_limit(user: dict) -> bool:
    """Return True when the user is allowed one more AI call today."""
    if user.get("is_pro", False):
        return True
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    usage = await db.ai_usage.find_one(
        {"user_id": user["user_id"], "date": today}, {"_id": 0}
    )
    count = usage.get("count", 0) if usage else 0
    return count < 3


async def increment_ai_usage(user_id: str) -> None:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.ai_usage.update_one(
        {"user_id": user_id, "date": today},
        {"$inc": {"count": 1}, "$set": {"date": today, "user_id": user_id}},
        upsert=True,
    )
