"""Health Connect (smartwatch / wearable) data sync endpoints.

Frontend reads from Android Health Connect (or Apple Health) and syncs
daily aggregates here so we can:
  - Show metrics on the Dashboard / Saúde screen across devices
  - Build trend graphs (sleep, heart rate, HRV, steps, calories) over time

Schema: collection `health_metrics`
  {
    user_id: str,
    date:    "YYYY-MM-DD",         # local date the metrics correspond to
    steps:           int | None,
    distance_m:      float | None,
    active_kcal:     float | None,
    total_kcal:      float | None,
    resting_hr:      int | None,   # bpm
    avg_hr:          int | None,
    hrv_ms:          float | None, # RMSSD in ms
    spo2:            float | None, # %
    sleep_total_min: int | None,
    sleep_light_min: int | None,
    sleep_deep_min:  int | None,
    sleep_rem_min:   int | None,
    sleep_awake_min: int | None,
    source:          str | None,   # device / app reporting (Mi Fitness, Samsung Health, etc.)
    last_synced:     ISO datetime
  }
Unique on (user_id, date).
"""
from fastapi import APIRouter, HTTPException, Request, Depends
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta

router = APIRouter(prefix="/api/health", tags=["health"])


# ---------- Pydantic models ----------
class HealthMetricIn(BaseModel):
    date: str = Field(..., description="YYYY-MM-DD")
    steps: Optional[int] = None
    distance_m: Optional[float] = None
    active_kcal: Optional[float] = None
    total_kcal: Optional[float] = None
    resting_hr: Optional[int] = None
    avg_hr: Optional[int] = None
    hrv_ms: Optional[float] = None
    spo2: Optional[float] = None
    sleep_total_min: Optional[int] = None
    sleep_light_min: Optional[int] = None
    sleep_deep_min: Optional[int] = None
    sleep_rem_min: Optional[int] = None
    sleep_awake_min: Optional[int] = None
    source: Optional[str] = None


class HealthSyncRequest(BaseModel):
    metrics: List[HealthMetricIn]


# ---------- helpers ----------
def _today_str() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def _last_n_dates(n: int) -> List[str]:
    today = datetime.now(timezone.utc).date()
    return [(today - timedelta(days=i)).isoformat() for i in range(n - 1, -1, -1)]


def _sleep_score(total_min: Optional[int], deep_min: Optional[int], rem_min: Optional[int]) -> Optional[int]:
    """Simple 0-100 sleep quality score.

    Heuristic mixing: total duration vs 8h, REM% vs 22%, Deep% vs 18%.
    """
    if not total_min or total_min <= 0:
        return None
    # Duration component (0..1) — peaks at 8h, penalises both <6h and >9.5h
    hours = total_min / 60.0
    if hours <= 0:
        return None
    if hours <= 8:
        dur = max(0.0, hours / 8.0)
    else:
        dur = max(0.0, 1.0 - (hours - 8.0) / 4.0)
    # Stage components (each 0..1, capped)
    rem_pct = (rem_min or 0) / total_min
    deep_pct = (deep_min or 0) / total_min
    rem_c = min(1.0, rem_pct / 0.22)
    deep_c = min(1.0, deep_pct / 0.18)
    score = 0.55 * dur + 0.25 * deep_c + 0.20 * rem_c
    return max(0, min(100, int(round(score * 100))))


