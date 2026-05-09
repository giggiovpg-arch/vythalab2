/**
 * Health Connect / wearable sync wrapper.
 *
 * Reads daily metrics (steps, active calories, distance, heart rate, HRV,
 * sleep with stages, SpO2) from Android Health Connect (or no-op on iOS/web)
 * and pushes the daily aggregates to our backend so they show on Dashboard
 * and Saúde screen.
 *
 * Lib: react-native-health-connect (matinzd) – v3.5+
 *
 * Usage:
 *   await HealthSync.ensurePermissions();
 *   const summary = await HealthSync.readToday();
 *   await HealthSync.pushToServer(token, summary);
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// All permissions we ask for (Premium hub: steps, distance, calories, HR, HRV, sleep, SpO2)
const PERMISSIONS = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'Distance' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'TotalCaloriesBurned' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'read', recordType: 'RestingHeartRate' },
  { accessType: 'read', recordType: 'HeartRateVariabilityRmssd' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'OxygenSaturation' },
] as const;

export type HealthSummary = {
  date: string;            // YYYY-MM-DD (local)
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
  source: string | null;
};

const STORAGE_KEY = 'hc_state_v1';

type HCState = {
  available: boolean;
  initialized: boolean;
  permissionsGranted: boolean;
  lastSyncedISO?: string;
  lastSummary?: HealthSummary;
};

let cache: HCState = {
  available: false,
  initialized: false,
  permissionsGranted: false,
};

async function hydrate() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) cache = { ...cache, ...JSON.parse(raw) };
  } catch {}
}
async function persist() {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {}
}

/** Lazy-load the native module so iOS/web bundles don't crash. */
function loadHC(): any | null {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-health-connect');
  } catch {
    return null;
  }
}

function todayBounds(): { start: string; end: string } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start: start.toISOString(), end: end.toISOString() };
}

