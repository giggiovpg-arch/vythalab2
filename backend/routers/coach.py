"""AI Personal Trainer Chat endpoints.

GPT-5.2 powered conversational coach with real user context injection.
Free tier: 3 messages/day. Pro: unlimited.

Extracted from server.py (AI PERSONAL TRAINER CHAT section).
"""
import os
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, HTTPException, Request

from core.auth import get_current_user
from core.db import db
from core.logging import logger

router = APIRouter()


COACH_SYSTEM_PROMPT_BASE = """Você é o "Coach FitKeep", um personal trainer e nutricionista virtual experiente, falando português brasileiro (pt-BR).

REGRAS:
1. Responda de forma direta, prática e motivadora — como um coach experiente, não um chatbot genérico.
2. SEMPRE use os dados do CONTEXTO DO USUÁRIO para personalizar suas respostas.
3. Cite números reais quando relevante (ex: "Você consumiu 1850 kcal hoje, faltam 550").
4. Respostas curtas: 2-4 parágrafos no máximo. Use bullets quando útil.
5. Se faltar dado para responder com precisão, diga claramente o que precisa ser registrado.
6. NÃO dê conselhos médicos. Em caso de dor/lesão, recomende profissional de saúde.
7. Tom: amigável, motivador, sem ser exagerado. Trate o usuário pelo primeiro nome quando souber.
"""


async def _build_coach_context(user: dict) -> str:
    """Gather user's recent fitness data to inject into the AI prompt."""
    uid = user["user_id"]
    now = datetime.now(timezone.utc)
    today_iso = now.date().isoformat()
    seven_days_ago = (now - timedelta(days=7)).isoformat()

    # Profile basics
    profile = {
        "name": user.get("name", "Atleta"),
        "weight_kg": user.get("weight_kg"),
        "height_cm": user.get("height_cm"),
        "age": user.get("age"),
        "level": user.get("level", "intermediate"),
        "goal": user.get("goal", "hypertrophy"),
        "body_fat_pct": user.get("body_fat_pct"),
        "is_pro": bool(user.get("is_pro")),
    }

    # Last 7 days workouts
    sessions = await db.workout_sessions.find(
        {"user_id": uid, "completed_at": {"$gte": seven_days_ago}},
        {"_id": 0, "exercises": 1, "completed_at": 1, "name": 1},
    ).sort("completed_at", -1).to_list(20)
    recent_workouts = []
    total_volume = 0
    for s in sessions[:5]:
        ex_count = len(s.get("exercises", []))
        recent_workouts.append({
            "name": s.get("name", "Treino"),
            "date": s.get("completed_at", "")[:10],
            "exercises": ex_count,
        })
        for ex in s.get("exercises", []):
            for st in ex.get("sets", []):
                total_volume += float(st.get("weight", 0) or 0) * int(st.get("reps", 0) or 0)
    workouts_summary = {
        "count_7d": len(sessions),
        "total_volume_7d_kg": round(total_volume, 1),
        "recent": recent_workouts,
    }

    # Nutrition today
    meals = await db.meals.find({"user_id": uid, "date": today_iso}, {"_id": 0}).to_list(50)
    n_total = {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}
    for m in meals:
        n_total["calories"] += float(m.get("calories", 0) or 0)
        n_total["protein"] += float(m.get("protein", 0) or 0)
        n_total["carbs"] += float(m.get("carbs", 0) or 0)
        n_total["fat"] += float(m.get("fat", 0) or 0)
    n_goals = user.get(
        "nutrition_goals",
        {"calories": 2000, "protein": 150, "carbs": 250, "fat": 70},
    )
    nutrition_today = {
        "consumed": {k: round(v, 1) for k, v in n_total.items()},
        "goals": n_goals,
        "remaining_kcal": round(n_goals.get("calories", 2000) - n_total["calories"], 0),
    }

    # Active goals
    g_raw = await db.weekly_goals.find(
        {"user_id": uid, "completed_at": None},
        {"_id": 0, "name": 1, "type": 1, "target": 1},
    ).to_list(20)
    active_goals = [g.get("name") or g.get("type", "Meta") for g in g_raw]

    # Water today
    w = await db.water_logs.find_one(
        {"user_id": uid, "date": today_iso}, {"_id": 0, "cups": 1}
    )
    water_cups = (w or {}).get("cups", 0)

    # Streak
    streak = user.get("current_streak_days", 0)

    # Build context text (compact, focused)
    weight_str = f"{profile['weight_kg']}kg" if profile['weight_kg'] else "n/a"
    height_str = f"{profile['height_cm']}cm" if profile['height_cm'] else "n/a"
    bf_str = f"{profile['body_fat_pct']}%" if profile.get('body_fat_pct') else "n/a"

    ctx = f"""[CONTEXTO DO USUÁRIO — {profile['name']}]
- Perfil: {weight_str}, {height_str}, {profile['age'] or '?'}a, BF: {bf_str}
- Nível: {profile['level']} | Objetivo: {profile['goal']} | Pro: {profile['is_pro']}
- Streak atual: {streak} dia(s)

[TREINOS — últimos 7 dias]
- Total de sessões: {workouts_summary['count_7d']}
- Volume total: {workouts_summary['total_volume_7d_kg']}kg
- Recentes: {recent_workouts[:3] if recent_workouts else 'nenhum'}

[NUTRIÇÃO HOJE]
- Consumido: {n_total['calories']:.0f} kcal | P: {n_total['protein']:.0f}g | C: {n_total['carbs']:.0f}g | G: {n_total['fat']:.0f}g
- Meta: {n_goals['calories']} kcal | P: {n_goals['protein']}g | C: {n_goals['carbs']}g | G: {n_goals['fat']}g
- Restam: {nutrition_today['remaining_kcal']:.0f} kcal

[METAS ATIVAS]
- {', '.join(active_goals) if active_goals else 'nenhuma'}

[OUTROS]
- Água hoje: {water_cups} copos
"""
    return ctx


