"""Weekly Goals endpoints.

Free users: 1 active goal at a time.
Pro users: unlimited active goals.

Progress for each goal is computed dynamically from the user's data
(workouts, runs, meals, water, body measurements, PRs).

Extracted from server.py.
"""
import uuid
from datetime import datetime, timezone, timedelta
from typing import Dict

from fastapi import APIRouter, HTTPException, Request

from core.auth import get_current_user
from core.db import db

router = APIRouter()


GOAL_TYPES_INFO = {
    "workouts_count": {"label": "Treinos", "unit": "treinos", "default": 4, "icon": "🏋️", "category": "training"},
    "volume_kg": {"label": "Volume Total", "unit": "kg", "default": 10000, "icon": "📊", "category": "training"},
    "water_cups_avg": {"label": "Média de Água/dia", "unit": "copos", "default": 7, "icon": "💧", "category": "nutrition"},
    "kcal_avg": {"label": "Média Kcal/dia", "unit": "kcal", "default": 2000, "icon": "🍎", "category": "nutrition"},
    "protein_avg": {"label": "Média Proteína/dia", "unit": "g", "default": 150, "icon": "🥩", "category": "nutrition"},
    "cardio_minutes": {"label": "Minutos de Cardio", "unit": "min", "default": 60, "icon": "🏃", "category": "running"},
    "new_prs": {"label": "Novos Recordes (PRs)", "unit": "PRs", "default": 1, "icon": "🏆", "category": "training"},
    "streak_days": {"label": "Dias Seguidos", "unit": "dias", "default": 7, "icon": "🔥", "category": "training"},
    # Body composition (target = absolute value to reach)
    "weight_target": {"label": "Atingir Peso", "unit": "kg", "default": 75, "icon": "⚖️", "category": "body", "absolute": True},
    "body_fat_target": {"label": "Atingir % Gordura", "unit": "%", "default": 15, "icon": "💪", "category": "body", "absolute": True},
    "muscle_mass_target": {"label": "Atingir Massa Muscular", "unit": "kg", "default": 40, "icon": "🦾", "category": "body", "absolute": True},
    # Muscle measurements (cm)
    "biceps_target": {"label": "Atingir Bíceps", "unit": "cm", "default": 40, "icon": "💪", "category": "body", "absolute": True},
    "chest_target": {"label": "Atingir Peito", "unit": "cm", "default": 105, "icon": "🫁", "category": "body", "absolute": True},
    "shoulders_target": {"label": "Atingir Ombros", "unit": "cm", "default": 120, "icon": "🦴", "category": "body", "absolute": True},
    "waist_target": {"label": "Atingir Cintura", "unit": "cm", "default": 80, "icon": "📏", "category": "body", "absolute": True},
    "thighs_target": {"label": "Atingir Coxas", "unit": "cm", "default": 65, "icon": "🦵", "category": "body", "absolute": True},
    "calves_target": {"label": "Atingir Panturrilha", "unit": "cm", "default": 40, "icon": "🦶", "category": "body", "absolute": True},
    # Running performance
    "distance_total_km": {"label": "Distância Total", "unit": "km", "default": 30, "icon": "🏃", "category": "running"},
    "best_pace_min_km": {"label": "Pace (atingir min/km)", "unit": "min/km", "default": 5.5, "icon": "⏱️", "category": "running", "absolute": True, "lower_better": True},
}


def _current_week_bounds() -> tuple[str, str]:
    """Return (week_start_iso, week_end_iso) where week starts Monday in UTC."""
    today = datetime.now(timezone.utc).date()
    monday = today - timedelta(days=today.weekday())
    sunday = monday + timedelta(days=6)
    return monday.isoformat(), sunday.isoformat()


