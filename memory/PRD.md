# FitPulse - Product Requirements Document

## Overview
FitPulse é um aplicativo de fitness completo com IA integrada, gamificação e rastreamento de nutrição. Design minimalista preto e branco.

## Tech Stack
- **Frontend**: React Native (Expo SDK 54) with Expo Router
- **Backend**: FastAPI (Python)
- **Database**: MongoDB (fitpulse_db)
- **AI**: OpenAI GPT-5.2 via Emergent LLM Key
- **Auth**: Google OAuth via Emergent Auth

## Implemented Features (MVP)

### Authentication
- Google OAuth login via Emergent Auth
- Session management with 7-day expiry
- Cookie + Bearer token support

### Dashboard
- Weekly workout count and volume
- Today's calorie/protein intake
- Streak counter with fire emoji
- Level system with XP progress bar
- Quick action buttons

### Workouts
- Create custom workouts with exercises (name, sets, reps, weight, rest)
- AI-powered workout generation (goal, equipment, experience level)
- Delete workouts
- List all workouts

### Nutrition
- Log meals by type (breakfast, lunch, dinner, snack)
- Track calories, protein, carbs, fat
- Daily nutrition summary with progress bars
- AI recipe generation from ingredients
- Goal tracking (daily calorie/macro targets)

### Achievements & Gamification
- 15 achievements to unlock
- Streak system (consecutive training days)
- 10 level progression system
- XP gained from workouts, meals, PRs

### Profile
- User stats overview
- Nutrition goals display
- Logout functionality

## API Endpoints
- `POST /api/auth/session` - Exchange Google OAuth session
- `GET /api/auth/me` - Get current user
- `POST /api/auth/logout` - Logout
- `GET /api/dashboard` - Dashboard stats
- `GET/POST/DELETE /api/workouts` - Workout CRUD
- `POST /api/workout-sessions` - Log completed workout
- `GET /api/workout-sessions` - Workout history
- `GET /api/personal-records` - PRs
- `POST /api/meals` - Log meal
- `GET /api/meals` - Get meals
- `GET /api/nutrition/daily` - Daily nutrition summary
- `PUT /api/nutrition/goals` - Update nutrition goals
- `GET /api/achievements` - List achievements
- `GET /api/profile` - User profile
- `POST /api/ai/generate-workout` - AI workout generation
- `POST /api/ai/generate-recipe` - AI recipe generation

## Design System
- Background: #000000 (pure black)
- Cards: #0A0A0A with #27272A border
- Text: #FFFFFF (primary), #A1A1AA (secondary), #71717A (muted)
- Accent: White buttons with black text
- Typography: System font, bold headings
- Spacing: 24px screen padding, 12px gaps
- Border radius: 12-16px cards, 50px buttons

## Future Enhancements
- Running tracker with GPS
- Body measurements tracking
- Weekly schedule planner
- Workout execution with rest timer
- Exercise history and PR detection during workout
- Caloric intake charts over time
- Push notifications/reminders
- Offline support
