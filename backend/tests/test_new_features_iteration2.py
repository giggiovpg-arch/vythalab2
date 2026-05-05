"""
FitPulse API Backend Tests - Iteration 2: New Features
Tests: Running Tracker, Progress Charts, Notification Preferences
"""
import pytest
import requests
import os
from datetime import datetime, timedelta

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

class TestRunningTracker:
    """Running tracker endpoints - POST and GET /api/runs"""
    
    def test_create_run_with_pace_calculation(self, api_client):
        """Test POST /api/runs creates run session with automatic pace calculation"""
        run_payload = {
            "distance_km": 5.0,
            "duration_seconds": 1500,  # 25 minutes = 5:00 min/km pace
            "calories_burned": 300,
            "route_points": [
                {"lat": 37.7749, "lng": -122.4194},
                {"lat": 37.7750, "lng": -122.4195},
                {"lat": 37.7751, "lng": -122.4196}
            ]
        }
        
        # Create run
        response = api_client.post(f"{BASE_URL}/api/runs", json=run_payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        created = response.json()
        assert "run_id" in created, "Response missing run_id"
        assert "avg_pace" in created, "Response missing avg_pace"
        assert created["distance_km"] == 5.0, f"Expected 5.0 km, got {created['distance_km']}"
        assert created["duration_seconds"] == 1500, f"Expected 1500 seconds, got {created['duration_seconds']}"
        assert created["calories_burned"] == 300, f"Expected 300 calories, got {created['calories_burned']}"
        
        # Verify pace calculation (1500 seconds / 5 km = 300 sec/km = 5:00 min/km)
        assert created["avg_pace"] == "5:00", f"Expected pace '5:00', got '{created['avg_pace']}'"
        
        # Verify route points stored
        assert "route_points" in created, "Response missing route_points"
        assert len(created["route_points"]) == 3, f"Expected 3 route points, got {len(created['route_points'])}"
        
        run_id = created["run_id"]
        print(f"✓ Created run: {run_id} - {created['distance_km']}km in {created['avg_pace']} min/km")
        
        # Verify run persisted by fetching list
        get_response = api_client.get(f"{BASE_URL}/api/runs")
        assert get_response.status_code == 200
        runs = get_response.json()
        
        found = any(r["run_id"] == run_id for r in runs)
        assert found, f"Created run {run_id} not found in GET /api/runs"
        print(f"✓ Verified run {run_id} persisted in database")
    
    def test_get_runs_list(self, api_client):
        """Test GET /api/runs returns list of runs"""
        response = api_client.get(f"{BASE_URL}/api/runs")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert isinstance(data, list), "Runs should return a list"
        print(f"✓ GET /api/runs successful: {len(data)} runs")
        
        # If there are runs, verify structure
        if len(data) > 0:
            first_run = data[0]
            required_fields = ["run_id", "user_id", "distance_km", "duration_seconds", "avg_pace", "calories_burned", "date"]
            for field in required_fields:
                assert field in first_run, f"Run missing field: {field}"
            print(f"  First run: {first_run['distance_km']}km at {first_run['avg_pace']} min/km")

class TestProgressCharts:
    """Progress chart endpoints - nutrition, volume, runs"""
    
    def test_get_nutrition_progress(self, api_client):
        """Test GET /api/progress/nutrition?days=7 returns daily nutrition data"""
        response = api_client.get(f"{BASE_URL}/api/progress/nutrition?days=7")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert isinstance(data, list), "Nutrition progress should return a list"
        assert len(data) == 7, f"Expected 7 days of data, got {len(data)}"
        
        # Verify structure of each day
        for day in data:
            required_fields = ["date", "calories", "protein", "carbs", "fat"]
            for field in required_fields:
                assert field in day, f"Day data missing field: {field}"
            
            # Verify data types
            assert isinstance(day["calories"], (int, float)), "Calories should be numeric"
            assert isinstance(day["protein"], (int, float)), "Protein should be numeric"
            assert isinstance(day["carbs"], (int, float)), "Carbs should be numeric"
            assert isinstance(day["fat"], (int, float)), "Fat should be numeric"
        
        # Verify dates are in chronological order
        dates = [day["date"] for day in data]
        assert dates == sorted(dates), "Dates should be in chronological order"
        
        print(f"✓ GET /api/progress/nutrition?days=7 successful: {len(data)} days")
        print(f"  Date range: {data[0]['date']} to {data[-1]['date']}")
        print(f"  Latest day: {data[-1]['calories']} kcal, {data[-1]['protein']}g protein")
    
    def test_get_volume_progress(self, api_client):
        """Test GET /api/progress/volume?days=7 returns daily training volume"""
        response = api_client.get(f"{BASE_URL}/api/progress/volume?days=7")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert isinstance(data, list), "Volume progress should return a list"
        assert len(data) == 7, f"Expected 7 days of data, got {len(data)}"
        
        # Verify structure
        for day in data:
            assert "date" in day, "Day data missing date"
            assert "volume" in day, "Day data missing volume"
            assert isinstance(day["volume"], (int, float)), "Volume should be numeric"
        
        # Verify dates are in chronological order
        dates = [day["date"] for day in data]
        assert dates == sorted(dates), "Dates should be in chronological order"
        
        total_volume = sum(day["volume"] for day in data)
        print(f"✓ GET /api/progress/volume?days=7 successful: {len(data)} days")
        print(f"  Total volume (7 days): {total_volume}kg")
    
    def test_get_run_progress(self, api_client):
        """Test GET /api/progress/runs?days=30 returns run history"""
        response = api_client.get(f"{BASE_URL}/api/progress/runs?days=30")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert isinstance(data, list), "Run progress should return a list"
        print(f"✓ GET /api/progress/runs?days=30 successful: {len(data)} runs")
        
        # If there are runs, verify structure
        if len(data) > 0:
            for run in data:
                required_fields = ["run_id", "distance_km", "duration_seconds", "avg_pace", "date"]
                for field in required_fields:
                    assert field in run, f"Run missing field: {field}"
            
            # Verify dates are within 30 days
            today = datetime.now().strftime("%Y-%m-%d")
            thirty_days_ago = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d")
            
            for run in data:
                assert run["date"] >= thirty_days_ago, f"Run date {run['date']} is older than 30 days"
                assert run["date"] <= today, f"Run date {run['date']} is in the future"
            
            total_distance = sum(r["distance_km"] for r in data)
            print(f"  Total distance (30 days): {total_distance}km")

class TestNotificationPreferences:
    """Notification preferences endpoints - GET and PUT"""
    
    def test_get_notification_preferences_defaults(self, api_client):
        """Test GET /api/notifications/preferences returns default preferences"""
        response = api_client.get(f"{BASE_URL}/api/notifications/preferences")
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        required_fields = [
            "user_id", "workout_reminder", "workout_time", 
            "meal_reminder", "meal_times", "streak_reminder", "streak_time"
        ]
        for field in required_fields:
            assert field in data, f"Preferences missing field: {field}"
        
        # Verify data types
        assert isinstance(data["workout_reminder"], bool), "workout_reminder should be boolean"
        assert isinstance(data["meal_reminder"], bool), "meal_reminder should be boolean"
        assert isinstance(data["streak_reminder"], bool), "streak_reminder should be boolean"
        assert isinstance(data["workout_time"], str), "workout_time should be string"
        assert isinstance(data["streak_time"], str), "streak_time should be string"
        assert isinstance(data["meal_times"], list), "meal_times should be list"
        
        # Verify default values
        assert data["workout_reminder"] == True, "Default workout_reminder should be True"
        assert data["meal_reminder"] == True, "Default meal_reminder should be True"
        assert data["streak_reminder"] == True, "Default streak_reminder should be True"
        assert data["workout_time"] == "07:00", f"Default workout_time should be '07:00', got '{data['workout_time']}'"
        assert data["streak_time"] == "20:00", f"Default streak_time should be '20:00', got '{data['streak_time']}'"
        assert data["meal_times"] == ["08:00", "12:00", "19:00"], f"Default meal_times incorrect: {data['meal_times']}"
        
        print(f"✓ GET /api/notifications/preferences successful")
        print(f"  Workout reminder: {data['workout_time']}, Streak reminder: {data['streak_time']}")
    
    def test_update_notification_preferences(self, api_client):
        """Test PUT /api/notifications/preferences updates preferences"""
        # First get current preferences
        get_response = api_client.get(f"{BASE_URL}/api/notifications/preferences")
        assert get_response.status_code == 200
        original_prefs = get_response.json()
        
        # Update preferences
        updated_prefs = {
            "workout_reminder": False,
            "workout_time": "06:00",
            "meal_reminder": True,
            "meal_times": ["07:00", "13:00", "20:00"],
            "streak_reminder": True,
            "streak_time": "21:00"
        }
        
        put_response = api_client.put(f"{BASE_URL}/api/notifications/preferences", json=updated_prefs)
        assert put_response.status_code == 200, f"Expected 200, got {put_response.status_code}: {put_response.text}"
        
        updated = put_response.json()
        assert updated["workout_reminder"] == False, "workout_reminder should be False"
        assert updated["workout_time"] == "06:00", f"workout_time should be '06:00', got '{updated['workout_time']}'"
        assert updated["meal_times"] == ["07:00", "13:00", "20:00"], f"meal_times incorrect: {updated['meal_times']}"
        assert updated["streak_time"] == "21:00", f"streak_time should be '21:00', got '{updated['streak_time']}'"
        
        print(f"✓ PUT /api/notifications/preferences successful")
        print(f"  Updated workout_time to {updated['workout_time']}, streak_time to {updated['streak_time']}")
        
        # Verify changes persisted by fetching again
        verify_response = api_client.get(f"{BASE_URL}/api/notifications/preferences")
        assert verify_response.status_code == 200
        verified = verify_response.json()
        
        assert verified["workout_reminder"] == False, "workout_reminder change not persisted"
        assert verified["workout_time"] == "06:00", "workout_time change not persisted"
        assert verified["streak_time"] == "21:00", "streak_time change not persisted"
        print(f"✓ Verified preferences persisted in database")
        
        # Restore original preferences
        restore_response = api_client.put(f"{BASE_URL}/api/notifications/preferences", json={
            "workout_reminder": original_prefs["workout_reminder"],
            "workout_time": original_prefs["workout_time"],
            "meal_reminder": original_prefs["meal_reminder"],
            "meal_times": original_prefs["meal_times"],
            "streak_reminder": original_prefs["streak_reminder"],
            "streak_time": original_prefs["streak_time"]
        })
        assert restore_response.status_code == 200
        print(f"✓ Restored original preferences")

if __name__ == "__main__":
    pytest.main([__file__, "-v"])
