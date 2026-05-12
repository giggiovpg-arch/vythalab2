"""Water intake, supplements and body measurements.

All endpoints live under /api/* and are owned by an authenticated user.
Extracted from server.py (sections WATER INTAKE / SUPPLEMENTS / BODY MEASUREMENTS).
"""
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

from core.auth import get_current_user
from core.db import db

router = APIRouter()


# ===== WATER INTAKE =====

@router.get("/water")
async def get_water_intake(request: Request):
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    record = await db.water_intake.find_one(
        {"user_id": user["user_id"], "date": today}, {"_id": 0}
    )
    return record or {"user_id": user["user_id"], "date": today, "cups": 0}


@router.put("/water")
async def update_water_intake(request: Request):
    body = await request.json()
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    cups = body.get("cups", 0)
    await db.water_intake.update_one(
        {"user_id": user["user_id"], "date": today},
        {"$set": {"cups": cups, "date": today, "user_id": user["user_id"]}},
        upsert=True,
    )
    return {"date": today, "cups": cups}


@router.get("/water/history")
async def get_water_history(request: Request, days: int = 30):
    user = await get_current_user(request)
    records = await db.water_intake.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("date", -1).to_list(days)
    return list(reversed(records))


# ===== SUPPLEMENTS =====

class SupplementCreate(BaseModel):
    name: str
    quantity: str
    unit: str  # grams, scoops, capsules


@router.get("/supplements")
async def get_supplements(request: Request):
    user = await get_current_user(request)
    supplements = await db.supplements.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(50)
    return supplements


@router.post("/supplements")
async def create_supplement(data: SupplementCreate, request: Request):
    user = await get_current_user(request)
    supp = {
        "supplement_id": f"sup_{uuid.uuid4().hex[:8]}",
        "user_id": user["user_id"],
        "name": data.name,
        "quantity": data.quantity,
        "unit": data.unit,
    }
    await db.supplements.insert_one(supp)
    supp.pop("_id", None)
    return supp


@router.delete("/supplements/{supplement_id}")
async def delete_supplement(supplement_id: str, request: Request):
    user = await get_current_user(request)
    await db.supplements.delete_one(
        {"supplement_id": supplement_id, "user_id": user["user_id"]}
    )
    return {"message": "Deleted"}


@router.get("/supplements/today")
async def get_supplements_today(request: Request):
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    record = await db.supplement_log.find_one(
        {"user_id": user["user_id"], "date": today}, {"_id": 0}
    )
    return record or {"date": today, "taken": []}


@router.put("/supplements/today")
async def update_supplements_today(request: Request):
    body = await request.json()
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    taken = body.get("taken", [])
    await db.supplement_log.update_one(
        {"user_id": user["user_id"], "date": today},
        {"$set": {"taken": taken, "date": today, "user_id": user["user_id"]}},
        upsert=True,
    )
    return {"date": today, "taken": taken}


# ===== BODY MEASUREMENTS =====

class BodyMeasurement(BaseModel):
    weight: Optional[float] = None
    body_fat: Optional[float] = None
    muscle_mass: Optional[float] = None
    biceps: Optional[float] = None
    chest: Optional[float] = None
    waist: Optional[float] = None
    thighs: Optional[float] = None
    shoulders: Optional[float] = None
    calves: Optional[float] = None


@router.post("/measurements")
async def create_measurement(data: BodyMeasurement, request: Request):
    user = await get_current_user(request)
    is_pro = user.get("is_pro", False)
    measurement = {
        "measurement_id": f"ms_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "weight": data.weight,
        "body_fat": data.body_fat,
        "muscle_mass": data.muscle_mass,
        # Detailed body part measurements are PRO-only
        "biceps": data.biceps if is_pro else None,
        "chest": data.chest if is_pro else None,
        "waist": data.waist if is_pro else None,
        "thighs": data.thighs if is_pro else None,
        "shoulders": data.shoulders if is_pro else None,
        "calves": data.calves if is_pro else None,
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.body_measurements.insert_one(measurement)
    measurement.pop("_id", None)
    return measurement


@router.get("/measurements")
async def get_measurements(request: Request, limit: int = 60):
    user = await get_current_user(request)
    # Sort newest first (date desc, then created_at desc for same-day stability),
    # then reverse so chart receives oldest-to-newest chronological order.
    measurements = await db.body_measurements.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort([("date", -1), ("created_at", -1)]).to_list(limit)
    return list(reversed(measurements))