# ---------- factory: must be created from server.py with the `db` and auth dep ----------
def build_health_router(db, get_current_user):
    """Create a configured APIRouter using the app's db + auth dep."""
    r = APIRouter(prefix="/api/health", tags=["health"])

    @r.post("/sync")
    async def sync_metrics(req: HealthSyncRequest, request: Request):
        user = await get_current_user(request)
        uid = user["user_id"]
        if not req.metrics:
            return {"updated": 0}
        ops = 0
        now = datetime.now(timezone.utc).isoformat()
        for m in req.metrics:
            doc = m.model_dump(exclude_none=True)
            doc["user_id"] = uid
            doc["last_synced"] = now
            await db.health_metrics.update_one(
                {"user_id": uid, "date": m.date},
                {"$set": doc},
                upsert=True,
            )
            ops += 1
        return {"updated": ops}

    @r.get("/today")
    async def today(request: Request):
        user = await get_current_user(request)
        uid = user["user_id"]
        d = _today_str()
        doc = await db.health_metrics.find_one(
            {"user_id": uid, "date": d}, {"_id": 0}
        ) or {}
        # always return a stable shape
        out = {
            "date": d,
            "steps": doc.get("steps") or 0,
            "active_kcal": doc.get("active_kcal") or 0,
            "total_kcal": doc.get("total_kcal") or 0,
            "distance_m": doc.get("distance_m") or 0,
            "resting_hr": doc.get("resting_hr"),
            "avg_hr": doc.get("avg_hr"),
            "hrv_ms": doc.get("hrv_ms"),
            "spo2": doc.get("spo2"),
            "sleep_total_min": doc.get("sleep_total_min"),
            "sleep_light_min": doc.get("sleep_light_min"),
            "sleep_deep_min": doc.get("sleep_deep_min"),
            "sleep_rem_min": doc.get("sleep_rem_min"),
            "sleep_awake_min": doc.get("sleep_awake_min"),
            "sleep_score": _sleep_score(
                doc.get("sleep_total_min"),
                doc.get("sleep_deep_min"),
                doc.get("sleep_rem_min"),
            ),
            "source": doc.get("source"),
            "last_synced": doc.get("last_synced"),
            "step_goal": int(user.get("step_goal", 10000)),
        }
        return out

    @r.get("/readiness")
    async def health_readiness(request: Request):
        """Personalized health readiness — used by the Saúde "Health Status" hero.

        Combines today's biosignals (sleep + resting HR + HRV) with the user's
        TRAILING-7-day training load and the user's own profile (age, sex,
        weight) to produce a 0..100 score with an explainable component
        breakdown.
        """
        from datetime import timedelta
        from core.readiness import compute_readiness

        user = await get_current_user(request)
        uid = user["user_id"]
        today = _today_str()

        # Today's biosignals
        snap = await db.health_metrics.find_one(
            {"user_id": uid, "date": today}, {"_id": 0}
        ) or {}

        # 7-day rolling training load proxy (avg active_kcal/day)
        start_iso = (datetime.now(timezone.utc).date() - timedelta(days=6)).isoformat()
        load_total = 0.0
        load_days = 0
        async for h in db.health_metrics.find(
            {"user_id": uid, "date": {"$gte": start_iso, "$lte": today}},
            {"_id": 0, "active_kcal": 1},
        ):
            kc = h.get("active_kcal") or 0
            if kc > 0:
                load_total += float(kc)
                load_days += 1
        # Also count workout-derived burn from yesterday as a strong recovery signal
        yesterday_iso = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
        async for s in db.workout_sessions.find(
            {"user_id": uid, "date": yesterday_iso},
            {"_id": 0, "duration_minutes": 1, "calories_burned": 1},
        ):
            kc = s.get("calories_burned")
            if not kc:
                kc = float(s.get("duration_minutes", 0) or 0) * 5
            load_total += float(kc)
        avg_load = (load_total / max(1, load_days)) if load_days else load_total

        signals = {
            "sleep_min": snap.get("sleep_total_min"),
            "resting_hr": snap.get("resting_hr"),
            "hrv_ms": snap.get("hrv_ms"),
            "kcal_burned": avg_load,
        }
        result = compute_readiness(user, signals)
        # Add raw biosignals so the frontend can render the hero without
        # making a second call.
        result["signals"] = {
            "sleep_min": snap.get("sleep_total_min"),
            "resting_hr": snap.get("resting_hr"),
            "hrv_ms": snap.get("hrv_ms"),
            "kcal_burned_avg_7d": round(avg_load, 0),
        }
        return result


    @r.get("/history")
    async def history(request: Request, days: int = 7):
        user = await get_current_user(request)
        uid = user["user_id"]
        days = max(1, min(days, 365))
        dates = _last_n_dates(days)
        cursor = db.health_metrics.find(
            {"user_id": uid, "date": {"$in": dates}}, {"_id": 0}
        )
        by_date: Dict[str, Dict[str, Any]] = {}
        async for d in cursor:
            by_date[d["date"]] = d
        # build chronological series with zeros for missing days
        series = []
        for d in dates:
            row = by_date.get(d, {})
            series.append({
                "date": d,
                "steps": row.get("steps") or 0,
                "active_kcal": row.get("active_kcal") or 0,
                "distance_m": row.get("distance_m") or 0,
                "resting_hr": row.get("resting_hr"),
                "avg_hr": row.get("avg_hr"),
                "hrv_ms": row.get("hrv_ms"),
                "sleep_total_min": row.get("sleep_total_min"),
                "sleep_deep_min": row.get("sleep_deep_min"),
                "sleep_rem_min": row.get("sleep_rem_min"),
                "sleep_awake_min": row.get("sleep_awake_min"),
                "sleep_score": _sleep_score(
                    row.get("sleep_total_min"),
                    row.get("sleep_deep_min"),
                    row.get("sleep_rem_min"),
                ),
            })
        return {"days": days, "series": series}

    @r.get("/sleep")
    async def sleep_history(request: Request, days: int = 7):
        return await history(request, days=days)

    @r.put("/step-goal")
    async def update_step_goal(request: Request):
        user = await get_current_user(request)
        body = await request.json()
        goal = int(body.get("step_goal", 10000))
        goal = max(1000, min(goal, 50000))
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"step_goal": goal}})
        return {"step_goal": goal}

    @r.delete("/clear")
    async def clear_health(request: Request):
        """Allow user to wipe all synced wearable data (privacy)."""
        user = await get_current_user(request)
        res = await db.health_metrics.delete_many({"user_id": user["user_id"]})
        return {"deleted": res.deleted_count}

    return r
