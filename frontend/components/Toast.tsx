import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  duration: number;
  action?: { label: string; onPress: () => void };
}

interface ToastCtx {
  show: (message: string, opts?: { variant?: ToastVariant; duration?: number; action?: ToastItem['action'] }) => void;
  success: (m: string, opts?: any) => void;
  error: (m: string, opts?: any) => void;
  info: (m: string, opts?: any) => void;
  warning: (m: string, opts?: any) => void;
}

const Ctx = createContext<ToastCtx | null>(null);

let idCounter = 0;

const META: Record<ToastVariant, { icon: any; color: string; bg: string; border: string }> = {
  success: { icon: 'checkmark-circle', color: '#22C55E', bg: '#0B2014', border: '#22C55E60' },
  error: { icon: 'close-circle', color: '#EF4444', bg: '#1F0A0A', border: '#EF444460' },
  info: { icon: 'information-circle', color: '#60A5FA', bg: '#0E1B33', border: '#60A5FA60' },
  warning: { icon: 'warning', color: '#FACC15', bg: '#33270A', border: '#FACC1560' },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const insets = useSafeAreaInsets();

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback<ToastCtx['show']>((message, opts) => {
    const id = ++idCounter;
    const item: ToastItem = {
      id,
      message,
      variant: opts?.variant || 'info',
      duration: opts?.duration ?? 3500,
      action: opts?.action,
    };
    setToasts((prev) => [...prev, item]);
    setTimeout(() => dismiss(id), item.duration);
  }, [dismiss]);

  const value: ToastCtx = {
    show,
    success: (m, opts) => show(m, { ...(opts || {}), variant: 'success' }),
    error: (m, opts) => show(m, { ...(opts || {}), variant: 'error' }),
    info: (m, opts) => show(m, { ...(opts || {}), variant: 'info' }),
    warning: (m, opts) => show(m, { ...(opts || {}), variant: 'warning' }),
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <View pointerEvents="box-none" style={[styles.container, { top: insets.top + 8 }]}>
        {toasts.map((t) => (
          <ToastView key={t.id} item={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </View>
    </Ctx.Provider>
  );
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const meta = META[item.variant];
  const translateY = useRef(new Animated.Value(-50)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateY, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [translateY, opacity]);

  return (
    <Animated.View
      style={[
        styles.toast,
        { backgroundColor: meta.bg, borderColor: meta.border, transform: [{ translateY }], opacity },
      ]}
    >
      <Ionicons name={meta.icon} size={18} color={meta.color} />
      <Text style={styles.message} numberOfLines={3}>{item.message}</Text>
      {item.action && (
        <Pressable
          onPress={() => {
            item.action!.onPress();
            onDismiss();
          }}
          style={styles.actionBtn}
        >
          <Text style={[styles.actionText, { color: meta.color }]}>{item.action.label}</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

export function useToast(): ToastCtx {
  const ctx = useContext(Ctx);
  if (!ctx) {
    // Safe no-op fallback so components don't crash if provider not mounted
    return {
      show: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
      warning: () => {},
    };
  }
  return ctx;
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 12,
    right: 12,
    gap: 8,
    zIndex: 9999,
    elevation: 9999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 6,
  },
  message: { color: '#FFF', fontSize: 13, fontWeight: '700', flex: 1 },
  actionBtn: { paddingHorizontal: 10, paddingVertical: 4 },
  actionText: { fontSize: 12, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
});
