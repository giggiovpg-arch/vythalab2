"""
FitPulse API Backend Tests
Tests: Auth, Dashboard, Workouts, Meals, Achievements, Profile, AI Generation
"""
import pytest
import requests
import os
import time

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL')
if not BASE_URL:
    raise ValueError("EXPO_PUBLIC_BACKEND_URL environment variable not set")

BASE_URL = BASE_URL.rstrip('/')
TEST_TOKEN = "test_session_fitpulse_123"

@pytest.fixture
def api_client():
    """Shared requests session with auth token"""
    session = requests.Session()
    session.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {TEST_TOKEN}"
    })
    return session

class TestAuth:
    """Authentication endpoint tests"""
    
    def test_auth_me_with_bearer_token(self, api_client):
        """Test /api/auth/me returns user data with Bearer token"""
        response = api_client.get(f"{BASE_URL}/api/auth/me")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert "user_id" in data, "Response missing user_id"
        assert "email" in data, "Response missing email"
        assert "name" in data, "Response missing name"
        assert data["user_id"] == "test-user-fitpulse", f"Expected test-user-fitpulse, got {data['user_id']}"
        assert data["email"] == "testuser@fitpulse.com", f"Expected testuser@fitpulse.com, got {data['email']}"
        print(f"✓ Auth /api/auth/me successful: {data['name']}")
    
    def test_auth_me_without_token(self):
        """Test /api/auth/me returns 401 without token"""
        response = requests.get(f"{BASE_URL}/api/auth/me")
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Auth /api/auth/me correctly rejects unauthenticated request")

class TestDashboard:
    """Dashboard endpoint tests"""
    
    def test_dashboard_returns_stats(self, api_client):
        """Test /api/dashboard returns dashboard stats"""
        response = api_client.get(f"{BASE_URL}/api/dashboard")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        required_fields = [
            "workouts_this_week", "total_volume_week", "today_calories", 
            "today_protein", "streak", "level", "level_name", "xp", 
            "xp_to_next_level", "nutrition_goals"
        ]
        for field in required_fields:
            assert field in data, f"Dashboard response missing field: {field}"
        
        assert isinstance(data["workouts_this_week"], int), "workouts_this_week should be int"
        assert isinstance(data["streak"], int), "streak should be int"
        assert isinstance(data["level"], int), "level should be int"
        assert data["streak"] == 5, f"Expected streak 5, got {data['streak']}"
        assert data["level"] == 2, f"Expected level 2, got {data['level']}"
        print(f"✓ Dashboard stats: {data['workouts_this_week']} workouts, streak {data['streak']}, level {data['level']}")

