import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert, Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import * as Clipboard from 'expo-clipboard';
import SafeScreen from '../components/SafeScreen';
import { useTheme } from '../context/ThemeContext';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
  pending?: boolean;
  error?: boolean;
}

const QUICK_SUGGESTIONS = [
  '🏋️ Posso treinar hoje?',
  '🥗 Como estão meus macros?',
  '📊 Por que estou estagnado?',
  '🔥 Estou comendo o suficiente?',
  '💪 Sugira um treino agora',
];

export default function CoachChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [quota, setQuota] = useState<{ is_pro: boolean; remaining: number; limit: number } | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const fetchHistory = async () => {
    try {
      const t = await AsyncStorage.getItem('session_token');
      const [hr, qr] = await Promise.all([
        fetch(`${BACKEND_URL}/api/ai/coach/history?limit=50`, {
          headers: { Authorization: `Bearer ${t}` },
        }),
        fetch(`${BACKEND_URL}/api/ai/coach/quota`, {
          headers: { Authorization: `Bearer ${t}` },
        }),
      ]);
      if (hr.ok) {
        const j = await hr.json();
        setMessages(j.messages || []);
      }
      if (qr.ok) {
        setQuota(await qr.json());
      }
    } catch {}
    setLoadingHistory(false);
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  useEffect(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  }, [messages.length]);

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || sending) return;
    Keyboard.dismiss();
    haptic.light();
    setInput('');

    // Optimistic UI: append user msg + pending assistant placeholder
    const userMsg: Msg = { role: 'user', content: message, created_at: new Date().toISOString() };
    const pendingMsg: Msg = { role: 'assistant', content: '', pending: true };
    setMessages((prev) => [...prev, userMsg, pendingMsg]);
    setSending(true);

    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/ai/coach/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ message }),
      });

      if (r.status === 403) {
        const j = await r.json().catch(() => ({}));
        if (j.detail === 'COACH_QUOTA_EXCEEDED') {
          setMessages((prev) => prev.filter((m) => !m.pending));
          haptic.error();
          Alert.alert(
            'Limite atingido',
            'Você usou suas 3 mensagens grátis hoje. Faça upgrade para Pro e tenha o Coach AI ilimitado!',
            [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Ver Pro', onPress: () => router.push('/paywall') },
            ]
          );
          return;
        }
      }

      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.detail || 'Erro ao enviar');
      }

      const j = await r.json();
      const reply = j.reply || '';
      // Streaming-like typewriter effect
      typewriterEffect(reply);
      // Refresh quota
      try {
        const qr = await fetch(`${BACKEND_URL}/api/ai/coach/quota`, {
          headers: { Authorization: `Bearer ${t}` },
        });
        if (qr.ok) setQuota(await qr.json());
      } catch {}
      haptic.success();
    } catch (e: any) {
      // Replace pending with error message
      setMessages((prev) => {
        const copy = [...prev];
        const idx = copy.findIndex((m) => m.pending);
        if (idx >= 0) {
          copy[idx] = { role: 'assistant', content: '⚠️ Falha ao gerar resposta. Tente novamente.', error: true };
        }
        return copy;
      });
      haptic.error();
    }
    setSending(false);
  };

  const typewriterEffect = (fullText: string) => {
    // Replace pending placeholder with progressively-filled message
    let i = 0;
    const step = Math.max(1, Math.floor(fullText.length / 80));
    const tick = () => {
      i = Math.min(fullText.length, i + step);
      const partial = fullText.slice(0, i);
      setMessages((prev) => {
        const copy = [...prev];
        const idx = copy.findIndex((m) => m.pending);
        if (idx >= 0) {
          copy[idx] = { ...copy[idx], content: partial };
        }
        return copy;
      });
      if (i < fullText.length) {
        setTimeout(tick, 18);
      } else {
        setMessages((prev) => {
          const copy = [...prev];
          const idx = copy.findIndex((m) => m.pending);
          if (idx >= 0) copy[idx] = { ...copy[idx], pending: false };
          return copy;
        });
      }
    };
    tick();
  };

  const clearChat = () => {
    Alert.alert('Limpar conversa?', 'Todo o histórico será apagado.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Limpar',
        style: 'destructive',
        onPress: async () => {
          haptic.medium();
          try {
            const t = await AsyncStorage.getItem('session_token');
            await fetch(`${BACKEND_URL}/api/ai/coach/history`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${t}` },
            });
            setMessages([]);
          } catch {}
        },
      },
    ]);
  };

  const showSuggestions = !loadingHistory && messages.length === 0;

  return (
    <SafeScreen>
      <View style={[styles.header, { borderBottomColor: theme.borderColor }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <View style={[styles.aiBadge, { backgroundColor: theme.accent }]}>
              <Ionicons name="sparkles" size={12} color="#000" />
            </View>
            <Text style={styles.title}>Coach VythaLab</Text>
          </View>
          {quota && !quota.is_pro && (
            <Text style={styles.subtitle}>{quota.remaining}/{quota.limit} mensagens hoje</Text>
          )}
          {quota?.is_pro && (
            <Text style={[styles.subtitle, { color: theme.accent }]}>Pro · ilimitado</Text>
          )}
        </View>
        {messages.length > 0 && (
          <TouchableOpacity onPress={clearChat} style={styles.clearBtn} testID="clear-chat-btn">
            <Ionicons name="trash-outline" size={20} color="#71717A" />
          </TouchableOpacity>
        )}
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 12 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {loadingHistory && (
            <View style={{ padding: 30, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={theme.accent} />
            </View>
          )}

          {showSuggestions && (
            <View style={[styles.welcomeCard, { borderColor: theme.borderColor, backgroundColor: theme.bgCard }]}>
              <View style={[styles.welcomeIcon, { backgroundColor: theme.accentSoft }]}>
                <Ionicons name="sparkles" size={26} color={theme.accent} />
              </View>
              <Text style={styles.welcomeTitle}>Olá! Sou seu Coach AI</Text>
              <Text style={styles.welcomeDesc}>
                Tenho acesso aos seus treinos, nutrição e metas. Pergunte qualquer coisa sobre fitness e nutrição.
              </Text>
              <View style={styles.suggGrid}>
                {QUICK_SUGGESTIONS.map((s, i) => (
                  <TouchableOpacity
                    key={i}
                    testID={`suggestion-${i}`}
                    style={[styles.suggChip, { borderColor: theme.borderColor }]}
                    onPress={() => send(s.replace(/^[^\s]+\s/, ''))}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.suggText}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {messages.map((m, i) => (
            <MessageBubble key={i} msg={m} theme={theme} />
          ))}
        </ScrollView>

        <View style={[styles.inputBar, { borderTopColor: theme.borderColor, backgroundColor: theme.bgTint, paddingBottom: 8 + (insets.bottom || 0) }]}>
          <TextInput
            testID="chat-input"
            style={[styles.input, { borderColor: theme.borderColor, backgroundColor: theme.bgCard }]}
            placeholder="Pergunte ao seu coach..."
            placeholderTextColor="#52525B"
            value={input}
            onChangeText={setInput}
            multiline
            maxLength={1000}
            editable={!sending}
            returnKeyType="send"
            onSubmitEditing={() => send()}
            blurOnSubmit
          />
          <TouchableOpacity
            testID="send-btn"
            onPress={() => send()}
            disabled={!input.trim() || sending}
            style={[
              styles.sendBtn,
              { backgroundColor: theme.accent },
              (!input.trim() || sending) && { opacity: 0.4 },
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#000" />
            ) : (
              <Ionicons name="arrow-up" size={20} color="#000" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeScreen>
  );
}

function MessageBubble({ msg, theme }: { msg: Msg; theme: any }) {
  const isUser = msg.role === 'user';
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);

  const speak = async () => {
    haptic.light();
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    // Strip markdown for TTS
    const clean = msg.content.replace(/\*\*/g, '').replace(/[•\-]\s/g, '').replace(/[#\[\]\(\)]/g, '');
    Speech.speak(clean, {
      language: 'pt-BR',
      rate: 1.0,
      pitch: 1.0,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const copy = async () => {
    haptic.light();
    try {
      await Clipboard.setStringAsync(msg.content.replace(/\*\*/g, ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {}
  };

  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowAi]}>
      {!isUser && (
        <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
          <Ionicons name="sparkles" size={12} color="#000" />
        </View>
      )}
      <View style={{ flexShrink: 1, maxWidth: '88%' }}>
        <View
          style={[
            styles.bubble,
            isUser
              ? [styles.bubbleUser, { backgroundColor: theme.accent }]
              : [styles.bubbleAi, { backgroundColor: theme.bgCard, borderColor: theme.borderColor }],
            msg.error && { borderColor: '#EF4444', borderWidth: 1, backgroundColor: 'rgba(239,68,68,0.08)' },
          ]}
        >
          {msg.pending && !msg.content ? (
            <View style={styles.dotRow}>
              <Dot delay={0} />
              <Dot delay={150} />
              <Dot delay={300} />
            </View>
          ) : (
            <RichText
              text={msg.content + (msg.pending ? ' ▍' : '')}
              isUser={isUser}
            />
          )}
        </View>
        {!isUser && !msg.pending && msg.content && !msg.error && (
          <View style={styles.actionsRow}>
            <TouchableOpacity testID="tts-btn" onPress={speak} style={styles.actionBtn}>
              <Ionicons
                name={speaking ? 'stop-circle' : 'volume-medium-outline'}
                size={14}
                color={speaking ? theme.accent : '#71717A'}
              />
              <Text style={[styles.actionTxt, speaking && { color: theme.accent }]}>
                {speaking ? 'Parar' : 'Ouvir'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity testID="copy-btn" onPress={copy} style={styles.actionBtn}>
              <Ionicons
                name={copied ? 'checkmark' : 'copy-outline'}
                size={14}
                color={copied ? '#10B981' : '#71717A'}
              />
              <Text style={[styles.actionTxt, copied && { color: '#10B981' }]}>
                {copied ? 'Copiado' : 'Copiar'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Lightweight markdown renderer — supports **bold**, bullet lists (- / •), and line breaks.
 */
function RichText({ text, isUser }: { text: string; isUser: boolean }) {
  const baseColor = isUser ? '#000' : '#FFF';
  const lines = text.split('\n');

  const renderInline = (line: string, key: string) => {
    // Split by bold markers **
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <Text key={`${key}-${i}`} style={{ fontWeight: '900', color: baseColor }}>
            {part.slice(2, -2)}
          </Text>
        );
      }
      return (
        <Text key={`${key}-${i}`} style={{ color: baseColor }}>
          {part}
        </Text>
      );
    });
  };

  return (
    <View>
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        const isBullet = /^[\-•]\s/.test(trimmed);
        if (isBullet) {
          const content = trimmed.replace(/^[\-•]\s/, '');
          return (
            <View key={idx} style={styles.bulletRow}>
              <Text style={[styles.bullet, { color: baseColor }]}>•</Text>
              <Text style={[styles.bubbleText, { color: baseColor, flex: 1 }]}>
                {renderInline(content, `b${idx}`)}
              </Text>
            </View>
          );
        }
        if (!trimmed) {
          return <View key={idx} style={{ height: 6 }} />;
        }
        return (
          <Text key={idx} style={[styles.bubbleText, { color: baseColor }]}>
            {renderInline(line, `l${idx}`)}
          </Text>
        );
      })}
    </View>
  );
}

function Dot({ delay }: { delay: number }) {
  const [opacity, setOpacity] = useState(0.3);
  useEffect(() => {
    let alive = true;
    const animate = () => {
      setTimeout(() => {
        if (!alive) return;
        setOpacity((o) => (o > 0.5 ? 0.3 : 1));
        animate();
      }, 400);
    };
    setTimeout(animate, delay);
    return () => { alive = false; };
  }, [delay]);
  return <View style={[styles.dot, { opacity }]} />;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  aiBadge: {
    width: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
  },
  title: { color: '#FFF', fontSize: 16, fontWeight: '900', letterSpacing: -0.3 },
  subtitle: { color: '#71717A', fontSize: 11, fontWeight: '600', marginTop: 2 },
  clearBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },

  welcomeCard: {
    borderWidth: 1, borderRadius: 18, padding: 18, alignItems: 'center', marginVertical: 12,
  },
  welcomeIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  welcomeTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', marginBottom: 6 },
  welcomeDesc: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 16 },
  suggGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  suggChip: {
    borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8,
  },
  suggText: { color: '#FFF', fontSize: 12, fontWeight: '700' },

  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
  rowUser: { justifyContent: 'flex-end', paddingLeft: 40 },
  rowAi: { justifyContent: 'flex-start', paddingRight: 40 },
  avatar: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, maxWidth: '100%' },
  bubbleUser: { borderBottomRightRadius: 4 },
  bubbleAi: { borderWidth: 1, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginVertical: 1 },
  bullet: { fontSize: 14, lineHeight: 20, fontWeight: '900', width: 8 },
  actionsRow: { flexDirection: 'row', gap: 16, paddingHorizontal: 4, paddingVertical: 6, paddingTop: 4 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionTxt: { color: '#71717A', fontSize: 11, fontWeight: '700' },
  dotRow: { flexDirection: 'row', gap: 4, paddingVertical: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#A1A1AA' },

  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1,
  },
  input: {
    flex: 1, color: '#FFF', fontSize: 15, fontWeight: '500',
    borderWidth: 1, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10,
    maxHeight: 120, minHeight: 44,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
  },
});
