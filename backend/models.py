"""
Pydantic models for FitKeep backend.
Extracted from server.py for better modularity.
"""
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid


class UserOut(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: Optional[str] = None
    is_pro: Optional[bool] = False
    pro_expiry_date: Optional[str] = None
    has_onboarded: Optional[bool] = False
    onboarded_at: Optional[str] = None


class WorkoutExercise(BaseModel):
    exercise_id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    name: str
    sets: int = 3
    reps: int = 12
    weight: float = 0
    rest_seconds: int = 60


class WorkoutCreate(BaseModel):
    name: str
    exercises: List[WorkoutExercise]
    day_of_week: Optional[str] = None


class WorkoutOut(BaseModel):
    workout_id: str
    user_id: str
    name: str
    exercises: List[Dict[str, Any]]
    day_of_week: Optional[str] = None
    created_at: str


class WorkoutSessionSet(BaseModel):
    set_number: int
    reps: int
    weight: float
    completed: bool = False
    rpe: Optional[int] = None  # 6-10, optional


class WorkoutSessionExercise(BaseModel):
    exercise_name: str
    sets: List[WorkoutSessionSet]


class WorkoutSessionCreate(BaseModel):
    workout_id: str
    workout_name: str
    exercises: List[WorkoutSessionExercise]
    total_volume: float = 0
    duration_minutes: int = 0


class MealItem(BaseModel):
    name: str
    calories: float = 0
    protein: float = 0
    carbs: float = 0
    fat: float = 0


class MealCreate(BaseModel):
    meal_type: str  # breakfast, lunch, dinner, snack
    items: List[MealItem]
    date: Optional[str] = None  # YYYY-MM-DD


class NutritionGoals(BaseModel):
    calories: float = 2000
    protein: float = 150
    carbs: float = 250
    fat: float = 70


class AIWorkoutRequest(BaseModel):
    goal: str  # hypertrophy, weight_loss, strength
    equipment: List[str]  # dumbbells, barbell, machines, bodyweight
    duration_minutes: int = 45
    experience_level: str = "intermediate"
    focus: Optional[str] = "full_body"  # upper, lower, full_body


class AIRecipeRequest(BaseModel):
    ingredients: List[str]
    target_calories: Optional[float] = None
    target_protein: Optional[float] = None
    dietary_preferences: Optional[str] = None
