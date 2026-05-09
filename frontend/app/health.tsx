/**
 * Saúde — dedicated wearable / Health Connect screen.
 * Shows full set of metrics and 7-day trend graphs:
 *   - Passos com meta editável
 *   - Calorias ativas e distância
 *   - FC repouso (mini line chart)
 *   - HRV (mini line chart)
 *   - Sono última noite com estágios + score
 *   - Sono dos últimos 7 dias (barras)
 *   - SpO2 (se disponível)
 *
 * Connects to Android Health Connect via lib/healthSync.ts.
 * On iOS / web: shows informational empty state.
 */
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  Modal,
  TextInput,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path, Line, Circle, Rect, G } from 'react-native-svg';
import SafeScreen from '../components/SafeScreen';
import ProgressRing from '../components/ProgressRing';
import HealthSync from '../lib/healthSync';
import { useHealthToday } from '../hooks/useHealthToday';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type HistoryRow = {
  date: string;
  steps: number;
  active_kcal: number;
  distance_m: number;
  resting_hr: number | null;
  hrv_ms: number | null;
  sleep_total_min: number | null;
  sleep_deep_min: number | null;
  sleep_rem_min: number | null;
  sleep_score: number | null;
};

function fmtHM(min: number | null) {
  if (min == null || min <= 0) return '--';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h ${m.toString().padStart(2, '0')}`;
}

// Tiny SVG line chart helper — values can have nulls (drawn as gaps).
function MiniLine({
  values,
  width,
  height,
  color,
  fill,
  showDots = true,
}: {
  values: (number | null)[];
  width: number;
  height: number;
  color: string;
  fill?: string;
  showDots?: boolean;
}) {
  const pad = 6;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (nums.length === 0) return <View style={{ width, height }} />;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const range = max - min || 1;
  const stepX = values.length > 1 ? w / (values.length - 1) : 0;
  const yFor = (v: number) => pad + h - ((v - min) / range) * h;
  const xFor = (i: number) => pad + i * stepX;

  let path = '';
  let started = false;
  values.forEach((v, i) => {
    if (typeof v !== 'number') {
      started = false;
      return;
    }
    const cmd = !started ? 'M' : 'L';
    path += `${cmd}${xFor(i)} ${yFor(v)} `;
    started = true;
  });

  return (
    <Svg width={width} height={height}>
      {/* baseline */}
      <Line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="#27272A" strokeWidth={1} />
      {fill && (
        <Path
          d={`${path} L${xFor(values.length - 1)} ${height - pad} L${pad} ${height - pad} Z`}
          fill={fill}
          opacity={0.18}
        />
      )}
      <Path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {showDots &&
        values.map((v, i) =>
          typeof v === 'number' ? (
            <Circle key={i} cx={xFor(i)} cy={yFor(v)} r={2.5} fill={color} />
          ) : null
        )}
    </Svg>
  );
}

// Bar chart for sleep history
function SleepBars({
  data,
  width,
  height,
}: {
  data: { total: number | null; deep: number | null; rem: number | null }[];
  width: number;
  height: number;
}) {
  const pad = 6;
  const barGap = 4;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const n = data.length;
  const barW = (w - (n - 1) * barGap) / n;
  const allTotals = data.map(d => d.total || 0);
  const max = Math.max(8 * 60, ...allTotals); // at least 8h for nice scale
  const yFor = (m: number) => pad + h - (m / max) * h;
  return (
    <Svg width={width} height={height}>
      {/* 8h reference */}
      <Line x1={pad} y1={yFor(8 * 60)} x2={width - pad} y2={yFor(8 * 60)} stroke="#27272A" strokeDasharray="3,3" />
      {data.map((d, i) => {
        const x = pad + i * (barW + barGap);
        const total = d.total || 0;
        if (total <= 0) return null;
        const yTotal = yFor(total);
        const lightH = h - (yTotal - pad);
        const deepH = (d.deep || 0) / max * h;
        const remH = (d.rem || 0) / max * h;
        return (
          <G key={i}>
            <Rect x={x} y={yTotal} width={barW} height={lightH} fill="#A78BFA" rx={2} opacity={0.4} />
            <Rect x={x} y={yFor(8 * 60)} width={barW} height={Math.min(lightH, deepH)} fill="#7C3AED" rx={2} opacity={0} />
            <Rect x={x} y={yTotal} width={barW} height={deepH} fill="#7C3AED" rx={2} />
            <Rect x={x} y={yTotal + deepH} width={barW} height={remH} fill="#22C7FF" rx={2} />
          </G>
        );
      })}
    </Svg>
  );
}

export default function HealthScreen() {
  const router = useRouter();
  const { data, syncing, supported, sync, refresh } = useHealthToday({ autoSync: true });
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [permissionState, setPermissionState] =
    useState<'idle' | 'ok' | 'no_install' | 'denied' | 'unsupported'>('idle');
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [goalInput, setGoalInput] = useState('');

  const loadHistory = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) return;
      const res = await fetch(`${BACKEND_URL}/api/health/history?days=7`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const j = await res.json();
        setHistory(j.series || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const onConnect = async () => {
    const r = await HealthSync.ensurePermissions();
    setPermissionState(r);
    if (r === 'ok') {
      await sync();
      await loadHistory();
    } else if (r === 'no_install') {
      Alert.alert(
        'Health Connect não disponível',
        'Health Connect é nativo no Android 14+. Em versões anteriores precisa ser instalado da Play Store. Deseja abrir a Play Store?',
        [
          { text: 'Cancelar' },
          {
            text: 'Abrir',
            onPress: async () => {
              try {
                await HealthSync.openInstaller();
              } catch {}
            },
          },
        ]
      );
    } else if (r === 'denied') {
      Alert.alert('Permissões negadas', 'Sem permissões não conseguimos importar seus dados de saúde.');
    } else if (r === 'unsupported') {
      Alert.alert('Plataforma não suportada', 'Health Connect só está disponível no Android.');
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await sync();
    await refresh();
    await loadHistory();
    setRefreshing(false);
  };

  const saveGoal = async () => {
    const v = parseInt(goalInput, 10);
    if (!isNaN(v) && v >= 1000 && v <= 50000) {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/health/step-goal`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ step_goal: v }),
      });
      setShowGoalModal(false);
      await refresh();
    } else {
      Alert.alert('Valor inválido', 'Use um valor entre 1.000 e 50.000');
    }
  };

  // Build history series
  const stepSeries = useMemo(() => history.map(r => r.steps), [history]);
  const hrSeries = useMemo(() => history.map(r => r.resting_hr), [history]);
  const hrvSeries = useMemo(() => history.map(r => r.hrv_ms), [history]);
  const sleepSeries = useMemo(
    () => history.map(r => ({ total: r.sleep_total_min, deep: r.sleep_deep_min, rem: r.sleep_rem_min })),
    [history]
  );

  const stepGoal = data.step_goal || 10000;
  const stepProg = Math.min(1, data.steps / stepGoal);

  // Sleep stage percentages for the bar
  const sleepBarSegs = useMemo(() => {
    const total = data.sleep_total_min || 0;
    if (total <= 0) return null;
    const light = data.sleep_light_min || 0;
    const deep = data.sleep_deep_min || 0;
    const rem = data.sleep_rem_min || 0;
    const awake = data.sleep_awake_min || 0;
    return {
      light: light / total,
      deep: deep / total,
      rem: rem / total,
      awake: awake / total,
    };
  }, [data]);

  const isConnected =
    data.steps > 0 || data.resting_hr != null || data.sleep_total_min != null || data.hrv_ms != null;

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Saúde</Text>
        <TouchableOpacity onPress={onConnect} disabled={syncing}>
          {syncing ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <Ionicons name="sync" size={22} color="#22C7FF" />
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        {!supported && (
          <View style={styles.iosBanner}>
            <Ionicons name="information-circle" size={18} color="#22C7FF" />
            <Text style={styles.iosBannerText}>
              {Platform.OS === 'ios'
                ? 'No iOS o suporte usa Apple Health (em breve). Por enquanto a sincronização só está disponível no Android.'
                : 'Esta tela mostra dados sincronizados do Android Health Connect.'}
            </Text>
          </View>
        )}

        {supported && !isConnected && (
          <TouchableOpacity style={styles.connectBig} onPress={onConnect} activeOpacity={0.85}>
            <Ionicons name="watch" size={28} color="#000" />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={styles.connectBigTitle}>Conectar smartwatch</Text>
              <Text style={styles.connectBigSub}>
                VythaLab lê seus dados do Android Health Connect — funciona com Mi Fitness, Samsung Health, Fitbit, Garmin, Polar, Huawei Health e mais.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#000" />
          </TouchableOpacity>
        )}

        {/* Steps + active calories */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Passos hoje</Text>
            <TouchableOpacity onPress={() => { setGoalInput(String(stepGoal)); setShowGoalModal(true); }}>
              <Text style={styles.miniLink}>Editar meta</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.row}>
            <ProgressRing
              size={104}
              strokeWidth={9}
              progress={stepProg}
              color={stepProg >= 1 ? '#22C55E' : '#22C7FF'}
              centerLabel={data.steps.toLocaleString('pt-BR')}
              centerSubLabel="PASSOS"
            />
            <View style={{ flex: 1, marginLeft: 16, gap: 10 }}>
              <View>
                <Text style={styles.statLabel}>META</Text>
                <Text style={styles.statValue}>{stepGoal.toLocaleString('pt-BR')}</Text>
              </View>
              <View>
                <Text style={styles.statLabel}>CAL. ATIVAS</Text>
                <Text style={[styles.statValue, { color: '#FB923C' }]}>
                  {Math.round(data.active_kcal)} kcal
                </Text>
              </View>
              <View>
                <Text style={styles.statLabel}>DISTÂNCIA</Text>
                <Text style={styles.statValue}>{(data.distance_m / 1000).toFixed(2)} km</Text>
              </View>
            </View>
          </View>

          {history.length > 0 && (
            <View style={{ marginTop: 16 }}>
              <Text style={styles.miniHeader}>Últimos 7 dias</Text>
              <MiniLine
                values={stepSeries}
                width={300}
                height={70}
                color="#22C7FF"
                fill="#22C7FF"
              />
            </View>
          )}
        </View>

        {/* Heart rate */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="heart" size={18} color="#EF4444" />
              <Text style={styles.cardTitle}>Frequência cardíaca</Text>
            </View>
          </View>
          <View style={styles.hrRow}>
            <View style={styles.hrTile}>
              <Text style={styles.hrValue}>
                {data.resting_hr ?? '--'}
                <Text style={styles.hrUnit}> bpm</Text>
              </Text>
              <Text style={styles.hrLabel}>Repouso</Text>
            </View>
            <View style={styles.hrTile}>
              <Text style={styles.hrValue}>
                {data.avg_hr ?? '--'}
                <Text style={styles.hrUnit}> bpm</Text>
              </Text>
              <Text style={styles.hrLabel}>Média do dia</Text>
            </View>
            <View style={styles.hrTile}>
              <Text style={styles.hrValue}>
                {data.spo2 ?? '--'}
                <Text style={styles.hrUnit}> %</Text>
              </Text>
              <Text style={styles.hrLabel}>SpO₂</Text>
            </View>
          </View>
          {history.length > 0 && (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.miniHeader}>FC em repouso · 7 dias</Text>
              <MiniLine values={hrSeries} width={300} height={70} color="#EF4444" fill="#EF4444" />
            </View>
          )}
        </View>

        {/* HRV */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="pulse" size={18} color="#22C7FF" />
              <Text style={styles.cardTitle}>HRV (RMSSD)</Text>
            </View>
            <Text style={styles.hrvBadge}>Recuperação</Text>
          </View>
          <Text style={[styles.hrValue, { fontSize: 28 }]}>
            {data.hrv_ms ?? '--'}
            <Text style={styles.hrUnit}> ms</Text>
          </Text>
          <Text style={styles.hrLabel}>
            Maior HRV geralmente indica melhor recuperação e menor stress.
          </Text>
          {history.length > 0 && (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.miniHeader}>HRV · 7 dias</Text>
              <MiniLine values={hrvSeries} width={300} height={70} color="#22C7FF" fill="#22C7FF" />
            </View>
          )}
        </View>

        {/* Sleep */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="moon" size={18} color="#A78BFA" />
              <Text style={styles.cardTitle}>Sono</Text>
            </View>
            {data.sleep_score != null && (
              <View style={styles.scorePill}>
                <Text style={styles.scoreText}>{data.sleep_score}</Text>
              </View>
            )}
          </View>
          <Text style={[styles.hrValue, { fontSize: 28 }]}>{fmtHM(data.sleep_total_min)}</Text>
          {sleepBarSegs && (
            <View style={styles.sleepBar}>
              <View style={[styles.sleepSeg, { flex: sleepBarSegs.deep, backgroundColor: '#7C3AED' }]} />
              <View style={[styles.sleepSeg, { flex: sleepBarSegs.rem, backgroundColor: '#22C7FF' }]} />
              <View style={[styles.sleepSeg, { flex: sleepBarSegs.light, backgroundColor: '#A78BFA' }]} />
              <View style={[styles.sleepSeg, { flex: sleepBarSegs.awake, backgroundColor: '#52525B' }]} />
            </View>
          )}
          <View style={styles.sleepLegend}>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#7C3AED' }]} />
              <Text style={styles.legendText}>Profundo {fmtHM(data.sleep_deep_min)}</Text>
            </View>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#22C7FF' }]} />
              <Text style={styles.legendText}>REM {fmtHM(data.sleep_rem_min)}</Text>
            </View>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#A78BFA' }]} />
              <Text style={styles.legendText}>Leve {fmtHM(data.sleep_light_min)}</Text>
            </View>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#52525B' }]} />
              <Text style={styles.legendText}>Acordado {fmtHM(data.sleep_awake_min)}</Text>
            </View>
          </View>
          {history.length > 0 && (
            <View style={{ marginTop: 14 }}>
              <Text style={styles.miniHeader}>Sono · últimos 7 dias</Text>
              <SleepBars data={sleepSeries} width={300} height={90} />
            </View>
          )}
        </View>

        {data.source && (
          <View style={styles.sourceRow}>
            <Ionicons name="cloud-done-outline" size={14} color="#71717A" />
            <Text style={styles.sourceText}>Fonte: {data.source}</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.privacyBtn}
          onPress={() =>
            Alert.alert(
              'Apagar dados sincronizados?',
              'Isso remove todo o histórico de Saúde do VythaLab. Os dados originais no Health Connect permanecem.',
              [
                { text: 'Cancelar', style: 'cancel' },
                {
                  text: 'Apagar',
                  style: 'destructive',
                  onPress: async () => {
                    const token = await AsyncStorage.getItem('session_token');
                    await fetch(`${BACKEND_URL}/api/health/clear`, {
                      method: 'DELETE',
                      headers: { Authorization: `Bearer ${token}` },
                    });
                    setHistory([]);
                    refresh();
                  },
                },
              ]
            )
          }
        >
          <Ionicons name="trash-outline" size={14} color="#A1A1AA" />
          <Text style={styles.privacyText}>Apagar dados de saúde sincronizados</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={showGoalModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Meta de passos</Text>
            <TextInput
              style={styles.modalInput}
              keyboardType="number-pad"
              placeholder="10000"
              placeholderTextColor="#71717A"
              value={goalInput}
              onChangeText={setGoalInput}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setShowGoalModal(false)}>
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirm} onPress={saveGoal}>
                <Text style={styles.modalConfirmText}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '900', color: '#FFF' },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 80 },
  iosBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#0F1F2C',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#22C7FF',
    marginBottom: 12,
  },
  iosBannerText: { flex: 1, color: '#A1A1AA', fontSize: 12, lineHeight: 17 },
  connectBig: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#22C7FF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  connectBigTitle: { color: '#000', fontSize: 16, fontWeight: '900' },
  connectBigSub: { color: '#0F1F2C', fontSize: 11, fontWeight: '500', marginTop: 4, lineHeight: 15 },
  card: {
    backgroundColor: '#0A0A0A',
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  cardTitle: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  miniLink: { color: '#22C7FF', fontSize: 12, fontWeight: '700' },
  miniHeader: { color: '#71717A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center' },
  statLabel: { color: '#71717A', fontSize: 9, fontWeight: '900', letterSpacing: 0.5, textTransform: 'uppercase' },
  statValue: { color: '#FFF', fontSize: 16, fontWeight: '900', marginTop: 2 },
  hrRow: { flexDirection: 'row', gap: 8 },
  hrTile: { flex: 1, backgroundColor: '#121212', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#27272A' },
  hrValue: { color: '#FFF', fontSize: 22, fontWeight: '900' },
  hrUnit: { color: '#71717A', fontSize: 12, fontWeight: '600' },
  hrLabel: { color: '#A1A1AA', fontSize: 10, fontWeight: '600', marginTop: 4, lineHeight: 14 },
  hrvBadge: {
    color: '#22C7FF',
    fontSize: 10,
    fontWeight: '900',
    backgroundColor: '#0F2C36',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  scorePill: {
    backgroundColor: '#A78BFA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  scoreText: { color: '#000', fontSize: 13, fontWeight: '900' },
  sleepBar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', marginTop: 12, backgroundColor: '#27272A' },
  sleepSeg: { height: '100%' },
  sleepLegend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 12,
    rowGap: 6,
    columnGap: 14,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: '#A1A1AA', fontSize: 11, fontWeight: '600' },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', marginTop: 4, marginBottom: 14 },
  sourceText: { color: '#71717A', fontSize: 11 },
  privacyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  privacyText: { color: '#A1A1AA', fontSize: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 24, borderWidth: 1, borderColor: '#27272A' },
  modalTitle: { color: '#FFF', fontSize: 16, fontWeight: '800', marginBottom: 12 },
  modalInput: { backgroundColor: '#121212', borderRadius: 10, padding: 12, fontSize: 16, color: '#FFF', borderWidth: 1, borderColor: '#27272A' },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  modalCancel: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#27272A' },
  modalCancelText: { color: '#FFF', fontWeight: '700' },
  modalConfirm: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#22C7FF' },
  modalConfirmText: { color: '#000', fontWeight: '900' },
});
