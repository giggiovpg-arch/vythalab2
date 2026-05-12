import { View, Text, StyleSheet, TouchableOpacity, Alert, Platform } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import RunHistory from '../../components/RunHistory';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';

import * as Location from 'expo-location';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface RoutePoint {
  lat: number;
  lng: number;
}

export default function RunTrackerScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const [activeTab, setActiveTab] = useState<'start' | 'history'>('start');
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [distance, setDistance] = useState(0); // in meters
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [hasPermission, setHasPermission] = useState(false);
  const locationSub = useRef<Location.LocationSubscription | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const lastPosition = useRef<RoutePoint | null>(null);

  useEffect(() => {
    requestPermissions();
    return () => {
      stopLocationTracking();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const requestPermissions = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      setHasPermission(status === 'granted');
      if (status !== 'granted') {
        Alert.alert('Permissão Necessária', 'Precisamos de acesso à localização para rastrear sua corrida.');
      }
    } catch (e) {
      console.log('Permission error:', e);
    }
  };

  const startRun = async () => {
    if (!hasPermission) {
      await requestPermissions();
      return;
    }
    setIsRunning(true);
    setIsPaused(false);
    setElapsedSeconds(0);
    setDistance(0);
    setRoutePoints([]);
    lastPosition.current = null;

    // Start timer
    timerRef.current = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);

    // Start location tracking
    try {
      locationSub.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          distanceInterval: 5,
          timeInterval: 3000,
        },
        (location) => {
          const point: RoutePoint = { lat: location.coords.latitude, lng: location.coords.longitude };
          setRoutePoints(prev => [...prev, point]);
          if (lastPosition.current) {
            const d = calculateDistance(lastPosition.current, point);
            setDistance(prev => prev + d);
          }
          lastPosition.current = point;
        }
      );
    } catch (e) {
      console.log('Location tracking error:', e);
    }
  };

  const pauseRun = () => {
    setIsPaused(true);
    if (timerRef.current) clearInterval(timerRef.current);
    stopLocationTracking();
  };

  const resumeRun = async () => {
    setIsPaused(false);
    timerRef.current = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    try {
      locationSub.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 3000 },
        (location) => {
          const point: RoutePoint = { lat: location.coords.latitude, lng: location.coords.longitude };
          setRoutePoints(prev => [...prev, point]);
          if (lastPosition.current) {
            const d = calculateDistance(lastPosition.current, point);
            setDistance(prev => prev + d);
          }
          lastPosition.current = point;
        }
      );
    } catch (e) { console.log(e); }
  };

  const stopRun = () => {
    Alert.alert('Finalizar Corrida?', 'Deseja salvar esta corrida?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salvar', onPress: saveRun },
      { text: 'Descartar', style: 'destructive', onPress: discardRun },
    ]);
  };

  const saveRun = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    stopLocationTracking();
    setIsRunning(false);

    const distKm = distance / 1000;
    const caloriesBurned = distKm * 60; // rough estimate ~60 cal/km
    const avgPace = elapsedSeconds > 0 && distKm > 0
      ? `${Math.floor((elapsedSeconds / distKm) / 60)}:${Math.floor((elapsedSeconds / distKm) % 60).toString().padStart(2, '0')}`
      : '0:00';

    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          distance_km: parseFloat(distKm.toFixed(2)),
          duration_seconds: elapsedSeconds,
          avg_pace: avgPace,
          calories_burned: Math.round(caloriesBurned),
          route_points: routePoints.slice(0, 200),
        }),
      });
      if (res.ok) {
        Alert.alert('Corrida Salva! 🏃', `Distância: ${distKm.toFixed(2)}km\nPace: ${avgPace}/km\nCalorias: ${Math.round(caloriesBurned)}`, [
          { text: 'OK', onPress: () => router.back() }
        ]);
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha ao salvar corrida');
    }
  };

  const discardRun = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    stopLocationTracking();
    setIsRunning(false);
    setElapsedSeconds(0);
    setDistance(0);
    setRoutePoints([]);
  };

  const stopLocationTracking = () => {
    if (locationSub.current) {
      locationSub.current.remove();
      locationSub.current = null;
    }
  };

  const calculateDistance = (p1: RoutePoint, p2: RoutePoint): number => {
    const R = 6371000; // Earth's radius in meters
    const dLat = (p2.lat - p1.lat) * Math.PI / 180;
    const dLng = (p2.lng - p1.lng) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(p1.lat * Math.PI / 180) * Math.cos(p2.lat * Math.PI / 180) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const distKm = (distance / 1000).toFixed(2);
  const currentPace = elapsedSeconds > 0 && distance > 0
    ? `${Math.floor((elapsedSeconds / (distance / 1000)) / 60)}:${Math.floor((elapsedSeconds / (distance / 1000)) % 60).toString().padStart(2, '0')}`
    : '--:--';

  return (
    <SafeScreen title="Corrida">
      {/* Tab toggle */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          testID="run-tab-start"
          style={[styles.tab, activeTab === 'start' && styles.tabActive]}
          onPress={() => setActiveTab('start')}
        >
          <Text style={[styles.tabText, activeTab === 'start' && styles.tabTextActive]}>Iniciar</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="run-tab-history"
          style={[styles.tab, activeTab === 'history' && styles.tabActive]}
          onPress={() => setActiveTab('history')}
        >
          <Text style={[styles.tabText, activeTab === 'history' && styles.tabTextActive]}>Histórico</Text>
        </TouchableOpacity>
      </View>

      {/* RUNNING INTELLIGENCE — entry points moved from Perfil */}
      {!isRunning && (
        <View style={styles.toolsCard}>
          <View style={styles.toolsTitleRow}>
            <Ionicons name="sparkles" size={13} color="#00E5FF" />
            <Text style={styles.toolsTitle}>Running Intelligence</Text>
          </View>
          <View style={styles.toolsGrid}>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/running-plan')}
              testID="run-tool-plan"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(0,229,255,0.18)', borderColor: 'rgba(0,229,255,0.40)' }]}>
                <Ionicons name="trail-sign" size={16} color="#00E5FF" />
              </View>
              <Text style={styles.toolLbl}>Plano AI</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/post-run-analysis')}
              testID="run-tool-analysis"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(0,245,176,0.18)', borderColor: 'rgba(0,245,176,0.40)' }]}>
                <Ionicons name="analytics" size={16} color="#00F5B0" />
              </View>
              <Text style={styles.toolLbl}>Análise</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/coach-chat')}
              testID="run-tool-coach"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(167,139,250,0.18)', borderColor: 'rgba(167,139,250,0.40)' }]}>
                <Ionicons name="chatbubbles" size={16} color="#A78BFA" />
              </View>
              <Text style={styles.toolLbl}>Coach AI</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/records')}
              testID="run-tool-records"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(251,191,36,0.18)', borderColor: 'rgba(251,191,36,0.40)' }]}>
                <Ionicons name="trophy" size={16} color="#FBBF24" />
              </View>
              <Text style={styles.toolLbl}>PRs</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {activeTab === 'history' ? (
        <RunHistory />
      ) : (
        <>
          {/* Main Stats */}
          <View style={styles.mainStats}>
        <View style={styles.primaryStat}>
          <Text style={styles.bigValue}>{distKm}</Text>
          <Text style={styles.bigLabel}>km</Text>
        </View>
        <Text style={styles.timer}>{formatTime(elapsedSeconds)}</Text>
      </View>

      {/* Secondary Stats */}
      <View style={styles.secondaryStats}>
        <View style={styles.secStatItem}>
          <Text style={styles.secStatVal}>{currentPace}</Text>
          <Text style={styles.secStatLbl}>Pace (min/km)</Text>
        </View>
        <View style={styles.secStatItem}>
          <Text style={styles.secStatVal}>{Math.round(distance / 1000 * 60)}</Text>
          <Text style={styles.secStatLbl}>Cal queimadas</Text>
        </View>
        <View style={styles.secStatItem}>
          <Text style={styles.secStatVal}>{routePoints.length}</Text>
          <Text style={styles.secStatLbl}>Pontos GPS</Text>
        </View>
      </View>

      {/* Controls */}
      <View style={styles.controls}>
        {!isRunning ? (
          <TouchableOpacity testID="start-run-btn" style={[styles.startBtn, { backgroundColor: theme.accent }]} onPress={startRun}>
            <Ionicons name="play" size={32} color="#000000" />
            <Text style={styles.startBtnText}>Iniciar Corrida</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.runningControls}>
            {isPaused ? (
              <TouchableOpacity testID="resume-run-btn" style={[styles.resumeBtn, { backgroundColor: theme.accent }]} onPress={resumeRun}>
                <Ionicons name="play" size={28} color="#000" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity testID="pause-run-btn" style={[styles.pauseBtn, { borderColor: theme.accent }]} onPress={pauseRun}>
                <Ionicons name="pause" size={28} color={theme.accent} />
              </TouchableOpacity>
            )}
            <TouchableOpacity testID="stop-run-btn" style={styles.stopBtn} onPress={stopRun}>
              <Ionicons name="stop" size={28} color="#FFF" />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {!hasPermission && (
        <View style={styles.permissionNote}>
          <Ionicons name="location-outline" size={16} color="#71717A" />
          <Text style={styles.permissionText}>Permissão de localização necessária</Text>
        </View>
      )}
        </>
      )}
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  mainStats: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  primaryStat: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bigValue: { fontSize: 72, fontWeight: '900', color: '#FFFFFF', letterSpacing: -2 },
  bigLabel: { fontSize: 24, color: '#71717A', fontWeight: '600' },
  timer: { fontSize: 32, fontWeight: '700', color: '#A1A1AA', fontVariant: ['tabular-nums'] },
  secondaryStats: { flexDirection: 'row', paddingHorizontal: 24, gap: 12, marginBottom: 40 },
  secStatItem: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: '#27272A', alignItems: 'center' },
  secStatVal: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  secStatLbl: { fontSize: 10, color: '#71717A', marginTop: 4, textTransform: 'uppercase' },
  controls: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  startBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 50, paddingVertical: 18, paddingHorizontal: 40, width: '100%' },
  startBtnText: { fontSize: 18, fontWeight: '800', color: '#000000' },
  runningControls: { flexDirection: 'row', gap: 24 },
  pauseBtn: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  resumeBtn: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  stopBtn: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center' },
  permissionNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: 20 },
  permissionText: { fontSize: 12, color: '#71717A' },
  tabRow: { flexDirection: 'row', backgroundColor: '#0A0A0A', borderRadius: 10, padding: 4, marginHorizontal: 16, marginTop: 8, marginBottom: 8, borderWidth: 1, borderColor: '#1F1F22' },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 7 },
  tabActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#A1A1AA', fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: '#000000' },

  // TOOLS card (entry points moved from Perfil)
  toolsCard: {
    marginHorizontal: 16, marginTop: 12, padding: 14,
    backgroundColor: 'rgba(11,11,11,0.85)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.15)',
    borderRadius: 18,
  },
  toolsTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  toolsTitle: { color: '#FFF', fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  toolsGrid: { flexDirection: 'row', gap: 8 },
  toolBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  toolIcon: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, marginBottom: 6,
  },
  toolLbl: { color: '#FFF', fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },
});