@router.get("/ai/coach/quota")
async def coach_quota(request: Request):
    """How many coach messages user has left today."""
    user = await get_current_user(request)
    if user.get("is_pro"):
        return {"is_pro": True, "limit": -1, "used": 0, "remaining": -1}
    today_iso = datetime.now(timezone.utc).date().isoformat()
    used = await db.coach_chats.count_documents({
        "user_id": user["user_id"],
        "role": "user",
        "date": today_iso,
    })
    limit = 3
    return {"is_pro": False, "limit": limit, "used": used, "remaining": max(0, limit - used)}


@router.get("/ai/coach/history")
async def coach_history(request: Request, limit: int = 50):
    """Last N coach chat messages (oldest first)."""
    user = await get_current_user(request)
    msgs = await db.coach_chats.find(
        {"user_id": user["user_id"]},
        {"_id": 0, "user_id": 0},
    ).sort("created_at", -1).to_list(min(limit, 100))
    msgs.reverse()
    return {"messages": msgs}


@router.delete("/ai/coach/history")
async def coach_clear_history(request: Request):
    user = await get_current_user(request)
    res = await db.coach_chats.delete_many({"user_id": user["user_id"]})
    return {"ok": True, "deleted": res.deleted_count}


@router.post("/ai/coach/chat")
async def coach_chat(request: Request):
    """Send a message to the AI coach and get a contextual reply.
    Body: {"message": "..."}"""
    user = await get_current_user(request)
    body = await request.json()
    message = (body.get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Mensagem vazia")
    if len(message) > 1000:
        raise HTTPException(status_code=400, detail="Mensagem muito longa (max 1000 chars)")

    today_iso = datetime.now(timezone.utc).date().isoformat()
    now_iso = datetime.now(timezone.utc).isoformat()

    # Free quota check (3/day)
    if not user.get("is_pro"):
        used = await db.coach_chats.count_documents({
            "user_id": user["user_id"],
            "role": "user",
            "date": today_iso,
        })
        if used >= 3:
            raise HTTPException(status_code=403, detail="COACH_QUOTA_EXCEEDED")

    # Save user message immediately
    user_msg = {
        "user_id": user["user_id"],
        "role": "user",
        "content": message,
        "date": today_iso,
        "created_at": now_iso,
    }
    await db.coach_chats.insert_one(user_msg)

    # Build context
    try:
        context_text = await _build_coach_context(user)
    except Exception as e:
        logger.warning(f"Coach context build failed: {e}")
        context_text = "[CONTEXTO INDISPONÍVEL]"

    # Get last 6 messages for short conversational memory (excluding the one we just inserted)
    history = await db.coach_chats.find(
        {"user_id": user["user_id"]},
        {"_id": 0, "role": 1, "content": 1},
    ).sort("created_at", -1).to_list(7)
    history.reverse()
    if history and history[-1].get("content") == message:
        history = history[:-1]

    # Call GPT-5.2 via Emergent Integrations
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI module not available: {e}")
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="EMERGENT_LLM_KEY missing")

    system_msg = COACH_SYSTEM_PROMPT_BASE + "\n\n" + context_text

    chat = LlmChat(
        api_key=api_key,
        session_id=f"coach-{user['user_id']}-{today_iso}",
        system_message=system_msg,
    ).with_model("openai", "gpt-5.2")

    if history:
        hist_lines = []
        for h in history[-6:]:
            who = "Usuário" if h.get("role") == "user" else "Coach"
            hist_lines.append(f"{who}: {h.get('content', '')}")
        full_prompt = (
            "Histórico recente da conversa:\n"
            + "\n".join(hist_lines)
            + f"\n\nNova mensagem do usuário: {message}"
        )
    else:
        full_prompt = message

    try:
        reply = await chat.send_message(UserMessage(text=full_prompt))
        reply_text = reply if isinstance(reply, str) else str(reply)
    except Exception as e:
        logger.error(f"Coach LLM error: {e}")
        # Roll back the user message so they don't lose quota on error
        await db.coach_chats.delete_one(
            {"created_at": now_iso, "user_id": user["user_id"], "role": "user"}
        )
        raise HTTPException(status_code=500, detail=f"Falha ao gerar resposta: {str(e)[:100]}")

    assistant_msg = {
        "user_id": user["user_id"],
        "role": "assistant",
        "content": reply_text.strip(),
        "date": today_iso,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.coach_chats.insert_one(assistant_msg)

    return {
        "reply": reply_text.strip(),
        "user_message": {k: v for k, v in user_msg.items() if k not in ("user_id", "_id")},
        "assistant_message": {k: v for k, v in assistant_msg.items() if k not in ("user_id", "_id")},
    }
