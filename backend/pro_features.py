"""
VythaLab — Pro Monetization Routes
====================================
Top 5 Pro features:
  1. Readiness Score  — Daily formula-based score 0-100
  2. AI Running Plan  — AI generates training plan
  3. AI Post-Run Analysis — analyzes a single running session
  4. AI Weekly Insights — AI summary of the week
  5. (Audio Coach is 100% frontend, no backend needed)

All endpoints require `is_pro=true`. Returns 403 with detail "PRO_ONLY" so
that the existing `handleProGate` helper triggers the paywall.
"""
import os
import uuid
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Request, Depends
from pydantic import BaseModel
from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger("vythalab.pro")

router = APIRouter(prefix="/pro", tags=["pro"])


# ─── Models ──────────────────────────────────────────
class RunningPlanRequest(BaseModel):
    goal: str  # "5k", "10k", "half_marathon", "marathon"
    weeks: int = 8
    runs_per_week: int = 3
    current_level: str = "intermediate"  # beginner|intermediate|advanced
    target_pace: Optional[str] = None  # "5:30" min/km


class PostRunAnalysisRequest(BaseModel):
    session_id: str


# ─── Helpers ──────────────────────────────────────────
def _require_pro(user: dict):
    if not user.get("is_pro", False):
        raise HTTPException(status_code=403, detail="PRO_ONLY")


