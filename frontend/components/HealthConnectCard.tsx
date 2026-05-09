/**
 * Compact Wearable / Health Connect dashboard preview.
 * Shows 4 metric tiles: Passos, Calorias ativas, FC repouso, Sono.
 * Tapping any tile opens the dedicated /health screen.
 *
 * If user hasn't connected yet, renders a single "Conectar relógio" CTA.
 */
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useHealthToday } from '../hooks/useHealthToday';
import HealthSync from '../lib/healthSync';
import ProgressRing from './ProgressRing';

function fmtHM(min: number | null) {
  if (min == null || min <= 0) return '--';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h ${m.toString().padStart(2, '0')}`;
}

export default function HealthConnectCard() {
  const router = useRouter();
  const { data, syncing, supported } = useHealthToday({ autoSync: true });

  // Hide on iOS / web — premium hub is Android-first for now.
  if (!supported) return null;

  const hasAny =
    data.steps > 0 ||
    data.active_kcal > 0 ||
    data.resting_hr != null ||
    data.sleep_total_min != null ||
    data.hrv_ms != null;

  // Step progress
  const stepGoal = data.step_goal || 10000;
  const stepProg = Math.min(1, data.steps / stepGoal);

  if (!hasAny && !syncing) {
    // Not connected yet — show connect CTA
    return (
      <TouchableOpacity
        style={styles.connectCard}
        activeOpacity={0.85}
        onPress={() => router.push('/health')}
      >
        <View style={styles.connectIconWrap}>
          <Ionicons name="watch-outline" size={22} color="#000" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.connectTitle}>Conectar smartwatch</Text>
          <Text style={styles.connectSub}>
            Importe passos, sono, FC e HRV via Health Connect
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#71717A" />
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Saúde</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {syncing ? <ActivityIndicator size="small" color="#71717A" /> : null}
          <TouchableOpacity onPress={() => router.push('/health')}>
            <Text style={styles.viewAll}>Ver tudo</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.row}>
        {/* Passos with ring */}
        <TouchableOpacity
          style={styles.tileLarge}
          activeOpacity={0.85}
          onPress={() => router.push('/health')}
        >
          <ProgressRing
            size={64}
            strokeWidth={6}
            progress={stepProg}
            color={stepProg >= 1 ? '#22C55E' : '#22C7FF'}
            centerLabel={data.steps >= 1000 ? `${(data.steps / 1000).toFixed(1)}k` : String(data.steps)}
            centerSubLabel="PASSOS"
          />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.bigLabel}>Passos</Text>
            <Text style={styles.bigSub}>Meta {stepGoal.toLocaleString('pt-BR')}</Text>
            <Text style={styles.kcalLine}>
              <Ionicons name="flame" size={11} color="#FB923C" />{' '}
              <Text style={styles.kcalValue}>{Math.round(data.active_kcal)}</Text>
              <Text style={styles.kcalUnit}> kcal ativos</Text>
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Mini grid: HR / Sono / HRV */}
      <View style={styles.grid}>
        <TouchableOpacity style={styles.tile} activeOpacity={0.85} onPress={() => router.push('/health')}>
          <Ionicons name="heart" size={18} color="#EF4444" />
          <Text style={styles.tileValue}>
            {data.resting_hr != null ? data.resting_hr : '--'}
            <Text style={styles.tileUnit}> bpm</Text>
          </Text>
          <Text style={styles.tileLabel}>FC repouso</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tile} activeOpacity={0.85} onPress={() => router.push('/health')}>
          <Ionicons name="moon" size={18} color="#A78BFA" />
          <Text style={styles.tileValue}>{fmtHM(data.sleep_total_min)}</Text>
          <Text style={styles.tileLabel}>
            Sono{data.sleep_score != null ? ` · ${data.sleep_score}` : ''}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tile} activeOpacity={0.85} onPress={() => router.push('/health')}>
          <Ionicons name="pulse" size={18} color="#22C7FF" />
          <Text style={styles.tileValue}>
            {data.hrv_ms != null ? data.hrv_ms : '--'}
            <Text style={styles.tileUnit}> ms</Text>
          </Text>
          <Text style={styles.tileLabel}>HRV</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#0A0A0A',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  viewAll: { fontSize: 12, fontWeight: '700', color: '#22C7FF' },
  row: { flexDirection: 'row', marginBottom: 12 },
  tileLarge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121212',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  bigLabel: { fontSize: 14, fontWeight: '800', color: '#FFF' },
  bigSub: { fontSize: 11, color: '#71717A', marginTop: 2 },
  kcalLine: { fontSize: 11, color: '#A1A1AA', marginTop: 6 },
  kcalValue: { color: '#FB923C', fontWeight: '800' },
  kcalUnit: { color: '#71717A' },
  grid: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: '#121212',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    alignItems: 'flex-start',
    gap: 4,
  },
  tileValue: { fontSize: 16, fontWeight: '900', color: '#FFF', marginTop: 2 },
  tileUnit: { fontSize: 10, color: '#71717A', fontWeight: '600' },
  tileLabel: { fontSize: 10, color: '#71717A', textTransform: 'uppercase', letterSpacing: 0.4 },
  // Connect CTA (uninitialised)
  connectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#22C7FF',
    borderRadius: 14,
    backgroundColor: '#0F1F2C',
  },
  connectIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#22C7FF',
  },
  connectTitle: { color: '#FFF', fontSize: 14, fontWeight: '900', letterSpacing: -0.2 },
  connectSub: { color: '#A1A1AA', fontSize: 11, fontWeight: '500', marginTop: 2 },
});