function isoLocalDate(d: Date = new Date()): string {
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

export const HealthSync = {
  isSupported(): boolean {
    return Platform.OS === 'android';
  },

  async getState(): Promise<HCState> {
    if (!cache.lastSyncedISO) await hydrate();
    return { ...cache };
  },

  /**
   * Returns:
   *   "ok"          -> permissions ready
   *   "no_install"  -> Health Connect not on the device
   *   "denied"      -> user did not grant permissions
   *   "unsupported" -> iOS / web
   */
  async ensurePermissions(): Promise<'ok' | 'no_install' | 'denied' | 'unsupported'> {
    const HC = loadHC();
    if (!HC) return 'unsupported';
    try {
      const status = await HC.getSdkStatus?.();
      // 1 = available, 2 = provider update required, 3 = unavailable
      if (status === 3 || status === 'SDK_UNAVAILABLE') return 'no_install';
      if (status === 2 || status === 'SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED') return 'no_install';

      const initialized = await HC.initialize();
      if (!initialized) return 'no_install';
      cache.initialized = true;

      const granted = await HC.getGrantedPermissions();
      const grantedTypes = new Set((granted || []).map((p: any) => p.recordType));
      const missing = PERMISSIONS.filter(p => !grantedTypes.has(p.recordType));
      if (missing.length > 0) {
        const result = await HC.requestPermission(missing as any);
        const ok = (result || []).length >= 1;
        cache.permissionsGranted = ok;
        cache.available = true;
        await persist();
        return ok ? 'ok' : 'denied';
      }
      cache.permissionsGranted = true;
      cache.available = true;
      await persist();
      return 'ok';
    } catch (e) {
      console.warn('[HealthSync] ensurePermissions error:', e);
      return 'no_install';
    }
  },

  /** Open Health Connect settings or Play Store install page. */
  async openInstaller(): Promise<void> {
    const HC = loadHC();
    if (!HC) return;
    try {
      if (HC.openHealthConnectSettings) {
        await HC.openHealthConnectSettings();
      } else if (HC.openHealthConnectDataManagement) {
        await HC.openHealthConnectDataManagement();
      }
    } catch (e) {
      console.warn('[HealthSync] openInstaller error:', e);
    }
  },

  /** Aggregate today's metrics from Health Connect. */
  async readToday(): Promise<HealthSummary | null> {
    const HC = loadHC();
    if (!HC) return null;
    if (!cache.permissionsGranted) {
      const res = await this.ensurePermissions();
      if (res !== 'ok') return null;
    }
    const { start, end } = todayBounds();
    const tr = { operator: 'between', startTime: start, endTime: end };

    const summary: HealthSummary = {
      date: isoLocalDate(),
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
      source: null,
    };

    const safeRead = async (recordType: string) => {
      try {
        const r = await HC.readRecords(recordType, { timeRangeFilter: tr });
        return Array.isArray(r) ? r : (r?.records || []);
      } catch {
        return [];
      }
    };

    // Steps: sum of count
    const steps = await safeRead('Steps');
    summary.steps = steps.reduce((s: number, r: any) => s + (r.count || 0), 0);

    // Distance (meters): sum
    const dist = await safeRead('Distance');
    summary.distance_m = dist.reduce(
      (s: number, r: any) => s + (r.distance?.inMeters || r.distance?.inKilometers * 1000 || 0),
      0
    );

    // Active calories (kcal): sum of energy.inKilocalories
    const ack = await safeRead('ActiveCaloriesBurned');
    summary.active_kcal = ack.reduce(
      (s: number, r: any) => s + (r.energy?.inKilocalories || 0),
      0
    );

    // Total calories
    const tck = await safeRead('TotalCaloriesBurned');
    summary.total_kcal = tck.reduce(
      (s: number, r: any) => s + (r.energy?.inKilocalories || 0),
      0
    );

    // Resting HR: latest of the day (lowest if multiple)
    const rhr = await safeRead('RestingHeartRate');
    if (rhr.length > 0) {
      const vals = rhr.map((r: any) => r.beatsPerMinute).filter((n: any) => typeof n === 'number');
      if (vals.length > 0) summary.resting_hr = Math.round(Math.min(...vals));
    }

    // Avg HR across the day from HeartRate samples
    const hr = await safeRead('HeartRate');
    const allBpm: number[] = [];
    hr.forEach((rec: any) => {
      (rec.samples || []).forEach((s: any) => {
        if (typeof s.beatsPerMinute === 'number') allBpm.push(s.beatsPerMinute);
      });
    });
    if (allBpm.length > 0) {
      summary.avg_hr = Math.round(allBpm.reduce((a, b) => a + b, 0) / allBpm.length);
    }

    // HRV: average RMSSD of the day
    const hrv = await safeRead('HeartRateVariabilityRmssd');
    if (hrv.length > 0) {
      const vals = hrv
        .map((r: any) => r.heartRateVariabilityMillis)
        .filter((n: any) => typeof n === 'number');
      if (vals.length > 0) summary.hrv_ms = Math.round((vals.reduce((a: number, b: number) => a + b, 0) / vals.length) * 10) / 10;
    }

    // SpO2 latest of day
    const sp = await safeRead('OxygenSaturation');
    if (sp.length > 0) {
      const last = sp[sp.length - 1];
      const v = last.percentage?.value ?? last.percentage;
      if (typeof v === 'number') summary.spo2 = Math.round(v * 10) / 10;
    }

    // Sleep last night: sessions ending today
    const sleep = await safeRead('SleepSession');
    if (sleep.length > 0) {
      const stages: Record<string, number> = { light: 0, deep: 0, rem: 0, awake: 0 };
      let total = 0;
      let lastSource: string | null = null;
      for (const sess of sleep) {
        const startMs = new Date(sess.startTime).getTime();
        const endMs = new Date(sess.endTime).getTime();
        total += Math.max(0, endMs - startMs);
        lastSource = sess?.metadata?.dataOrigin || lastSource;
        for (const st of sess.stages || []) {
          const dur = (new Date(st.endTime).getTime() - new Date(st.startTime).getTime()) / 60000;
          // stage values from Android Health Connect API:
          // 1=AWAKE, 2=SLEEPING, 3=OUT_OF_BED, 4=LIGHT, 5=DEEP, 6=REM, 7=AWAKE_IN_BED
          const t = String(st.stage);
          if (t === '4' || /light/i.test(t)) stages.light += dur;
          else if (t === '5' || /deep/i.test(t)) stages.deep += dur;
          else if (t === '6' || /rem/i.test(t)) stages.rem += dur;
          else if (t === '1' || t === '7' || /awake/i.test(t)) stages.awake += dur;
          else stages.light += dur; // fallback bucket
        }
      }
      summary.sleep_total_min = Math.round(total / 60000);
      summary.sleep_light_min = Math.round(stages.light);
      summary.sleep_deep_min = Math.round(stages.deep);
      summary.sleep_rem_min = Math.round(stages.rem);
      summary.sleep_awake_min = Math.round(stages.awake);
      if (lastSource) summary.source = lastSource;
    }

    cache.lastSummary = summary;
    cache.lastSyncedISO = new Date().toISOString();
    await persist();
    return summary;
  },

  /** POST today's summary to backend (idempotent: upserts by date). */
  async pushToServer(token: string, summary: HealthSummary): Promise<boolean> {
    if (!token || !summary) return false;
    try {
      const res = await fetch(`${BACKEND_URL}/api/health/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ metrics: [summary] }),
      });
      return res.ok;
    } catch (e) {
      console.warn('[HealthSync] pushToServer error:', e);
      return false;
    }
  },

  /** Convenience: read + push in one call. */
  async syncOnce(token: string): Promise<HealthSummary | null> {
    const ok = await this.ensurePermissions();
    if (ok !== 'ok') return null;
    const sum = await this.readToday();
    if (sum) await this.pushToServer(token, sum);
    return sum;
  },
};

export default HealthSync;