async def _compute_goal_progress(user_id: str, goal_type: str, week_start: str, week_end: str) -> float:
    """Compute current progress for a weekly goal."""
    start_dt = datetime.fromisoformat(week_start).replace(tzinfo=timezone.utc)
    end_dt = (datetime.fromisoformat(week_end) + timedelta(days=1)).replace(tzinfo=timezone.utc)
    if goal_type == "workouts_count":
        return float(await db.workout_sessions.count_documents({
            "user_id": user_id,
            "created_at": {"$gte": start_dt.isoformat(), "$lt": end_dt.isoformat()},
        }))
    if goal_type == "volume_kg":
        cursor = db.workout_sessions.find({
            "user_id": user_id,
            "created_at": {"$gte": start_dt.isoformat(), "$lt": end_dt.isoformat()},
        })
        total = 0.0
        async for s in cursor:
            total += float(s.get("total_volume", 0) or 0)
        return round(total, 1)
    if goal_type == "cardio_minutes":
        cursor = db.run_sessions.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        })
        total = 0.0
        async for r in cursor:
            total += float(r.get("duration_minutes", 0) or 0)
        return round(total, 1)
    if goal_type == "new_prs":
        return float(await db.personal_records.count_documents({
            "user_id": user_id,
            "created_at": {"$gte": start_dt.isoformat(), "$lt": end_dt.isoformat()},
        }))
    if goal_type == "water_cups_avg":
        days = []
        async for w in db.water_intake.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        }):
            days.append(int(w.get("cups", 0) or 0))
        return round(sum(days) / len(days), 1) if days else 0.0
    if goal_type in ("kcal_avg", "protein_avg"):
        meals_cursor = db.meals.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        })
        days_map: Dict[str, float] = {}
        field = "calories" if goal_type == "kcal_avg" else "protein"
        async for m in meals_cursor:
            d = m.get("date", "")
            for it in m.get("items", []):
                days_map[d] = days_map.get(d, 0) + float(it.get(field, 0) or 0)
        return round(sum(days_map.values()) / len(days_map), 1) if days_map else 0.0
    if goal_type == "streak_days":
        sessions = await db.workout_sessions.find(
            {"user_id": user_id}, {"date": 1, "_id": 0}
        ).sort("date", -1).to_list(60)
        if not sessions:
            return 0.0
        dates = sorted({s["date"] for s in sessions if s.get("date")}, reverse=True)
        today = datetime.now(timezone.utc).date()
        streak = 0
        cursor_date = today
        if dates[0] != today.isoformat():
            cursor_date = today - timedelta(days=1)
        for d in dates:
            if d == cursor_date.isoformat():
                streak += 1
                cursor_date -= timedelta(days=1)
            elif d < cursor_date.isoformat():
                break
        return float(streak)
    # Body composition (use latest measurement)
    if goal_type in ("weight_target", "body_fat_target", "muscle_mass_target",
                     "biceps_target", "chest_target", "shoulders_target",
                     "waist_target", "thighs_target", "calves_target"):
        field_map = {
            "weight_target": "weight",
            "body_fat_target": "body_fat",
            "muscle_mass_target": "muscle_mass",
            "biceps_target": "biceps",
            "chest_target": "chest",
            "shoulders_target": "shoulders",
            "waist_target": "waist",
            "thighs_target": "thighs",
            "calves_target": "calves",
        }
        field = field_map[goal_type]
        latest = await db.body_measurements.find_one(
            {"user_id": user_id, field: {"$gt": 0}},
            {"_id": 0},
            sort=[("date", -1)],
        )
        if not latest:
            return 0.0
        return float(latest.get(field, 0) or 0)
    # Running performance
    if goal_type == "distance_total_km":
        cursor = db.run_sessions.find({
            "user_id": user_id,
            "date": {"$gte": week_start, "$lte": week_end},
        })
        total = 0.0
        async for r in cursor:
            total += float(r.get("distance_km", 0) or 0)
        return round(total, 2)
    if goal_type == "best_pace_min_km":
        cursor = db.run_sessions.find({"user_id": user_id})
        best_pace = None
        async for r in cursor:
            pace_str = r.get("avg_pace") or ""
            try:
                if ":" in pace_str:
                    parts = pace_str.split(":")
                    pace = float(parts[0]) + float(parts[1]) / 60
                else:
                    pace = float(pace_str)
                if pace > 0 and (best_pace is None or pace < best_pace):
                    best_pace = pace
            except Exception:
                pass
        return round(best_pace, 2) if best_pace is not None else 0.0
    return 0.0


@router.get("/weekly-goals/types")
async def list_goal_types(request: Request):
    """Public list of available goal types."""
    await get_current_user(request)
    return {"types": [{"id": k, **v} for k, v in GOAL_TYPES_INFO.items()]}


