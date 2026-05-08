"""FitKeep Achievements Catalog — 110+ achievements organized by category.

Each achievement has a unique id, label, description, icon, category, trigger_type, threshold, and free/pro flag.

Trigger types map to backend metric calculators:
- workouts_total: total completed workouts
- workouts_strength: total strength workouts (type=strength)
- workouts_pre_planned: workouts that were pre-planned
- streak_days: current streak in days
- streak_max: max streak ever
- runs_total: total runs completed
- runs_total_km: cumulative km run
- runs_max_distance_km: longest single run distance
- runs_pace_under: runs with pace under X min/km
- meals_total: total meals logged
- meals_with_macros: meals with all macros set
- water_total_ml: cumulative water logged (ml)
- water_perfect_days: days reaching daily water goal
- recipes_saved: number of saved recipes in user_recipes
- recipes_logged: count of meal logs sourced from recipes
- ai_workouts_used: count of AI-generated workouts
- ai_recipes_used: count of AI-generated recipes
- ai_calc_used: count of AI macro calc usages
- planner_slots_filled: number of slots filled in meal planner (across all days)
- planner_meals_logged: meals logged via planner checkbox
- weekly_goals_completed: total weekly goals checked
- supplements_logged: total supplement entries
- profile_completed: 1 if profile (name, age, weight, height, goal) all set, 0 otherwise
- weight_logs: number of weight measurements
- perfect_week: number of weeks where the user worked out 5+ times
- coach_messages: count of messages sent to AI coach
- account_age_days: days since user signup
"""

