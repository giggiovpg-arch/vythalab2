/**
 * VythaLab — Readiness Score Card (dashboard widget).
 * Pro feature. Fetches /api/pro/readiness and shows a 0-100 score with
 * status color, recommendation, and component breakdown.
 * Free users see a locked teaser that opens the paywall.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Readiness {
  score: number;
  status: 'excellent' | 'good' | 'moderate' | 'low';
  recommendation: string;
  components: { recovery: number; sleep: number; rpe: number; adherence: number; activity: number };
}

const STATUS_META: Record<Readiness['status'], { color: string; label: string; emoji: string }> = {
  excellent: { color: '#22C55E', label: 'Excelente', emoji: '🔥' },
  good:      { color: '#84CC16', label: 'Bom',       emoji: '✨' },
  moderate:  { color: '#FACC15', label: 'Moderado',  emoji: '⚠️' },
  low:       { color: '#EF4444', label: 'Baixo',     emoji: '💤' },
};

export default function ReadinessScoreCard() {
  const router = useRouter();
  const [data, setData] = useState<Readiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const r = await fetch(`${BACKEND_URL}/api/pro/readiness`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.status === 403) {
          setLocked(true);
        } else if (r.ok) {
          setData(await r.json());
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <View style={[s.card, { alignItems: 'center', justifyContent: 'center', minHeight: 140 }]}>
        <ActivityIndicator color="#00F5B0" />
      </View>
    );
  }

  if (locked) {
    return (
      <TouchableOpacity
        style={[s.card, { padding: 16 }]}
        onPress={() => router.push('/paywall')}
        activeOpacity={0.85}
        testID="readiness-locked"
      >
        <LinearGradient
          colors={['rgba(0,245,176,0.12)', 'rgba(14,165,233,0.06)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={s.lockedIcon}>
            <Ionicons name="pulse" size={26} color="#00F5B0" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.lockedTitle}>Readiness Score</Text>
            <Text style={s.lockedSub}>
              Saiba o quão pronto seu corpo está hoje. Recovery + Sono + RPE + Atividade.
            </Text>
          </View>
          <View style={s.proBadge}>
            <Ionicons name="star" size={11} color="#000" />
            <Text style={s.proBadgeText}>PRO</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  }

  if (!data) return null;

  const meta = STATUS_META[data.status];

  return (
    <View style={[s.card, { padding: 16 }]} testID="readiness-card">
      <LinearGradient
        colors={[meta.color + '22', '#000']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={s.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="pulse" size={16} color={meta.color} />
          <Text style={s.title}>Readiness Score</Text>
        </View>
        <Text style={s.emoji}>{meta.emoji}</Text>
      </View>

      <View style={s.scoreRow}>
        <Text style={[s.score, { color: meta.color }]}>{data.score}</Text>
        <View style={{ flex: 1, marginLeft: 14 }}>
          <Text style={[s.status, { color: meta.color }]}>{meta.label}</Text>
          <Text style={s.rec} numberOfLines={2}>{data.recommendation}</Text>
        </View>
      </View>

      <View style={s.componentsRow}>
        <Comp label="Recovery" value={data.components.recovery} color="#00F5B0" />
        <Comp label="Sono"     value={data.components.sleep}    color="#3B82F6" />
        <Comp label="RPE"      value={data.components.rpe}      color="#FACC15" />
        <Comp label="Adesão"   value={data.components.adherence} color="#A855F7" />
        <Comp label="Atividade" value={data.components.activity} color="#EF4444" />
      </View>
    </View>
  );
}

function Comp({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={s.comp}>
      <View style={s.compBarBg}>
        <View style={[s.compBarFill, { width: `${Math.min(100, value)}%`, backgroundColor: color }]} />
      </View>
      <Text style={s.compValue}>{value}</Text>
      <Text style={s.compLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1F1F22',
    backgroundColor: '#0A0A0A',
    overflow: 'hidden',
    marginBottom: 12,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#FFF', fontSize: 14, fontWeight: '900', letterSpacing: 0.3 },
  emoji: { fontSize: 18 },

  scoreRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14 },
  score: { fontSize: 64, fontWeight: '900', letterSpacing: -3 },
  status: { fontSize: 18, fontWeight: '900' },
  rec: { color: '#A1A1AA', fontSize: 12, marginTop: 4, lineHeight: 17 },

  componentsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#1F1F22',
  },
  comp: { flex: 1, alignItems: 'center' },
  compBarBg: { width: '100%', height: 4, backgroundColor: '#1F1F22', borderRadius: 2, overflow: 'hidden' },
  compBarFill: { height: 4, borderRadius: 2 },
  compValue: { color: '#FFF', fontSize: 12, fontWeight: '900', marginTop: 4 },
  compLabel: { color: '#71717A', fontSize: 9, fontWeight: '700', marginTop: 1, letterSpacing: 0.3 },

  // Locked
  lockedIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,245,176,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(0,245,176,0.3)',
  },
  lockedTitle: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  lockedSub: { color: '#A1A1AA', fontSize: 12, marginTop: 3, lineHeight: 16 },
  proBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#00F5B0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  proBadgeText: { color: '#000', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
});