def _llm_chat(session_name: str, user_id: str, system: str):
    """Builds a LlmChat instance with the universal Emergent LLM key."""
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI module not available: {e}")
    api_key = os.environ.get("EMERGENT_LLM_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="EMERGENT_LLM_KEY missing")
    chat = LlmChat(
        api_key=api_key,
        session_id=f"{session_name}-{user_id}-{uuid.uuid4().hex[:6]}",
        system_message=system,
    ).with_model("openai", "gpt-5.2")
    return chat, UserMessage


def _strip_md(text: str) -> str:
    """Strip ```json fences if present."""
    t = text.strip()
    if t.startswith("```"):
        t = t.split("```")[1]
        if t.startswith("json"):
            t = t[4:].strip()
    return t


# ─── Factory: routes need access to db + get_current_user ──
def build_pro_router(db: AsyncIOMotorDatabase, get_current_user):
    """Builds the APIRouter, injecting dependencies from server.py."""

    # ─── 1) READINESS SCORE ─────────────────────────────────
    @router.get("/readiness")
    async def readiness(request: Request):
        """Formula-based readiness 0-100. PRO_ONLY.

        Components (weighted):
          - Muscle recovery (40%): % muscles fully recovered
          - Sleep last night (20%): hours
          - Last training RPE (15%): inverse (higher RPE → less ready)
          - Workout consistency 7d (15%): adherence
          - Active calories / steps last 24h (10%): mild activity good
        """
        user = await get_current_user(request)
        _require_pro(user)
        uid = user["user_id"]

        # --- Component 1: Muscle recovery (use existing logic from /api/recovery)
        since = (datetime.now(timezone.utc) - timedelta(days=14)).isoformat()
        sessions = await db.workout_sessions.find(
            {"user_id": uid, "created_at": {"$gte": since}},
            {"_id": 0},
        ).sort("created_at", -1).to_list(200)
        # Recovery hours per muscle (simplified, mirror server.py constants)
        RECOVERY = {
            "chest": 48, "back": 48, "shoulders": 48, "biceps": 36, "triceps": 36,
            "legs": 72, "glutes": 72, "abs": 24, "calves": 36, "forearms": 24,
        }
        muscle_last: dict = {}
        for s in sessions:
            for ex in (s.get("exercises") or []):
                name = (ex.get("exercise_name") or ex.get("name") or "").lower()
                created = s.get("created_at") or ""
                # Very simple muscle mapping
                for m in RECOVERY.keys():
                    if m in name or {"chest":"peito","back":"costas","shoulders":"ombro",
                                     "biceps":"biceps","triceps":"triceps","legs":"perna",
                                     "glutes":"gluteo","abs":"abdom","calves":"panturr",
                                     "forearms":"antebra"}.get(m, "") in name:
                        cur = muscle_last.get(m)
                        if not cur or created > cur:
                            muscle_last[m] = created
        now = datetime.now(timezone.utc)
        ready_count = 0
        for m, hrs in RECOVERY.items():
            last = muscle_last.get(m)
            if not last:
                ready_count += 1
                continue
            try:
                dt = datetime.fromisoformat(last.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                hours_ago = (now - dt).total_seconds() / 3600
                if hours_ago >= hrs:
                    ready_count += 1
            except Exception:
                ready_count += 1
        recovery_pct = (ready_count / len(RECOVERY)) * 100  # 0-100

        # --- Component 2: Sleep (last health snapshot)
        snap = await db.health_snapshots.find_one(
            {"user_id": uid}, sort=[("date", -1)]
        )
        sleep_hours = (snap or {}).get("sleep_hours") or 0
        sleep_pct = min(100, (sleep_hours / 8.0) * 100) if sleep_hours else 50

        # --- Component 3: Last training RPE (inverse)
        last_session = await db.workout_sessions.find_one(
            {"user_id": uid},
            sort=[("created_at", -1)],
        )
        last_rpe = 0
        if last_session:
            for ex in (last_session.get("exercises") or []):
                for st in (ex.get("sets") or []):
                    if st.get("rpe"):
                        last_rpe = max(last_rpe, st["rpe"])
        # RPE 0 = no recent training → neutral 70. RPE 6→100, 7→85, 8→70, 9→50, 10→25
        if last_rpe == 0:
            rpe_pct = 70
        else:
            rpe_pct = max(10, 130 - (last_rpe * 10))

        # --- Component 4: Adherence 7d (workouts vs goal)
        wk_since = (now - timedelta(days=7)).isoformat()
        wk_count = await db.workout_sessions.count_documents(
            {"user_id": uid, "created_at": {"$gte": wk_since}}
        )
        target_weekly = (user.get("goals") or {}).get("workouts_per_week", 4)
        adh_pct = min(100, (wk_count / max(1, target_weekly)) * 100)

        # --- Component 5: Activity (steps last 24h)
        steps = (snap or {}).get("steps") or 0
        steps_pct = min(100, (steps / 8000) * 100) if steps else 60  # neutral if unknown

        # --- Final weighted score
        score = round(
            recovery_pct * 0.40
            + sleep_pct * 0.20
            + rpe_pct * 0.15
            + adh_pct * 0.15
            + steps_pct * 0.10
        )

        # Status + recommendation
        if score >= 80:
            status = "excellent"
            recommendation = "Pronto pra dar tudo de si! Treino pesado liberado 🔥"
        elif score >= 60:
            status = "good"
            recommendation = "Bem recuperado. Treino normal com intensidade habitual ✅"
        elif score >= 40:
            status = "moderate"
            recommendation = "Recuperação parcial. Considere reduzir volume 10-15% ⚠️"
        else:
            status = "low"
            recommendation = "Recuperação baixa. Foque em mobilidade ou descanso 💤"

        return {
            "score": score,
            "status": status,
            "recommendation": recommendation,
            "components": {
                "recovery": round(recovery_pct),
                "sleep": round(sleep_pct),
                "rpe": round(rpe_pct),
                "adherence": round(adh_pct),
                "activity": round(steps_pct),
            },
            "calculated_at": now.isoformat(),
        }

    # ─── 2) AI RUNNING PLAN ─────────────────────────────────
    @router.post("/running-plan/generate")
    async def generate_running_plan(data: RunningPlanRequest, request: Request):
        user = await get_current_user(request)
        _require_pro(user)
        chat, UserMessage = _llm_chat(
            "running-plan",
            user["user_id"],
            "Você é um treinador de corrida brasileiro. Crie planos progressivos, "
            "seguros e baseados em ciência. Retorne APENAS JSON válido em pt-BR."
        )
        pace = f"Pace alvo: {data.target_pace} min/km. " if data.target_pace else ""
        prompt = f"""Crie um plano de corrida progressivo de {data.weeks} semanas pra
um corredor {data.current_level} com objetivo {data.goal.upper()}. {pace}
{data.runs_per_week} corridas por semana.

Responda APENAS com JSON válido neste formato:
{{
  "name": "Plano {data.goal.upper()} em {data.weeks} semanas",
  "goal": "{data.goal}",
  "weeks": {data.weeks},
  "summary": "Resumo curto em 1-2 frases.",
  "schedule": [
    {{
      "week": 1,
      "focus": "Adaptação aeróbica base",
      "runs": [
        {{"day": "Seg", "type": "Easy", "distance_km": 3.0, "pace": "6:30", "notes": "Conversação"}},
        {{"day": "Qua", "type": "Tempo", "distance_km": 4.0, "pace": "5:45", "notes": "Pace controlado"}},
        {{"day": "Sáb", "type": "Long", "distance_km": 6.0, "pace": "6:45", "notes": "Tranquilo"}}
      ]
    }}
  ],
  "tips": ["Dica 1...", "Dica 2...", "Dica 3..."]
}}

IMPORTANTE: schedule deve ter exatamente {data.weeks} semanas progressivas."""
        try:
            resp = await chat.send_message(UserMessage(text=prompt))
            import json as _json
            plan = _json.loads(_strip_md(resp))
            # Save to DB
            plan_id = str(uuid.uuid4())
            doc = {
                "plan_id": plan_id,
                "user_id": user["user_id"],
                "created_at": datetime.now(timezone.utc).isoformat(),
                **plan,
            }
            await db.running_plans.insert_one(doc)
            doc.pop("_id", None)
            return doc
        except Exception as e:
            logger.error(f"Running plan failed: {e}")
            raise HTTPException(status_code=500, detail=f"AI plan generation failed: {e}")

    @router.get("/running-plan")
    async def get_running_plan(request: Request):
        """Returns the user's latest running plan (or null)."""
        user = await get_current_user(request)
        _require_pro(user)
        plan = await db.running_plans.find_one(
            {"user_id": user["user_id"]},
            sort=[("created_at", -1)],
            projection={"_id": 0},
        )
        return plan or {}

    # ─── 3) AI POST-RUN ANALYSIS ────────────────────────────
    @router.post("/post-run-analysis")
    async def post_run_analysis(data: PostRunAnalysisRequest, request: Request):
        user = await get_current_user(request)
        _require_pro(user)
        sess = await db.run_sessions.find_one(
            {"run_id": data.session_id, "user_id": user["user_id"]},
            projection={"_id": 0},
        )
        if not sess:
            raise HTTPException(status_code=404, detail="Session not found")

        # Recent runs for trend context
        recent = await db.run_sessions.find(
            {"user_id": user["user_id"]},
            projection={"_id": 0},
        ).sort("created_at", -1).limit(10).to_list(10)

        chat, UserMessage = _llm_chat(
            "post-run",
            user["user_id"],
            "Você é um treinador de corrida brasileiro. Faça análises curtas, "
            "objetivas e motivadoras. Sempre em pt-BR. Retorne APENAS JSON."
        )
        prompt = f"""Analise esta corrida:
Distância: {sess.get('distance_km')} km
Pace médio: {sess.get('avg_pace')}
Duração: {sess.get('duration_min')} min
HR média: {sess.get('avg_hr', 'N/A')} bpm
Calorias: {sess.get('calories', 'N/A')}

Últimas 10 corridas (resumo): {[
    {'km': r.get('distance_km'), 'pace': r.get('avg_pace')} for r in recent[:10]
]}

Responda APENAS JSON:
{{
  "headline": "Frase curta e motivadora sobre esta corrida.",
  "highlights": ["3 pontos positivos curtos"],
  "improvements": ["2 pontos pra melhorar"],
  "trend_insight": "1 insight sobre a tendência das últimas semanas.",
  "next_workout": "Sugestão concreta pra próxima corrida (ex: 'Long run 8km easy')."
}}"""
        try:
            resp = await chat.send_message(UserMessage(text=prompt))
            import json as _json
            analysis = _json.loads(_strip_md(resp))
            # Persist
            await db.run_sessions.update_one(
                {"run_id": data.session_id, "user_id": user["user_id"]},
                {"$set": {"ai_analysis": analysis, "ai_analyzed_at": datetime.now(timezone.utc).isoformat()}},
            )
            return analysis
        except Exception as e:
            logger.error(f"Post-run analysis failed: {e}")
            raise HTTPException(status_code=500, detail=f"AI analysis failed: {e}")

    # ─── 4) AI WEEKLY INSIGHTS ──────────────────────────────
    @router.get("/weekly-insights")
    async def weekly_insights(request: Request):
        user = await get_current_user(request)
        _require_pro(user)
        uid = user["user_id"]
        week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()

        # Aggregate week stats
        wk_sessions = await db.workout_sessions.find(
            {"user_id": uid, "created_at": {"$gte": week_ago}},
            projection={"_id": 0},
        ).to_list(50)
        wk_runs = await db.run_sessions.find(
            {"user_id": uid, "created_at": {"$gte": week_ago}},
            projection={"_id": 0},
        ).to_list(50)
        wk_meals = await db.meals.find(
            {"user_id": uid, "date": {"$gte": (datetime.now(timezone.utc) - timedelta(days=7)).date().isoformat()}},
            projection={"_id": 0},
        ).to_list(100)

        total_volume = sum(s.get("total_volume", 0) for s in wk_sessions)
        avg_calories = round(sum(m.get("total_calories", 0) for m in wk_meals) / 7) if wk_meals else 0
        avg_protein = round(sum(m.get("total_protein", 0) for m in wk_meals) / 7) if wk_meals else 0
        run_km = sum(r.get("distance_km", 0) for r in wk_runs)

        chat, UserMessage = _llm_chat(
            "weekly",
            uid,
            "Você é um coach holístico em fitness brasileiro. Use os dados "
            "pra dar insights úteis, curtos e acionáveis em pt-BR. Retorne APENAS JSON."
        )
        prompt = f"""Dados da semana do atleta:
- Treinos completados: {len(wk_sessions)}
- Volume total: {round(total_volume)} kg
- Corridas: {len(wk_runs)} ({round(run_km, 1)} km totais)
- Média calorias/dia: {avg_calories} kcal
- Média proteína/dia: {avg_protein} g

Responda APENAS JSON:
{{
  "headline": "Resumo da semana em 1 frase",
  "wins": ["3 conquistas concretas"],
  "concerns": ["1-2 pontos de atenção"],
  "next_week_focus": "Frase curta com foco pra próxima semana.",
  "key_metric": {{"label": "Métrica em destaque", "value": "X", "unit": "kg/km/etc"}}
}}"""
        try:
            resp = await chat.send_message(UserMessage(text=prompt))
            import json as _json
            insights = _json.loads(_strip_md(resp))
            insights["stats"] = {
                "workouts": len(wk_sessions),
                "total_volume_kg": round(total_volume),
                "runs": len(wk_runs),
                "run_km": round(run_km, 1),
                "avg_calories": avg_calories,
                "avg_protein": avg_protein,
            }
            insights["generated_at"] = datetime.now(timezone.utc).isoformat()
            return insights
        except Exception as e:
            logger.error(f"Weekly insights failed: {e}")
            raise HTTPException(status_code=500, detail=f"AI insights failed: {e}")

    return router
