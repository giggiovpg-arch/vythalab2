"""Profile Identity engine.

Computes the user's "Performance Identity" archetype and "Biohacker Traits"
based on their actual training, running, nutrition, sleep and HRV data.

Goal: convert raw data into emotional identity signals so the Perfil screen
becomes a status surface ("Hybrid Athlete · Fast Recovery · Sleep Optimizer")
instead of a kitchen-sink menu.

Endpoint:
  GET /api/profile/identity → {
    archetype: "hybrid" | "strength" | "endurance" | "recovery" | "consistency" | "explorer",
    archetype_label: "Hybrid Athlete",
    archetype_subtitle: "Balança força e resistência com consistência.",
    traits: [
      {key, label, color, icon, score}   # 3-5 strongest traits
    ],
    wearable: {
      connected: bool,
      source: str | None,
      last_synced: ISO | None,
      provider_label: str  # "Health Connect" / "Garmin" / ...
    },
    stats: {
      workouts_30d: int,
      runs_30d: int,
      avg_sleep_min_7d: int | None,
      streak_days: int,
      kcal_burn_avg_7d: float
    }
  }
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, Request

from core.auth import get_current_user
from core.db import db

router = APIRouter()


# ─── Archetype catalog ──────────────────────────────────────────────
ARCHETYPES = {
    "hybrid": {
        "label": "Hybrid Athlete",
        "subtitle": "Equilibra força e resistência com consistência.",
        "color": "#00E5FF",
        "icon": "infinite",
    },
    "strength": {
        "label": "Strength Focused",
        "subtitle": "Foco em força, hipertrofia e progressão de carga.",
        "color": "#FB923C",
        "icon": "barbell",
    },
    "endurance": {
        "label": "Endurance Dominant",
        "subtitle": "Volume aeróbico elevado — máquina cardiovascular.",
        "color": "#22D3EE",
        "icon": "trail-sign",
    },
    "recovery": {
        "label": "Recovery Optimized",
        "subtitle": "Prioriza sono, HRV e recuperação inteligente.",
        "color": "#A78BFA",
        "icon": "moon",
    },
    "consistency": {
        "label": "High Consistency",
        "subtitle": "Disciplina diária — streak é seu superpoder.",
        "color": "#00F5A0",
        "icon": "flame",
    },
    "explorer": {
        "label": "Performance Explorer",
        "subtitle": "Em busca da sua identidade ideal — variando estímulos.",
        "color": "#F472B6",
        "icon": "compass",
    },
}


# ─── Trait catalog ──────────────────────────────────────────────────
TRAITS = {
    "fast_recovery":   {"label": "Fast Recovery",       "color": "#00F5A0", "icon": "pulse"},
    "sleep_optimizer": {"label": "Sleep Optimizer",     "color": "#A78BFA", "icon": "moon"},
    "consistent":      {"label": "Consistent Performer","color": "#FBBF24", "icon": "flame"},
    "high_volume":     {"label": "High Volume Tolerance","color": "#FB923C","icon": "barbell"},
    "cardio_focused":  {"label": "Cardio Focused",      "color": "#22D3EE", "icon": "heart"},
    "strength_focused":{"label": "Strength Specialist", "color": "#F87171", "icon": "fitness"},
    "hrv_balanced":    {"label": "HRV Balanced",        "color": "#00E5FF", "icon": "analytics"},
    "data_driven":     {"label": "Data-Driven",         "color": "#94A3B8", "icon": "stats-chart"},
    "fueling_aware":   {"label": "Fueling Aware",       "color": "#22E59A", "icon": "nutrition"},
    "hydration_pro":   {"label": "Hydration Pro",       "color": "#38BDF8", "icon": "water"},
}


def _today_utc_date() -> datetime:
    return datetime.now(timezone.utc).date()


def _iso(d) -> str:
    return d.isoformat()


async def _wearable_status(user_id: str) -> Dict[str, Any]:
    """Latest health_metrics row tells us if a wearable is active."""
    latest = await db.health_metrics.find_one(
        {"user_id": user_id},
        {"_id": 0, "source": 1, "last_synced": 1, "date": 1},
        sort=[("date", -1)],
    )
    if not latest:
        return {
            "connected": False,
            "source": None,
            "last_synced": None,
            "provider_label": "Nenhum dispositivo",
        }
    source = latest.get("source") or "Health Connect"
    # Pretty provider label
    s_low = (source or "").lower()
    if "garmin" in s_low:
        provider_label = "Garmin"
    elif "samsung" in s_low:
        provider_label = "Samsung Health"
    elif "fitbit" in s_low:
        provider_label = "Fitbit"
    elif "mi" in s_low or "xiaomi" in s_low:
        provider_label = "Mi Fitness"
    elif "apple" in s_low:
        provider_label = "Apple Health"
    else:
        provider_label = "Health Connect"
    return {
        "connected": True,
        "source": source,
        "last_synced": latest.get("last_synced"),
        "provider_label": provider_label,
    }


@router.get("/profile/identity")
async def profile_identity(request: Request):
    user = await get_current_user(request)
    uid = user["user_id"]
    today = _today_utc_date()
    iso_today = _iso(today)
    iso_30d = _iso(today - timedelta(days=30))
    iso_7d = _iso(today - timedelta(days=6))

    # ── Pull counts ───────────────────────────────────────────────
    workouts_30d = await db.workout_sessions.count_documents(
        {"user_id": uid, "date": {"$gte": iso_30d, "$lte": iso_today}}
    )
    runs_30d = await db.run_sessions.count_documents(
        {"user_id": uid, "date": {"$gte": iso_30d, "$lte": iso_today}}
    )
    meals_7d = await db.meals.count_documents(
        {"user_id": uid, "date": {"$gte": iso_7d, "$lte": iso_today}}
    )
    waters_7d = await db.water_intake.count_documents(
        {"user_id": uid, "date": {"$gte": iso_7d, "$lte": iso_today}}
    )

    # ── Pull biosignal averages ───────────────────────────────────
    sleep_total = 0
    sleep_days = 0
    hrv_total = 0.0
    hrv_days = 0
    rhr_total = 0
    rhr_days = 0
    kcal_total = 0.0
    kcal_days = 0
    async for h in db.health_metrics.find(
        {"user_id": uid, "date": {"$gte": iso_7d, "$lte": iso_today}},
        {"_id": 0, "sleep_total_min": 1, "hrv_ms": 1, "resting_hr": 1, "active_kcal": 1},
    ):
        if h.get("sleep_total_min"):
            sleep_total += int(h["sleep_total_min"])
            sleep_days += 1
        if h.get("hrv_ms"):
            hrv_total += float(h["hrv_ms"])
            hrv_days += 1
        if h.get("resting_hr"):
            rhr_total += int(h["resting_hr"])
            rhr_days += 1
        if h.get("active_kcal"):
            kcal_total += float(h["active_kcal"])
            kcal_days += 1
    avg_sleep_min = int(sleep_total / sleep_days) if sleep_days else None
    avg_hrv = (hrv_total / hrv_days) if hrv_days else None
    avg_rhr = int(rhr_total / rhr_days) if rhr_days else None
    avg_kcal = (kcal_total / kcal_days) if kcal_days else 0.0

    streak = int(user.get("streak", 0) or 0)
    total_workouts = int(user.get("total_workouts", 0) or 0)

    # ── Archetype heuristic ───────────────────────────────────────
    archetype_key = "explorer"
    activity_30d = workouts_30d + runs_30d
    if activity_30d == 0 and total_workouts < 3:
        archetype_key = "explorer"
    elif streak >= 14 and activity_30d >= 10:
        archetype_key = "consistency"
    elif workouts_30d >= 6 and runs_30d >= 4 and abs(workouts_30d - runs_30d * 1.2) < 5:
        archetype_key = "hybrid"
    elif runs_30d >= 6 and runs_30d >= workouts_30d * 1.3:
        archetype_key = "endurance"
    elif workouts_30d >= 6 and workouts_30d >= runs_30d * 1.5:
        archetype_key = "strength"
    elif (avg_sleep_min and avg_sleep_min >= 420) and (avg_hrv and avg_hrv >= 55):
        archetype_key = "recovery"
    elif streak >= 7:
        archetype_key = "consistency"
    else:
        archetype_key = "explorer"

    arche = ARCHETYPES[archetype_key]

    # ── Trait scoring ─────────────────────────────────────────────
    # Each trait gets a 0..100 score; we return top 4 with score >= 50.
    scores: Dict[str, int] = {}

    # Consistency
    if streak >= 21:        scores["consistent"] = 95
    elif streak >= 14:      scores["consistent"] = 85
    elif streak >= 7:       scores["consistent"] = 70
    elif streak >= 3:       scores["consistent"] = 55

    # Sleep optimizer
    if avg_sleep_min is not None:
        if avg_sleep_min >= 460:   scores["sleep_optimizer"] = 92
        elif avg_sleep_min >= 420: scores["sleep_optimizer"] = 80
        elif avg_sleep_min >= 380: scores["sleep_optimizer"] = 60

    # Fast recovery (HRV high + low RHR)
    if avg_hrv is not None:
        if avg_hrv >= 70:   scores["fast_recovery"] = 92
        elif avg_hrv >= 55: scores["fast_recovery"] = 78
        elif avg_hrv >= 40: scores["fast_recovery"] = 60
    if avg_rhr is not None:
        if avg_rhr <= 58:
            scores["hrv_balanced"] = max(scores.get("hrv_balanced", 0), 85)
        elif avg_rhr <= 65:
            scores["hrv_balanced"] = max(scores.get("hrv_balanced", 0), 70)

    # High volume tolerance
    if workouts_30d >= 16:    scores["high_volume"] = 90
    elif workouts_30d >= 12:  scores["high_volume"] = 75
    elif workouts_30d >= 8:   scores["high_volume"] = 60

    # Cardio focused
    if runs_30d >= 12:        scores["cardio_focused"] = 92
    elif runs_30d >= 8:       scores["cardio_focused"] = 78
    elif runs_30d >= 4:       scores["cardio_focused"] = 60

    # Strength specialist
    if workouts_30d >= 10 and (runs_30d == 0 or workouts_30d >= runs_30d * 2):
        scores["strength_focused"] = min(95, 60 + workouts_30d * 2)

    # Data driven (active kcal logged)
    if kcal_days >= 5:        scores["data_driven"] = 80
    elif kcal_days >= 3:      scores["data_driven"] = 65

    # Fueling aware (meal logging)
    if meals_7d >= 14:        scores["fueling_aware"] = 90
    elif meals_7d >= 7:       scores["fueling_aware"] = 75
    elif meals_7d >= 3:       scores["fueling_aware"] = 60

    # Hydration pro
    if waters_7d >= 7:        scores["hydration_pro"] = 80
    elif waters_7d >= 3:      scores["hydration_pro"] = 60

    # Pick top 4 with score >= 50
    sorted_traits = sorted(scores.items(), key=lambda kv: -kv[1])
    picked = [(k, sc) for k, sc in sorted_traits if sc >= 50][:4]
    traits_out: List[Dict[str, Any]] = []
    for key, sc in picked:
        meta = TRAITS.get(key, {})
        traits_out.append({
            "key": key,
            "label": meta.get("label", key),
            "color": meta.get("color", "#00E5FF"),
            "icon": meta.get("icon", "sparkles"),
            "score": sc,
        })

    # Always show at least 1 trait so the section never looks empty
    if not traits_out:
        traits_out.append({
            "key": "data_driven",
            "label": "Em Construção",
            "color": "#94A3B8",
            "icon": "construct",
            "score": 50,
        })

    wearable = await _wearable_status(uid)

    return {
        "archetype": archetype_key,
        "archetype_label": arche["label"],
        "archetype_subtitle": arche["subtitle"],
        "archetype_color": arche["color"],
        "archetype_icon": arche["icon"],
        "traits": traits_out,
        "wearable": wearable,
        "stats": {
            "workouts_30d": workouts_30d,
            "runs_30d": runs_30d,
            "avg_sleep_min_7d": avg_sleep_min,
            "avg_hrv_7d": round(avg_hrv, 1) if avg_hrv else None,
            "avg_rhr_7d": avg_rhr,
            "streak_days": streak,
            "kcal_burn_avg_7d": round(avg_kcal, 0),
            "meals_7d": meals_7d,
            "waters_7d": waters_7d,
        },
    }