@router.get("/weekly-goals")
async def list_weekly_goals(request: Request):
    """List all goals (active + completed) with computed progress.
    Active goals: completed_at is None. Auto-mark complete when progress hits target.
    """
    user = await get_current_user(request)
    week_start, week_end = _current_week_bounds()
    raw = await db.weekly_goals.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)

    active = []
    completed = []
    for g in raw:
        info = GOAL_TYPES_INFO.get(g["type"], {})
        target = float(g.get("target", 0) or 0)
        display_label = g.get("name") or info.get("label", g["type"])
        is_custom = g.get("type") == "custom" or not info
        if g.get("completed_at"):
            stored_progress = float(g.get("final_progress", target))
            completed.append({
                **g,
                "progress": stored_progress,
                "percent": 100.0,
                "completed": True,
                "label": display_label,
                "unit": info.get("unit", "") if not is_custom else "",
                "icon": info.get("icon", "🎯"),
                "is_custom": is_custom,
            })
            continue
        if is_custom:
            active.append({
                **g,
                "progress": 0,
                "percent": 0,
                "completed": False,
                "label": display_label,
                "unit": "",
                "icon": "🎯",
                "is_custom": True,
            })
            continue
        progress = await _compute_goal_progress(user["user_id"], g["type"], g["week_start"], g["week_end"])
        lower_better = bool(info.get("lower_better"))
        absolute_goal = bool(info.get("absolute"))
        if lower_better:
            if progress > 0:
                pct = min(target / progress, 1.0) if progress > 0 else 0.0
                hit_target = progress <= target
            else:
                pct = 0.0
                hit_target = False
        else:
            pct = min(progress / target, 1.0) if target > 0 else 0.0
            hit_target = progress >= target and target > 0
        if hit_target and not absolute_goal:
            now_iso = datetime.now(timezone.utc).isoformat()
            await db.weekly_goals.update_one(
                {"goal_id": g["goal_id"]},
                {"$set": {"completed_at": now_iso, "final_progress": progress}},
            )
            g["completed_at"] = now_iso
            completed.append({
                **g,
                "progress": progress,
                "percent": 100.0,
                "completed": True,
                "auto_completed": True,
                "label": display_label,
                "unit": info.get("unit", ""),
                "icon": info.get("icon", "🎯"),
                "category": info.get("category", "training"),
                "lower_better": lower_better,
                "is_custom": False,
            })
        else:
            active.append({
                **g,
                "progress": progress,
                "percent": round(pct * 100, 1),
                "completed": False,
                "label": display_label,
                "unit": info.get("unit", ""),
                "icon": info.get("icon", "🎯"),
                "category": info.get("category", "training"),
                "lower_better": lower_better,
                "is_custom": False,
            })

    return {
        "week_start": week_start,
        "week_end": week_end,
        "goals": active,
        "completed_goals": completed,
        "limit": 999 if user.get("is_pro") else 1,
        "is_pro": bool(user.get("is_pro")),
    }


@router.post("/weekly-goals")
async def create_weekly_goal(request: Request):
    """Create a goal. Free users limited to 1 ACTIVE (non-completed) goal.
    Goals persist until manually completed or deleted.
    Simplified format: just a `name` (text). Backwards-compatible with type/target.
    """
    user = await get_current_user(request)
    body = await request.json()
    name = (body.get("name") or "").strip()
    goal_type = body.get("type")
    target = body.get("target")
    if not name and goal_type not in GOAL_TYPES_INFO:
        raise HTTPException(status_code=400, detail="Forneça um nome para a meta")
    target_num = 0.0
    if goal_type and goal_type in GOAL_TYPES_INFO:
        try:
            target_num = float(target or 0)
        except (TypeError, ValueError):
            target_num = 0.0
    week_start, week_end = _current_week_bounds()
    if not user.get("is_pro"):
        active_count = await db.weekly_goals.count_documents({
            "user_id": user["user_id"],
            "completed_at": None,
        })
        if active_count >= 1:
            raise HTTPException(status_code=403, detail="WEEKLY_GOAL_LIMIT_REACHED")
    goal = {
        "goal_id": f"wg_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "type": goal_type or "custom",
        "name": name or (GOAL_TYPES_INFO.get(goal_type, {}).get("label", "Meta")),
        "target": target_num,
        "week_start": week_start,
        "week_end": week_end,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": None,
    }
    await db.weekly_goals.insert_one(goal)
    goal.pop("_id", None)
    return goal


@router.post("/weekly-goals/{goal_id}/complete")
async def complete_weekly_goal(goal_id: str, request: Request):
    """Manually mark a goal as complete (move to Concluídas)."""
    user = await get_current_user(request)
    goal = await db.weekly_goals.find_one({"goal_id": goal_id, "user_id": user["user_id"]})
    if not goal:
        raise HTTPException(status_code=404, detail="Meta não encontrada")
    if goal.get("completed_at"):
        return {"ok": True, "already_completed": True}
    progress = await _compute_goal_progress(user["user_id"], goal["type"], goal["week_start"], goal["week_end"])
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.weekly_goals.update_one(
        {"goal_id": goal_id},
        {"$set": {"completed_at": now_iso, "final_progress": progress}},
    )
    return {"ok": True, "completed_at": now_iso, "final_progress": progress}


@router.delete("/weekly-goals/{goal_id}")
async def delete_weekly_goal(goal_id: str, request: Request):
    user = await get_current_user(request)
    res = await db.weekly_goals.delete_one({"goal_id": goal_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Meta não encontrada")
    return {"ok": True}


@router.patch("/weekly-goals/{goal_id}")
async def update_weekly_goal(goal_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    update = {}
    if "target" in body:
        try:
            t = float(body["target"])
            if t <= 0:
                raise ValueError()
            update["target"] = t
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Target inválido")
    if not update:
        raise HTTPException(status_code=400, detail="Nada para atualizar")
    res = await db.weekly_goals.update_one({"goal_id": goal_id, "user_id": user["user_id"]}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Meta não encontrada")
    return {"ok": True}
