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

### Monetization (Freemium + Google Play Billing)
- **Free tier limits**: 3 AI generations/day, 3 saved workouts, 7-day charts, basic body measurements (peso/gordura/massa magra), 10 conquistas
- **Pro tier (R$ 9,90/mês ou R$ 99,90/ano - 2 meses grátis)**: tudo ilimitado + medidas detalhadas + gráficos 30/90/365 dias
- Paywall full-screen com plano selecionável e botão de restaurar
- Banner de upgrade no dashboard após 3 dias de uso (dispensável)
- Validação IAP com placeholder Product IDs `fitpulse_pro_monthly` e `fitpulse_pro_yearly` (substituir após criação no Google Play Console)
- Endpoints: `/api/subscription/plans`, `/api/subscription/status`, `/api/subscription/validate`, `/api/subscription/restore`, `/api/subscription/cancel` (dev), `/api/ai/usage`
- ⚠️ MOCKED: validação server-side da Google Play Developer API (androidpublisher) ainda pendente para produção

### Authentication
- Google OAuth login via Emergent Auth
- Session management with 7-day expiry
- Cookie + Bearer token support

### Dashboard
- Weekly workout count and volume
- Today's calorie/protein intake
- Streak counter with fire emoji
- Level system with XP progress bar
- Quick action buttons (Running GPS, Progress, Notifications)

### Workouts
- Create custom workouts with exercises (name, sets, reps, weight, rest)
- AI-powered workout generation (goal, equipment, experience level)
- Delete workouts
- **Workout Execution with Rest Timer**
  - Start any workout
  - Mark sets as completed with tap
  - Automatic rest timer between sets (with skip option)
  - Real-time volume tracking (kg)
  - Duration tracking
  - PR detection on save

### Nutrition
- Log meals by type (breakfast, lunch, dinner, snack)
- Track calories, protein, carbs, fat
- Daily nutrition summary with progress bars
- AI recipe generation from ingredients
- Goal tracking (daily calorie/macro targets)

### Progress Charts
- Calorie intake over time (7/14/30 days)
- Protein intake over time
- Training volume (kg) over time
- Running distance over time
- SVG-based charts with react-native-svg

### Running Tracker (GPS)
- Start/Pause/Resume/Stop controls
- Real-time GPS tracking with expo-location
- Distance, pace, and calorie tracking
- Route points storage
- Haversine distance calculation
- Run history saved to backend

### Push Notifications & Reminders
- Workout reminder (configurable time)
- Meal logging reminder (3 configurable times)
- Streak reminder (configurable time)
- Toggle each reminder on/off
- Uses expo-notifications for local scheduling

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
- Body measurements tracking
- Weekly schedule planner
- Exercise-specific progress charts
- Social features (share workouts)
- Export data to CSV
- Apple Health / Google Fit integration
