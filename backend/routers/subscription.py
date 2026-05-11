"""Subscription, IAP and AI usage endpoints.

Extracted from server.py (USER PROFILE + SUBSCRIPTION & FEATURE GATING +
GOOGLE PLAY BILLING / IAP). Note: real Google Play receipt verification is
still MOCKED — see /api/subscription/validate.
"""
import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

from core.auth import get_current_user
from core.db import db

router = APIRouter()


# ===== USER PROFILE =====

@router.get("/profile")
async def get_profile(request: Request):
    user = await get_current_user(request)
    total_sessions = await db.workout_sessions.count_documents({"user_id": user["user_id"]})
    total_prs = await db.personal_records.count_documents({"user_id": user["user_id"]})
    return {
        "user_id": user["user_id"],
        "email": user.get("email", ""),
        "name": user.get("name", ""),
        "picture": user.get("picture", ""),
        "streak": user.get("streak", 0),
        "level": user.get("level", 1),
        "xp": user.get("xp", 0),
        "total_workouts": total_sessions,
        "total_prs": total_prs,
        "achievements_count": len(user.get("achievements", [])),
        "nutrition_goals": user.get(
            "nutrition_goals",
            {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70},
        ),
    }


# ===== SUBSCRIPTION & FEATURE GATING =====

@router.get("/subscription/status")
async def get_subscription_status(request: Request):
    user = await get_current_user(request)
    is_pro = user.get("is_pro", False)
    pro_expiry = user.get("pro_expiry_date")
    if pro_expiry and isinstance(pro_expiry, str):
        pro_expiry_dt = datetime.fromisoformat(pro_expiry)
        if pro_expiry_dt.tzinfo is None:
            pro_expiry_dt = pro_expiry_dt.replace(tzinfo=timezone.utc)
        if pro_expiry_dt < datetime.now(timezone.utc):
            is_pro = False
            await db.users.update_one(
                {"user_id": user["user_id"]}, {"$set": {"is_pro": False}}
            )
    return {"is_pro": is_pro, "pro_expiry_date": pro_expiry}


@router.get("/ai/usage")
async def get_ai_usage(request: Request):
    user = await get_current_user(request)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    usage = await db.ai_usage.find_one(
        {"user_id": user["user_id"], "date": today}, {"_id": 0}
    )
    count = usage.get("count", 0) if usage else 0
    is_pro = user.get("is_pro", False)
    return {"count": count, "limit": 999 if is_pro else 3, "is_pro": is_pro}


# ===== GOOGLE PLAY BILLING / IAP =====

class IAPValidate(BaseModel):
    purchase_token: str
    product_id: str  # e.g. fitkeep_pro_monthly / fitkeep_pro_yearly
    transaction_id: Optional[str] = None
    platform: str = "android"  # android | ios


@router.get("/subscription/plans")
async def get_subscription_plans():
    """Returns available subscription plans. Product IDs are placeholders —
    update with real Google Play Console / App Store Connect SKUs after creation."""
    return {
        "plans": [
            {
                "product_id": "fitkeep_pro_monthly",
                "title": "FitKeep Pro Mensal",
                "price_text": "R$ 9,90",
                "period": "month",
                "billing_period_days": 30,
                "description": "Cobrado mensalmente. Cancele quando quiser.",
            },
            {
                "product_id": "fitkeep_pro_yearly",
                "title": "FitKeep Pro Anual",
                "price_text": "R$ 99,90",
                "period": "year",
                "billing_period_days": 365,
                "description": "2 meses grátis! Cobrado anualmente.",
                "savings_text": "Economize 16%",
                "badge": "MELHOR VALOR",
            },
        ]
    }


@router.post("/subscription/validate")
async def validate_iap_purchase(data: IAPValidate, request: Request):
    """Validate an IAP purchase. PLACEHOLDER — in production, validate purchase_token
    via Google Play Developer API (androidpublisher) or App Store StoreKit verifyReceipt.
    For now we trust the client-side purchase since the Google Play SDK has already
    verified it on-device, and we record it with the proper expiry."""
    user = await get_current_user(request)
    days = 30
    if data.product_id in ("fitkeep_pro_yearly", "fitpulse_pro_yearly"):
        days = 365
    elif data.product_id in ("fitkeep_pro_monthly", "fitpulse_pro_monthly"):
        days = 30
    new_expiry = datetime.now(timezone.utc) + timedelta(days=days)
    await db.iap_purchases.insert_one({
        "purchase_id": f"iap_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "purchase_token": data.purchase_token,
        "product_id": data.product_id,
        "transaction_id": data.transaction_id,
        "platform": data.platform,
        "validated": True,  # MOCKED: real validation pending Google Play API setup
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": new_expiry.isoformat(),
    })
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {
            "is_pro": True,
            "pro_expiry_date": new_expiry.isoformat(),
            "pro_product_id": data.product_id,
        }},
    )
    return {
        "is_pro": True,
        "pro_expiry_date": new_expiry.isoformat(),
        "product_id": data.product_id,
        "message": "Assinatura Pro ativada!",
    }


@router.post("/subscription/restore")
async def restore_subscription(request: Request):
    """Look up the latest valid IAP record for this user and reactivate Pro if not expired."""
    user = await get_current_user(request)
    purchase = await db.iap_purchases.find_one(
        {"user_id": user["user_id"]},
        {"_id": 0},
        sort=[("created_at", -1)],
    )
    if not purchase:
        return {"is_pro": False, "message": "Nenhuma assinatura encontrada"}
    expires_at = purchase.get("expires_at", "")
    if expires_at:
        exp_dt = datetime.fromisoformat(expires_at)
        if exp_dt.tzinfo is None:
            exp_dt = exp_dt.replace(tzinfo=timezone.utc)
        if exp_dt > datetime.now(timezone.utc):
            await db.users.update_one(
                {"user_id": user["user_id"]},
                {"$set": {
                    "is_pro": True,
                    "pro_expiry_date": expires_at,
                    "pro_product_id": purchase.get("product_id"),
                }},
            )
            return {
                "is_pro": True,
                "pro_expiry_date": expires_at,
                "message": "Assinatura restaurada!",
            }
    return {"is_pro": False, "message": "Sua assinatura expirou"}


@router.post("/subscription/cancel")
async def cancel_subscription_dev(request: Request):
    """DEV-ONLY: Cancel Pro status. In production, cancellation happens via Google Play.
    This endpoint helps testing the free flow."""
    user = await get_current_user(request)
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"is_pro": False, "pro_expiry_date": None}},
    )
    return {"is_pro": False, "message": "Pro desativado (modo dev)"}
