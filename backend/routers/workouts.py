"""Workout routes: workouts CRUD, workout-sessions, exercise-history, personal-records.

Extracted from server.py (WORKOUT ROUTES section). PR detection on session
creation is preserved exactly; calls into core.gamification.update_streak_and_xp
after persistence.
"""
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, HTTPException, Request

from core.auth import get_current_user
from core.db import db
from core.gamification import update_streak_and_xp
from models import WorkoutCreate, WorkoutSessionCreate

router = APIRouter()


@router.get("/workouts")
async def get_workouts(request: Request):
    user = await get_current_user(request)
    workouts = await db.workouts.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(100)
    return workouts


@router.post("/workouts")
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
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.workouts.insert_one(workout)
    workout.pop("_id", None)
    return workout


@router.delete("/workouts/{workout_id}")
async def delete_workout(workout_id: str, request: Request):
    user = await get_current_user(request)
    result = await db.workouts.delete_one(
        {"workout_id": workout_id, "user_id": user["user_id"]}
    )
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Workout not found")
    return {"message": "Deleted"}


@router.put("/workouts/{workout_id}")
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


@router.post("/workout-sessions")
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
        "created_at": datetime.now(timezone.utc).isoformat(),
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


@router.get("/workout-sessions")
async def get_workout_sessions(request: Request, limit: int = 20):
    user = await get_current_user(request)
    sessions = await db.workout_sessions.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    return sessions


@router.get("/workout-sessions/previous/{workout_id}")
async def get_previous_session(workout_id: str, request: Request):
    user = await get_current_user(request)
    session = await db.workout_sessions.find_one(
        {"user_id": user["user_id"], "workout_id": workout_id},
        {"_id": 0},
        sort=[("created_at", -1)],
    )
    return session or {}


@router.get("/workout-sessions/{session_id}")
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


@router.get("/exercise-history/{exercise_name}")
async def get_exercise_history(exercise_name: str, request: Request, limit: int = 20):
    user = await get_current_user(request)
    sessions = await db.workout_sessions.find(
        {"user_id": user["user_id"], "exercises.exercise_name": exercise_name},
        {"_id": 0},
    ).sort("created_at", -1).to_list(limit)
    history = []
    for s in sessions:
        for ex in s.get("exercises", []):
            if ex["exercise_name"] == exercise_name:
                completed_sets = [st for st in ex.get("sets", []) if st.get("completed")]
                if completed_sets:
                    max_weight = max(st.get("weight", 0) for st in completed_sets)
                    total_volume = sum(
                        st.get("weight", 0) * st.get("reps", 0) for st in completed_sets
                    )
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


@router.get("/personal-records")
async def get_personal_records(request: Request):
    user = await get_current_user(request)
    prs = await db.personal_records.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(100)
    return prs
