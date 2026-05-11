"""Streak / XP / Level / Achievement bookkeeping.

Called by both workout-session and run-session endpoints.
"""
from datetime import datetime, timezone, timedelta

from .db import db


async def update_streak_and_xp(user_id: str) -> None:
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
            "last_activity_date": today,
        }},
    )
