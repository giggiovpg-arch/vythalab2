"""Personalized readiness scoring.

A single source-of-truth function that turns daily biosignals + the user's
own profile (age, sex, weight, activity level) into a 0..100 readiness score
plus a human-readable component breakdown.

Used by:
  - GET /api/insights/history     (sparkline + dashboard score)
  - GET /api/health/readiness     (Saúde "Health Status" hero)

The model is intentionally explainable. Each axis returns a sub-score and a
short rationale string so the frontend can render correlation insights like
"Low sleep reduced your readiness by 11%."
"""
from __future__ import annotations

from typing import Optional, TypedDict


class DaySignals(TypedDict, total=False):
    sleep_min: Optional[int]      # minutes slept last night
    resting_hr: Optional[int]     # bpm
    hrv_ms: Optional[int]         # rMSSD in ms (if wearable supplies it)
    kcal_burned: Optional[float]  # active calories yesterday (training load)


def _bmr_mifflin(weight_kg: float, height_cm: float, age: int, sex: str) -> float:
    """Mifflin-St Jeor BMR."""
    base = 10 * weight_kg + 6.25 * height_cm - 5 * age
    return base + (5 if (sex or "").lower().startswith("m") else -161)


def _activity_multiplier(level: str) -> float:
    """Convert frequency/experience to a Harris-Benedict-style TDEE multiplier."""
    lvl = (level or "").lower()
    if lvl in ("sedentary", "iniciante", "beginner"):
        return 1.375
    if lvl in ("advanced", "avancado", "avançado", "atleta"):
        return 1.725
    return 1.55  # moderate / intermediate default


def estimate_tdee(user: dict) -> Optional[float]:
    """Estimate user's TDEE (kcal/day). Returns None when profile is incomplete."""
    weight = user.get("weight_kg")
    height = user.get("height_cm")
    age = user.get("age")
    if not weight or not height or not age:
        return None
    bmr = _bmr_mifflin(float(weight), float(height), int(age), user.get("sex") or "m")
    return bmr * _activity_multiplier(user.get("experience_level") or "intermediate")


def _ideal_sleep_window(age: Optional[int]) -> tuple[int, int]:
    """Return (min_optimal_minutes, max_optimal_minutes) for the user's age."""
    if age is None:
        return 420, 540  # 7-9h generic adult
    if age <= 17:
        return 480, 600  # 8-10h teen
    if age <= 64:
        return 420, 540  # 7-9h adult
    return 420, 480      # 7-8h senior


def _ideal_rhr_band(age: Optional[int], sex: Optional[str]) -> tuple[int, int]:
    """Athletic RHR target band (min, max). Outside this band scales the penalty.
    Females typically run ~5 bpm higher than males at the same fitness level.
    """
    base_min, base_max = 55, 65
    if age is None:
        pass
    elif age <= 29:
        base_min, base_max = 55, 65
    elif age <= 39:
        base_min, base_max = 57, 67
    elif age <= 49:
        base_min, base_max = 60, 70
    elif age <= 59:
        base_min, base_max = 62, 72
    else:
        base_min, base_max = 65, 75
    if (sex or "").lower().startswith("f"):
        base_min += 4
        base_max += 4
    return base_min, base_max


