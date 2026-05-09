/**
 * Hook to read /api/health/today + sync from Health Connect on focus.
 * Used by both the Dashboard preview cards and the Saúde screen.
 */
import { useEffect, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import HealthSync, { HealthSummary } from '../lib/healthSync';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export type HealthToday = {
  date: string;
  steps: number;
  active_kcal: number;
  total_kcal: number;
  distance_m: number;
  resting_hr: number | null;
  avg_hr: number | null;
  hrv_ms: number | null;
  spo2: number | null;
  sleep_total_min: number | null;
  sleep_light_min: number | null;
  sleep_deep_min: number | null;
  sleep_rem_min: number | null;
  sleep_awake_min: number | null;
  sleep_score: number | null;
  source: string | null;
  step_goal: number;
  last_synced: string | null;
};

const EMPTY: HealthToday = {
  date: new Date().toISOString().slice(0, 10),
  steps: 0,
  active_kcal: 0,
  total_kcal: 0,
  distance_m: 0,
  resting_hr: null,
  avg_hr: null,
  hrv_ms: null,
  spo2: null,
  sleep_total_min: null,
  sleep_light_min: null,
  sleep_deep_min: null,
  sleep_rem_min: null,
  sleep_awake_min: null,
  sleep_score: null,
  source: null,
  step_goal: 10000,
  last_synced: null,
};

export function useHealthToday(opts: { autoSync?: boolean } = {}) {
  const { autoSync = true } = opts;
  const [data, setData] = useState<HealthToday>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [supported] = useState<boolean>(HealthSync.isSupported());

  const fetchFromServer = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) return;
      const res = await fetch(`${BACKEND_URL}/api/health/today`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const j = await res.json();
        setData((prev) => ({ ...prev, ...j }));
      }
    } catch (e) {
      console.warn('useHealthToday fetch error', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const sync = useCallback(async () => {
    if (!supported) return;
    setSyncing(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) return;
      const summary: HealthSummary | null = await HealthSync.syncOnce(token);
      if (summary) await fetchFromServer();
    } finally {
      setSyncing(false);
    }
  }, [supported, fetchFromServer]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        await fetchFromServer();
        if (autoSync && alive) await sync();
      })();
      return () => {
        alive = false;
      };
    }, [autoSync, fetchFromServer, sync])
  );

  return { data, loading, syncing, supported, sync, refresh: fetchFromServer };
}