ACHIEVEMENTS = [
    # ==================== TREINO (30) ====================
    {"id":"w_first","name":"Primeiro Treino","desc":"Complete seu primeiro treino","icon":"barbell","category":"treino","trigger":"workouts_total","threshold":1,"pro_only":False},
    {"id":"w_5","name":"Aquecendo","desc":"Complete 5 treinos","icon":"barbell","category":"treino","trigger":"workouts_total","threshold":5,"pro_only":False},
    {"id":"w_10","name":"Constância 10","desc":"Complete 10 treinos","icon":"barbell","category":"treino","trigger":"workouts_total","threshold":10,"pro_only":False},
    {"id":"w_25","name":"25 Treinos","desc":"Complete 25 treinos","icon":"barbell","category":"treino","trigger":"workouts_total","threshold":25,"pro_only":False},
    {"id":"w_50","name":"Meio Centenário","desc":"Complete 50 treinos","icon":"flame","category":"treino","trigger":"workouts_total","threshold":50,"pro_only":True},
    {"id":"w_75","name":"75 Conquistados","desc":"Complete 75 treinos","icon":"flame","category":"treino","trigger":"workouts_total","threshold":75,"pro_only":True},
    {"id":"w_100","name":"Centurião","desc":"Complete 100 treinos","icon":"trophy","category":"treino","trigger":"workouts_total","threshold":100,"pro_only":True},
    {"id":"w_150","name":"150 Treinos","desc":"Complete 150 treinos","icon":"trophy","category":"treino","trigger":"workouts_total","threshold":150,"pro_only":True},
    {"id":"w_200","name":"Aço Forjado","desc":"Complete 200 treinos","icon":"medal","category":"treino","trigger":"workouts_total","threshold":200,"pro_only":True},
    {"id":"w_300","name":"Lendário","desc":"Complete 300 treinos","icon":"ribbon","category":"treino","trigger":"workouts_total","threshold":300,"pro_only":True},
    {"id":"w_500","name":"Imortal do Ferro","desc":"Complete 500 treinos","icon":"ribbon","category":"treino","trigger":"workouts_total","threshold":500,"pro_only":True},
    {"id":"w_str_10","name":"Força Bruta","desc":"Faça 10 treinos de força","icon":"barbell","category":"treino","trigger":"workouts_strength","threshold":10,"pro_only":False},
    {"id":"w_str_25","name":"Hipertrofia 25","desc":"Faça 25 treinos de força","icon":"barbell","category":"treino","trigger":"workouts_strength","threshold":25,"pro_only":False},
    {"id":"w_str_50","name":"Coluna de Aço","desc":"Faça 50 treinos de força","icon":"barbell","category":"treino","trigger":"workouts_strength","threshold":50,"pro_only":True},
    {"id":"w_str_100","name":"Levantador Hardcore","desc":"Faça 100 treinos de força","icon":"trophy","category":"treino","trigger":"workouts_strength","threshold":100,"pro_only":True},
    {"id":"w_planned_5","name":"Planejador","desc":"Pré-planeje e complete 5 treinos","icon":"calendar","category":"treino","trigger":"workouts_pre_planned","threshold":5,"pro_only":False},
    {"id":"w_planned_25","name":"Planejador Pro","desc":"Pré-planeje e complete 25 treinos","icon":"calendar","category":"treino","trigger":"workouts_pre_planned","threshold":25,"pro_only":True},
    {"id":"w_perfect_week_1","name":"Semana Perfeita","desc":"Faça 5+ treinos em 1 semana","icon":"star","category":"treino","trigger":"perfect_week","threshold":1,"pro_only":False},
    {"id":"w_perfect_week_4","name":"Mês Perfeito","desc":"Tenha 4 semanas perfeitas","icon":"star","category":"treino","trigger":"perfect_week","threshold":4,"pro_only":True},
    {"id":"w_perfect_week_12","name":"Trimestre Perfeito","desc":"Tenha 12 semanas perfeitas","icon":"star","category":"treino","trigger":"perfect_week","threshold":12,"pro_only":True},
    {"id":"w_perfect_week_24","name":"Semestre Perfeito","desc":"Tenha 24 semanas perfeitas","icon":"star","category":"treino","trigger":"perfect_week","threshold":24,"pro_only":True},
    {"id":"w_perfect_week_52","name":"Ano Perfeito","desc":"Tenha 52 semanas perfeitas","icon":"trophy","category":"treino","trigger":"perfect_week","threshold":52,"pro_only":True},
    {"id":"w_ai_3","name":"Treino IA","desc":"Use IA para gerar 3 treinos","icon":"sparkles","category":"treino","trigger":"ai_workouts_used","threshold":3,"pro_only":False},
    {"id":"w_ai_10","name":"Personal IA","desc":"Use IA para gerar 10 treinos","icon":"sparkles","category":"treino","trigger":"ai_workouts_used","threshold":10,"pro_only":True},
    {"id":"w_ai_50","name":"IA na Veia","desc":"Use IA para gerar 50 treinos","icon":"sparkles","category":"treino","trigger":"ai_workouts_used","threshold":50,"pro_only":True},
    {"id":"w_diversidade","name":"Versátil","desc":"Faça 5 tipos diferentes de treino","icon":"shapes","category":"treino","trigger":"workout_variety","threshold":5,"pro_only":True},
    {"id":"w_morning_5","name":"Madrugador","desc":"Faça 5 treinos antes das 8h","icon":"sunny","category":"treino","trigger":"workouts_morning","threshold":5,"pro_only":True},
    {"id":"w_morning_25","name":"Sol Nascente","desc":"Faça 25 treinos antes das 8h","icon":"sunny","category":"treino","trigger":"workouts_morning","threshold":25,"pro_only":True},
    {"id":"w_evening_25","name":"Coruja","desc":"Faça 25 treinos depois das 20h","icon":"moon","category":"treino","trigger":"workouts_evening","threshold":25,"pro_only":True},
    {"id":"w_back_to_back","name":"Sem Folga","desc":"Treine 7 dias seguidos","icon":"flash","category":"treino","trigger":"streak_days","threshold":7,"pro_only":True},

    # ==================== NUTRIÇÃO (25) ====================
    {"id":"n_first","name":"Primeira Refeição","desc":"Registre sua primeira refeição","icon":"restaurant","category":"nutricao","trigger":"meals_total","threshold":1,"pro_only":False},
    {"id":"n_25","name":"Tracking 25","desc":"Registre 25 refeições","icon":"restaurant","category":"nutricao","trigger":"meals_total","threshold":25,"pro_only":False},
    {"id":"n_100","name":"Foodie","desc":"Registre 100 refeições","icon":"restaurant","category":"nutricao","trigger":"meals_total","threshold":100,"pro_only":False},
    {"id":"n_250","name":"Tracking Pro","desc":"Registre 250 refeições","icon":"restaurant","category":"nutricao","trigger":"meals_total","threshold":250,"pro_only":True},
    {"id":"n_500","name":"Nutricionista","desc":"Registre 500 refeições","icon":"medal","category":"nutricao","trigger":"meals_total","threshold":500,"pro_only":True},
    {"id":"n_1000","name":"Mestre da Cozinha","desc":"Registre 1000 refeições","icon":"trophy","category":"nutricao","trigger":"meals_total","threshold":1000,"pro_only":True},
    {"id":"n_macros_10","name":"Macros Detalhados","desc":"Logue 10 refeições com todos os macros","icon":"analytics","category":"nutricao","trigger":"meals_with_macros","threshold":10,"pro_only":False},
    {"id":"n_macros_50","name":"Mestre dos Macros","desc":"Logue 50 refeições completas","icon":"analytics","category":"nutricao","trigger":"meals_with_macros","threshold":50,"pro_only":True},
    {"id":"n_water_first","name":"Hidratado","desc":"Registre seu primeiro copo d'água","icon":"water","category":"nutricao","trigger":"water_total_ml","threshold":250,"pro_only":False},
    {"id":"n_water_5l","name":"5 Litros","desc":"Acumule 5L de água","icon":"water","category":"nutricao","trigger":"water_total_ml","threshold":5000,"pro_only":False},
    {"id":"n_water_50l","name":"50 Litros","desc":"Acumule 50L de água","icon":"water","category":"nutricao","trigger":"water_total_ml","threshold":50000,"pro_only":False},
    {"id":"n_water_500l","name":"Mestre das Águas","desc":"Acumule 500L de água","icon":"water","category":"nutricao","trigger":"water_total_ml","threshold":500000,"pro_only":True},
    {"id":"n_water_perfect_7","name":"Hidratação 7 dias","desc":"7 dias atingindo a meta de água","icon":"water","category":"nutricao","trigger":"water_perfect_days","threshold":7,"pro_only":False},
    {"id":"n_water_perfect_30","name":"Hidratação 30 dias","desc":"30 dias atingindo a meta de água","icon":"water","category":"nutricao","trigger":"water_perfect_days","threshold":30,"pro_only":True},
    {"id":"n_water_perfect_100","name":"Hidratação Mestre","desc":"100 dias atingindo a meta de água","icon":"water","category":"nutricao","trigger":"water_perfect_days","threshold":100,"pro_only":True},
    {"id":"n_recipes_1","name":"Primeira Receita","desc":"Salve sua primeira receita","icon":"book","category":"nutricao","trigger":"recipes_saved","threshold":1,"pro_only":False},
    {"id":"n_recipes_10","name":"Coleção 10","desc":"Salve 10 receitas","icon":"book","category":"nutricao","trigger":"recipes_saved","threshold":10,"pro_only":False},
    {"id":"n_recipes_25","name":"Coleção 25","desc":"Salve 25 receitas","icon":"book","category":"nutricao","trigger":"recipes_saved","threshold":25,"pro_only":True},
    {"id":"n_recipes_50","name":"Chef Master","desc":"Salve 50 receitas","icon":"book","category":"nutricao","trigger":"recipes_saved","threshold":50,"pro_only":True},
    {"id":"n_recipes_100","name":"Receitário Lendário","desc":"Salve 100 receitas","icon":"trophy","category":"nutricao","trigger":"recipes_saved","threshold":100,"pro_only":True},
    {"id":"n_planner_filled","name":"Planejador Nutri","desc":"Preencha 10 slots no Meal Planner","icon":"calendar","category":"nutricao","trigger":"planner_slots_filled","threshold":10,"pro_only":False},
    {"id":"n_planner_full","name":"Plano Semanal","desc":"Preencha 30 slots no Meal Planner","icon":"calendar","category":"nutricao","trigger":"planner_slots_filled","threshold":30,"pro_only":True},
    {"id":"n_planner_logged_25","name":"Disciplina Nutri","desc":"Marque 25 refeições do planner","icon":"checkbox","category":"nutricao","trigger":"planner_meals_logged","threshold":25,"pro_only":True},
    {"id":"n_supp_first","name":"Suplemento 1","desc":"Registre seu primeiro suplemento","icon":"medical","category":"nutricao","trigger":"supplements_logged","threshold":1,"pro_only":False},
    {"id":"n_supp_50","name":"Suplemento Pro","desc":"Registre 50 suplementos","icon":"medical","category":"nutricao","trigger":"supplements_logged","threshold":50,"pro_only":True},

    # ==================== CORRIDA (15) ====================
    {"id":"r_first","name":"Primeira Corrida","desc":"Complete sua primeira corrida","icon":"walk","category":"corrida","trigger":"runs_total","threshold":1,"pro_only":False},
    {"id":"r_5","name":"5 Corridas","desc":"Complete 5 corridas","icon":"walk","category":"corrida","trigger":"runs_total","threshold":5,"pro_only":False},
    {"id":"r_25","name":"25 Corridas","desc":"Complete 25 corridas","icon":"walk","category":"corrida","trigger":"runs_total","threshold":25,"pro_only":True},
    {"id":"r_100","name":"Centurião da Corrida","desc":"Complete 100 corridas","icon":"trophy","category":"corrida","trigger":"runs_total","threshold":100,"pro_only":True},
    {"id":"r_5km","name":"5K Total","desc":"Acumule 5km corridos","icon":"walk","category":"corrida","trigger":"runs_total_km","threshold":5,"pro_only":False},
    {"id":"r_50km","name":"50K Total","desc":"Acumule 50km corridos","icon":"walk","category":"corrida","trigger":"runs_total_km","threshold":50,"pro_only":False},
    {"id":"r_100km","name":"100K Total","desc":"Acumule 100km corridos","icon":"walk","category":"corrida","trigger":"runs_total_km","threshold":100,"pro_only":True},
    {"id":"r_500km","name":"500K Total","desc":"Acumule 500km corridos","icon":"trophy","category":"corrida","trigger":"runs_total_km","threshold":500,"pro_only":True},
    {"id":"r_1000km","name":"Maratonista","desc":"Acumule 1000km corridos","icon":"trophy","category":"corrida","trigger":"runs_total_km","threshold":1000,"pro_only":True},
    {"id":"r_5k_single","name":"5K Solo","desc":"Corra 5km em uma única corrida","icon":"flag","category":"corrida","trigger":"runs_max_distance_km","threshold":5,"pro_only":False},
    {"id":"r_10k_single","name":"10K Solo","desc":"Corra 10km em uma única corrida","icon":"flag","category":"corrida","trigger":"runs_max_distance_km","threshold":10,"pro_only":True},
    {"id":"r_21k_single","name":"Meia Maratona","desc":"Corra 21km em uma única corrida","icon":"medal","category":"corrida","trigger":"runs_max_distance_km","threshold":21,"pro_only":True},
    {"id":"r_42k_single","name":"Maratona Completa","desc":"Corra 42km em uma única corrida","icon":"trophy","category":"corrida","trigger":"runs_max_distance_km","threshold":42,"pro_only":True},
    {"id":"r_pace_5","name":"Pace 5min","desc":"Corra com pace abaixo de 5:00/km","icon":"speedometer","category":"corrida","trigger":"runs_pace_under_5","threshold":1,"pro_only":True},
    {"id":"r_pace_4","name":"Pace 4min Elite","desc":"Corra com pace abaixo de 4:00/km","icon":"speedometer","category":"corrida","trigger":"runs_pace_under_4","threshold":1,"pro_only":True},

    # ==================== CONSISTÊNCIA (25) ====================
    {"id":"c_streak_3","name":"3 Dias Seguidos","desc":"Mantenha streak de 3 dias","icon":"flame","category":"consistencia","trigger":"streak_max","threshold":3,"pro_only":False},
    {"id":"c_streak_7","name":"Semana Inteira","desc":"Mantenha streak de 7 dias","icon":"flame","category":"consistencia","trigger":"streak_max","threshold":7,"pro_only":False},
    {"id":"c_streak_14","name":"Quinzena","desc":"Mantenha streak de 14 dias","icon":"flame","category":"consistencia","trigger":"streak_max","threshold":14,"pro_only":False},
    {"id":"c_streak_30","name":"Mês Inteiro","desc":"Mantenha streak de 30 dias","icon":"flame","category":"consistencia","trigger":"streak_max","threshold":30,"pro_only":True},
    {"id":"c_streak_60","name":"Bimestre","desc":"Mantenha streak de 60 dias","icon":"flame","category":"consistencia","trigger":"streak_max","threshold":60,"pro_only":True},
    {"id":"c_streak_100","name":"100 Dias","desc":"Mantenha streak de 100 dias","icon":"trophy","category":"consistencia","trigger":"streak_max","threshold":100,"pro_only":True},
    {"id":"c_streak_180","name":"Semestre","desc":"Mantenha streak de 180 dias","icon":"trophy","category":"consistencia","trigger":"streak_max","threshold":180,"pro_only":True},
    {"id":"c_streak_365","name":"Ano Completo","desc":"Mantenha streak de 365 dias","icon":"ribbon","category":"consistencia","trigger":"streak_max","threshold":365,"pro_only":True},
    {"id":"c_streak_500","name":"500 Dias","desc":"Mantenha streak de 500 dias","icon":"ribbon","category":"consistencia","trigger":"streak_max","threshold":500,"pro_only":True},
    {"id":"c_streak_1000","name":"Mil Dias","desc":"Mantenha streak de 1000 dias","icon":"ribbon","category":"consistencia","trigger":"streak_max","threshold":1000,"pro_only":True},
    {"id":"c_age_7","name":"Primeira Semana","desc":"Use o app por 7 dias","icon":"calendar","category":"consistencia","trigger":"account_age_days","threshold":7,"pro_only":False},
    {"id":"c_age_30","name":"Mês 1","desc":"Use o app por 30 dias","icon":"calendar","category":"consistencia","trigger":"account_age_days","threshold":30,"pro_only":False},
    {"id":"c_age_90","name":"Trimestre","desc":"Use o app por 90 dias","icon":"calendar","category":"consistencia","trigger":"account_age_days","threshold":90,"pro_only":True},
    {"id":"c_age_180","name":"Semestre Ativo","desc":"Use o app por 180 dias","icon":"calendar","category":"consistencia","trigger":"account_age_days","threshold":180,"pro_only":True},
    {"id":"c_age_365","name":"Aniversário App","desc":"Complete 1 ano no app","icon":"trophy","category":"consistencia","trigger":"account_age_days","threshold":365,"pro_only":True},
    {"id":"c_goals_5","name":"Metas Iniciais","desc":"Complete 5 metas semanais","icon":"checkmark-circle","category":"consistencia","trigger":"weekly_goals_completed","threshold":5,"pro_only":False},
    {"id":"c_goals_25","name":"Metas em Série","desc":"Complete 25 metas semanais","icon":"checkmark-circle","category":"consistencia","trigger":"weekly_goals_completed","threshold":25,"pro_only":False},
    {"id":"c_goals_50","name":"50 Metas","desc":"Complete 50 metas semanais","icon":"checkmark-circle","category":"consistencia","trigger":"weekly_goals_completed","threshold":50,"pro_only":True},
    {"id":"c_goals_100","name":"100 Metas","desc":"Complete 100 metas semanais","icon":"trophy","category":"consistencia","trigger":"weekly_goals_completed","threshold":100,"pro_only":True},
    {"id":"c_weight_5","name":"Pesar Sempre","desc":"Registre 5 medidas de peso","icon":"scale","category":"consistencia","trigger":"weight_logs","threshold":5,"pro_only":False},
    {"id":"c_weight_25","name":"Tracking de Peso","desc":"Registre 25 medidas de peso","icon":"scale","category":"consistencia","trigger":"weight_logs","threshold":25,"pro_only":True},
    {"id":"c_weight_100","name":"Mestre da Balança","desc":"Registre 100 medidas de peso","icon":"trophy","category":"consistencia","trigger":"weight_logs","threshold":100,"pro_only":True},
    {"id":"c_planner_logged_50","name":"Planner Pro","desc":"Marque 50 refeições do planner","icon":"checkbox","category":"consistencia","trigger":"planner_meals_logged","threshold":50,"pro_only":True},
    {"id":"c_planner_logged_100","name":"Planner Mestre","desc":"Marque 100 refeições do planner","icon":"trophy","category":"consistencia","trigger":"planner_meals_logged","threshold":100,"pro_only":True},
    {"id":"c_full_week_app","name":"App Diário","desc":"Acesse o app 7 dias seguidos","icon":"phone-portrait","category":"consistencia","trigger":"streak_days","threshold":7,"pro_only":False},

    # ==================== ESPECÍFICAS (15) ====================
    {"id":"s_profile","name":"Perfil Completo","desc":"Complete seu perfil","icon":"person","category":"especiais","trigger":"profile_completed","threshold":1,"pro_only":False},
    {"id":"s_first_recipe","name":"Receita Salva","desc":"Salve sua primeira receita","icon":"bookmark","category":"especiais","trigger":"recipes_saved","threshold":1,"pro_only":False},
    {"id":"s_ai_calc_1","name":"IA Macros 1","desc":"Use a calculadora IA de macros","icon":"sparkles","category":"especiais","trigger":"ai_calc_used","threshold":1,"pro_only":False},
    {"id":"s_ai_calc_10","name":"IA Macros Pro","desc":"Use a calculadora IA 10 vezes","icon":"sparkles","category":"especiais","trigger":"ai_calc_used","threshold":10,"pro_only":True},
    {"id":"s_ai_recipe_1","name":"Chef IA","desc":"Gere receita com IA","icon":"sparkles","category":"especiais","trigger":"ai_recipes_used","threshold":1,"pro_only":False},
    {"id":"s_ai_recipe_5","name":"Chef IA Pro","desc":"Gere 5 receitas com IA","icon":"sparkles","category":"especiais","trigger":"ai_recipes_used","threshold":5,"pro_only":True},
    {"id":"s_coach_1","name":"Olá, Coach","desc":"Converse com o Coach IA","icon":"chatbubbles","category":"especiais","trigger":"coach_messages","threshold":1,"pro_only":False},
    {"id":"s_coach_10","name":"Aluno do Coach","desc":"Envie 10 mensagens ao Coach","icon":"chatbubbles","category":"especiais","trigger":"coach_messages","threshold":10,"pro_only":False},
    {"id":"s_coach_50","name":"Discípulo","desc":"Envie 50 mensagens ao Coach","icon":"chatbubbles","category":"especiais","trigger":"coach_messages","threshold":50,"pro_only":True},
    {"id":"s_coach_200","name":"Conexão Mestre","desc":"Envie 200 mensagens ao Coach","icon":"trophy","category":"especiais","trigger":"coach_messages","threshold":200,"pro_only":True},
    {"id":"s_recipes_logged_10","name":"Receita Logada","desc":"Logue 10 refeições do seu receituário","icon":"book","category":"especiais","trigger":"recipes_logged","threshold":10,"pro_only":False},
    {"id":"s_recipes_logged_50","name":"Receita Diária","desc":"Logue 50 refeições do seu receituário","icon":"book","category":"especiais","trigger":"recipes_logged","threshold":50,"pro_only":True},
    {"id":"s_pro_member","name":"Membro Pro","desc":"Torne-se Pro do FitKeep","icon":"diamond","category":"especiais","trigger":"is_pro","threshold":1,"pro_only":False},
    {"id":"s_first_workout_ai","name":"Treino IA Primeiro","desc":"Complete um treino gerado por IA","icon":"sparkles","category":"especiais","trigger":"ai_workouts_used","threshold":1,"pro_only":False},
    {"id":"s_jornada_completa","name":"Jornada Completa","desc":"Treino + Refeição + Água + Suplemento em um dia","icon":"trophy","category":"especiais","trigger":"jornada_completa","threshold":1,"pro_only":True},
]

assert len(ACHIEVEMENTS) >= 110, f"Need at least 110 achievements, got {len(ACHIEVEMENTS)}"

CATEGORIES = [
    {"id": "treino", "label": "Treino", "icon": "barbell"},
    {"id": "nutricao", "label": "Nutrição", "icon": "restaurant"},
    {"id": "corrida", "label": "Corrida", "icon": "walk"},
    {"id": "consistencia", "label": "Consistência", "icon": "flame"},
    {"id": "especiais", "label": "Especiais", "icon": "sparkles"},
]