def compute_readiness(user: dict, signals: DaySignals) -> dict:
    """Personalized 0..100 readiness score from a single day of signals.

    Args:
        user:     full user document (uses weight_kg, height_cm, age, sex,
                  experience_level). Missing fields → falls back to generic adult.
        signals:  {sleep_min, resting_hr, hrv_ms, kcal_burned}. Any missing key
                  is treated as "no data" and contributes a neutral baseline.

    Returns:
        {
          "score": int,                # final 0..100
          "tier": str,                 # "optimal" | "moderate" | "fatigue"
          "components": {
              "sleep":   {"score": float, "weight": float, "note": str},
              "rhr":     {"score": float, "weight": float, "note": str},
              "hrv":     {"score": float, "weight": float, "note": str},
              "load":    {"score": float, "weight": float, "note": str},
          },
          "tdee_est": Optional[float],
        }
    """
    age = user.get("age")
    sex = user.get("sex")
    tdee = estimate_tdee(user)

    # ── Sleep (35%): age-adjusted optimal window ──────────────────────
    s_min = signals.get("sleep_min") or 0
    low_s, high_s = _ideal_sleep_window(age)
    if s_min == 0:
        sleep_score = 70.0
        sleep_note = "Sem dado de sono — pontuação neutra."
    elif s_min < 300:                              # <5h: severely under-recovered
        sleep_score = 25.0
        sleep_note = "Sono muito baixo — recuperação prejudicada."
    elif s_min < low_s:                            # short
        deficit = (low_s - s_min) / low_s
        sleep_score = max(35.0, 75.0 - deficit * 70)
        sleep_note = f"Sono abaixo do ideal ({s_min // 60}h{s_min % 60}m)."
    elif s_min <= high_s:                          # in the band
        sleep_score = 95.0
        sleep_note = "Sono dentro da janela ideal."
    else:                                          # oversleep
        sleep_score = 85.0
        sleep_note = "Sono prolongado — possível sinal de fadiga acumulada."

    # ── Resting HR (25%): personalized band ──────────────────────────
    rhr = signals.get("resting_hr")
    rhr_min, rhr_max = _ideal_rhr_band(age, sex)
    if rhr is None:
        rhr_score = 70.0
        rhr_note = "FC de repouso não registrada."
    elif rhr < rhr_min - 5:
        rhr_score = 100.0
        rhr_note = "FC de repouso atlética — excelente recuperação."
    elif rhr <= rhr_max:
        # Linear inside band: closer to low end = higher score
        pos = (rhr - rhr_min) / max(1, rhr_max - rhr_min)
        rhr_score = 90.0 - pos * 15.0
        rhr_note = "FC de repouso saudável."
    elif rhr <= rhr_max + 8:
        rhr_score = 60.0
        rhr_note = "FC de repouso elevada — atenção à recuperação."
    else:
        rhr_score = 40.0
        rhr_note = "FC de repouso muito elevada — possível overtraining."

    # ── HRV (20%): higher is better, but missing is OK ───────────────
    hrv = signals.get("hrv_ms")
    if hrv is None or hrv <= 0:
        hrv_score = 70.0
        hrv_note = "HRV não disponível — pontuação neutra."
    elif hrv >= 80:
        hrv_score = 95.0
        hrv_note = "HRV elevada — sistema nervoso bem regulado."
    elif hrv >= 50:
        hrv_score = 80.0
        hrv_note = "HRV estável."
    elif hrv >= 30:
        hrv_score = 55.0
        hrv_note = "HRV reduzida — sinais de estresse acumulado."
    else:
        hrv_score = 35.0
        hrv_note = "HRV baixa — priorize recuperação."

    # ── Training load (20%): relative to TDEE ─────────────────────────
    kcal = float(signals.get("kcal_burned") or 0)
    if tdee is None:
        # No personal data → coarse absolute thresholds
        if kcal == 0:
            load_score = 90.0
            load_note = "Sem carga registrada — recuperação ativa."
        elif kcal < 400:
            load_score = 80.0
            load_note = "Carga leve."
        elif kcal < 700:
            load_score = 65.0
            load_note = "Carga moderada-alta."
        else:
            load_score = 45.0
            load_note = "Carga elevada — atenção à recuperação."
    else:
        ratio = kcal / tdee
        if ratio <= 0.10:
            load_score = 90.0
            load_note = "Carga leve relativa ao TDEE."
        elif ratio <= 0.20:
            load_score = 80.0
            load_note = "Carga moderada — dentro do esperado."
        elif ratio <= 0.30:
            load_score = 60.0
            load_note = "Carga alta — monitore recuperação."
        elif ratio <= 0.45:
            load_score = 45.0
            load_note = "Carga muito alta — risco de fadiga."
        else:
            load_score = 30.0
            load_note = "Carga extrema — recuperação prioritária."

    # ── Final weighted score ──────────────────────────────────────────
    weights = {"sleep": 0.35, "rhr": 0.25, "hrv": 0.20, "load": 0.20}
    final = (
        sleep_score * weights["sleep"]
        + rhr_score * weights["rhr"]
        + hrv_score * weights["hrv"]
        + load_score * weights["load"]
    )
    score = int(max(0, min(100, round(final))))

    if score >= 75:
        tier = "optimal"
    elif score >= 50:
        tier = "moderate"
    else:
        tier = "fatigue"

    return {
        "score": score,
        "tier": tier,
        "components": {
            "sleep": {"score": round(sleep_score, 1), "weight": weights["sleep"], "note": sleep_note},
            "rhr":   {"score": round(rhr_score, 1), "weight": weights["rhr"], "note": rhr_note},
            "hrv":   {"score": round(hrv_score, 1), "weight": weights["hrv"], "note": hrv_note},
            "load":  {"score": round(load_score, 1), "weight": weights["load"], "note": load_note},
        },
        "tdee_est": round(tdee) if tdee else None,
    }