class TestWorkouts:
    """Workout CRUD operations tests"""
    
    def test_get_workouts_list(self, api_client):
        """Test GET /api/workouts returns list"""
        response = api_client.get(f"{BASE_URL}/api/workouts")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert isinstance(data, list), "Workouts should return a list"
        print(f"✓ GET /api/workouts successful: {len(data)} workouts")
    
    def test_create_workout_and_verify(self, api_client):
        """Test POST /api/workouts creates workout and verify with GET"""
        workout_payload = {
            "name": "TEST_Chest Day",
            "exercises": [
                {
                    "name": "Bench Press",
                    "sets": 4,
                    "reps": 10,
                    "weight": 80,
                    "rest_seconds": 90
                },
                {
                    "name": "Incline Dumbbell Press",
                    "sets": 3,
                    "reps": 12,
                    "weight": 30,
                    "rest_seconds": 60
                }
            ],
            "day_of_week": "Monday"
        }
        
        # Create workout
        response = api_client.post(f"{BASE_URL}/api/workouts", json=workout_payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        created = response.json()
        assert "workout_id" in created, "Response missing workout_id"
        assert created["name"] == "TEST_Chest Day", f"Expected 'TEST_Chest Day', got {created['name']}"
        assert len(created["exercises"]) == 2, f"Expected 2 exercises, got {len(created['exercises'])}"
        
        workout_id = created["workout_id"]
        print(f"✓ Created workout: {workout_id}")
        
        # Verify workout persisted by fetching list
        get_response = api_client.get(f"{BASE_URL}/api/workouts")
        assert get_response.status_code == 200
        workouts = get_response.json()
        
        found = any(w["workout_id"] == workout_id for w in workouts)
        assert found, f"Created workout {workout_id} not found in GET /api/workouts"
        print(f"✓ Verified workout {workout_id} persisted in database")
        
        # Cleanup: delete the test workout
        delete_response = api_client.delete(f"{BASE_URL}/api/workouts/{workout_id}")
        assert delete_response.status_code == 200, f"Failed to delete workout: {delete_response.status_code}"
        print(f"✓ Cleaned up test workout {workout_id}")
    
    def test_delete_workout(self, api_client):
        """Test DELETE /api/workouts/{id} removes workout"""
        # First create a workout to delete
        workout_payload = {
            "name": "TEST_Delete Me",
            "exercises": [{"name": "Squat", "sets": 3, "reps": 10, "weight": 100, "rest_seconds": 90}]
        }
        create_response = api_client.post(f"{BASE_URL}/api/workouts", json=workout_payload)
        assert create_response.status_code == 200
        workout_id = create_response.json()["workout_id"]
        
        # Delete it
        delete_response = api_client.delete(f"{BASE_URL}/api/workouts/{workout_id}")
        assert delete_response.status_code == 200, f"Expected 200, got {delete_response.status_code}"
        
        # Verify it's gone
        get_response = api_client.get(f"{BASE_URL}/api/workouts")
        workouts = get_response.json()
        found = any(w["workout_id"] == workout_id for w in workouts)
        assert not found, f"Workout {workout_id} still exists after deletion"
        print(f"✓ DELETE /api/workouts/{workout_id} successful")

class TestMeals:
    """Nutrition/Meals CRUD operations tests"""
    
    def test_create_meal_and_verify(self, api_client):
        """Test POST /api/meals creates meal and verify with GET"""
        meal_payload = {
            "meal_type": "lunch",
            "items": [
                {"name": "TEST_Chicken Breast", "calories": 165, "protein": 31, "carbs": 0, "fat": 3.6},
                {"name": "TEST_Brown Rice", "calories": 216, "protein": 5, "carbs": 45, "fat": 1.8}
            ]
        }
        
        # Create meal
        response = api_client.post(f"{BASE_URL}/api/meals", json=meal_payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        created = response.json()
        assert "meal_id" in created, "Response missing meal_id"
        assert created["meal_type"] == "lunch", f"Expected 'lunch', got {created['meal_type']}"
        assert created["total_calories"] == 381, f"Expected 381 calories, got {created['total_calories']}"
        assert created["total_protein"] == 36, f"Expected 36g protein, got {created['total_protein']}"
        
        meal_id = created["meal_id"]
        print(f"✓ Created meal: {meal_id} with {created['total_calories']} kcal")
        
        # Verify meal persisted
        today = created["date"]
        get_response = api_client.get(f"{BASE_URL}/api/meals?date={today}")
        assert get_response.status_code == 200
        meals = get_response.json()
        
        found = any(m["meal_id"] == meal_id for m in meals)
        assert found, f"Created meal {meal_id} not found in GET /api/meals"
        print(f"✓ Verified meal {meal_id} persisted in database")
        
        # Cleanup
        delete_response = api_client.delete(f"{BASE_URL}/api/meals/{meal_id}")
        assert delete_response.status_code == 200
        print(f"✓ Cleaned up test meal {meal_id}")
    
    def test_get_daily_nutrition(self, api_client):
        """Test GET /api/nutrition/daily returns daily summary"""
        response = api_client.get(f"{BASE_URL}/api/nutrition/daily")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert "date" in data, "Response missing date"
        assert "totals" in data, "Response missing totals"
        assert "goals" in data, "Response missing goals"
        assert "meals" in data, "Response missing meals"
        
        assert "calories" in data["totals"], "Totals missing calories"
        assert "protein" in data["totals"], "Totals missing protein"
        print(f"✓ Daily nutrition: {data['totals']['calories']} kcal, {data['totals']['protein']}g protein")

class TestAchievements:
    """Achievements endpoint tests"""
    
    def test_get_achievements_list(self, api_client):
        """Test GET /api/achievements returns list with unlocked status"""
        response = api_client.get(f"{BASE_URL}/api/achievements")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert isinstance(data, list), "Achievements should return a list"
        assert len(data) > 0, "Achievements list should not be empty"
        
        # Check structure of first achievement
        first = data[0]
        required_fields = ["id", "name", "description", "xp", "unlocked"]
        for field in required_fields:
            assert field in first, f"Achievement missing field: {field}"
        
        unlocked_count = sum(1 for a in data if a["unlocked"])
        print(f"✓ GET /api/achievements successful: {len(data)} total, {unlocked_count} unlocked")

class TestProfile:
    """Profile endpoint tests"""
    
    def test_get_profile(self, api_client):
        """Test GET /api/profile returns user profile with stats"""
        response = api_client.get(f"{BASE_URL}/api/profile")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        required_fields = [
            "user_id", "email", "name", "streak", "level", "xp",
            "total_workouts", "total_prs", "achievements_count", "nutrition_goals"
        ]
        for field in required_fields:
            assert field in data, f"Profile response missing field: {field}"
        
        assert data["user_id"] == "test-user-fitpulse", f"Expected test-user-fitpulse, got {data['user_id']}"
        assert data["email"] == "testuser@fitpulse.com", f"Expected testuser@fitpulse.com, got {data['email']}"
        print(f"✓ Profile: {data['name']}, Level {data['level']}, {data['total_workouts']} workouts")

class TestAIGeneration:
    """AI workout and recipe generation tests"""
    
    def test_generate_workout_with_ai(self, api_client):
        """Test POST /api/ai/generate-workout generates workout via AI"""
        ai_payload = {
            "goal": "hypertrophy",
            "equipment": ["dumbbells", "barbell"],
            "duration_minutes": 45,
            "experience_level": "intermediate"
        }
        
        response = api_client.post(f"{BASE_URL}/api/ai/generate-workout", json=ai_payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert "name" in data, "AI workout response missing name"
        assert "exercises" in data, "AI workout response missing exercises"
        assert isinstance(data["exercises"], list), "Exercises should be a list"
        assert len(data["exercises"]) > 0, "AI should generate at least one exercise"
        
        # Check exercise structure
        first_ex = data["exercises"][0]
        assert "name" in first_ex, "Exercise missing name"
        assert "sets" in first_ex, "Exercise missing sets"
        assert "reps" in first_ex, "Exercise missing reps"
        
        print(f"✓ AI generated workout: '{data['name']}' with {len(data['exercises'])} exercises")
        print(f"  First exercise: {first_ex['name']} - {first_ex['sets']}x{first_ex['reps']}")
    
    def test_generate_recipe_with_ai(self, api_client):
        """Test POST /api/ai/generate-recipe generates recipe via AI"""
        recipe_payload = {
            "ingredients": ["chicken", "rice", "broccoli"],
            "target_protein": 40,
            "target_calories": 500
        }
        
        response = api_client.post(f"{BASE_URL}/api/ai/generate-recipe", json=recipe_payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert "name" in data, "AI recipe response missing name"
        assert "ingredients" in data, "AI recipe response missing ingredients"
        assert "instructions" in data, "AI recipe response missing instructions"
        assert "nutrition" in data, "AI recipe response missing nutrition"
        
        assert isinstance(data["ingredients"], list), "Ingredients should be a list"
        assert isinstance(data["instructions"], list), "Instructions should be a list"
        
        print(f"✓ AI generated recipe: '{data['name']}'")
        print(f"  Nutrition: {data['nutrition']['calories']} kcal, {data['nutrition']['protein']}g protein")

if __name__ == "__main__":
    pytest.main([__file__, "-v"])
