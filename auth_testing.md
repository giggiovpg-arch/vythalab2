# Auth Testing Playbook for FitPulse

## Step 1: Create Test User & Session
```bash
mongosh --eval "
use('fitpulse_db');
var userId = 'test-user-' + Date.now();
var sessionToken = 'test_session_' + Date.now();
db.users.insertOne({
  user_id: userId,
  email: 'test.user.' + Date.now() + '@example.com',
  name: 'Test User',
  picture: 'https://via.placeholder.com/150',
  created_at: new Date().toISOString(),
  nutrition_goals: {calories: 2000, protein: 150, carbs: 250, fat: 70},
  streak: 5,
  level: 2,
  xp: 750,
  achievements: ['first_workout', 'streak_3'],
  last_activity_date: new Date().toISOString().split('T')[0]
});
db.user_sessions.insertOne({
  user_id: userId,
  session_token: sessionToken,
  expires_at: new Date(Date.now() + 7*24*60*60*1000),
  created_at: new Date()
});
print('Session token: ' + sessionToken);
print('User ID: ' + userId);
"
```

## Step 2: Test Backend APIs
```bash
# Test auth endpoint
curl -X GET "https://fitness-tracker-dev-5.preview.emergentagent.com/api/auth/me" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN"

# Test dashboard
curl -X GET "https://fitness-tracker-dev-5.preview.emergentagent.com/api/dashboard" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN"

# Test workouts
curl -X POST "https://fitness-tracker-dev-5.preview.emergentagent.com/api/workouts" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN" \
  -d '{"name": "Test Workout", "exercises": [{"name": "Bench Press", "sets": 3, "reps": 10, "weight": 60, "rest_seconds": 90}]}'
```

## Step 3: Browser Testing
```javascript
await page.context.add_cookies([{
    "name": "session_token",
    "value": "YOUR_SESSION_TOKEN",
    "domain": "fitness-dashboard-78.preview.emergentagent.com",
    "path": "/",
    "httpOnly": true,
    "secure": true,
    "sameSite": "None"
}]);
await page.goto("https://fitness-tracker-dev-5.preview.emergentagent.com");
```
