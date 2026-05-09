import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

export default function AccountDeletionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleEmail = () => {
    Linking.openURL('mailto:contato@fitkeep.com.br?subject=Solicita%C3%A7%C3%A3o%20de%20Exclus%C3%A3o%20de%20Conta%20-%20VythaLab&body=Ol%C3%A1%2C%0A%0AGostaria%20de%20solicitar%20a%20exclus%C3%A3o%20da%20minha%20conta%20no%20VythaLab.%0A%0AE-mail%20cadastrado%3A%20%5Bseu%20e-mail%20Google%5D%0A%0AObrigado%2C').catch(() => {});
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Exclusão de Conta</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* App identification banner */}
        <View style={styles.banner}>
          <View style={styles.bannerIcon}>
            <Ionicons name="trash-bin" size={28} color="#FFFFFF" />
          </View>
          <Text style={styles.appName}>VythaLab</Text>
          <Text style={styles.devName}>por Giovanni Greco</Text>
          <Text style={styles.bannerSubtitle}>
            Esta página descreve como solicitar a exclusão da sua conta e dos seus dados pessoais no aplicativo VythaLab.
          </Text>
        </View>

        {/* Method 1 — In-App */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Método 1 — Pelo App (recomendado)</Text>
          <Text style={styles.sectionDescription}>
            A forma mais rápida e segura. A exclusão é processada imediatamente.
          </Text>

          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>1</Text></View>
            <Text style={styles.stepText}>Abra o aplicativo VythaLab e faça login com sua conta Google.</Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>2</Text></View>
            <Text style={styles.stepText}>Toque na sua foto de perfil no canto superior direito do Dashboard.</Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>3</Text></View>
            <Text style={styles.stepText}>Toque em <Text style={styles.bold}>"Configurações"</Text> (ícone de engrenagem).</Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>4</Text></View>
            <Text style={styles.stepText}>Role até o final da tela e toque em <Text style={styles.bold}>"Excluir Conta"</Text> (botão vermelho).</Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>5</Text></View>
            <Text style={styles.stepText}>
              Na janela de confirmação, digite a palavra <Text style={styles.bold}>"EXCLUIR"</Text> exatamente como mostrado e toque em "Excluir".
            </Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>6</Text></View>
            <Text style={styles.stepText}>
              Pronto! Sua conta e todos os seus dados serão removidos imediatamente.
            </Text>
          </View>
        </View>

        {/* Method 2 — Email */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Método 2 — Por E-mail</Text>
          <Text style={styles.sectionDescription}>
            Caso você não consiga acessar o app, envie um e-mail solicitando a exclusão.
          </Text>

          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>1</Text></View>
            <Text style={styles.stepText}>
              Envie um e-mail para <Text style={styles.bold}>contato@fitkeep.com.br</Text> a partir do mesmo endereço do seu Login com Google.
            </Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>2</Text></View>
            <Text style={styles.stepText}>
              Use o assunto: <Text style={styles.bold}>"Solicitação de Exclusão de Conta - VythaLab"</Text>.
            </Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>3</Text></View>
            <Text style={styles.stepText}>
              Inclua no corpo do e-mail o endereço de e-mail cadastrado e confirme a solicitação.
            </Text>
          </View>
          <View style={styles.stepBox}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>4</Text></View>
            <Text style={styles.stepText}>
              Responderemos em até <Text style={styles.bold}>15 dias</Text> com a confirmação da exclusão.
            </Text>
          </View>

          <TouchableOpacity style={styles.emailBtn} onPress={handleEmail}>
            <Ionicons name="mail" size={18} color="#000000" />
            <Text style={styles.emailBtnText}>Enviar E-mail Agora</Text>
          </TouchableOpacity>
        </View>

        {/* What gets deleted */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>O Que É Excluído</Text>
          <Text style={styles.sectionDescription}>
            Ao excluir sua conta, removemos <Text style={styles.bold}>imediatamente e de forma irreversível</Text> os seguintes dados pessoais:
          </Text>

          {[
            { icon: 'person', text: 'Dados de identificação: nome, e-mail, foto de perfil, ID Google' },
            { icon: 'body', text: 'Perfil físico: idade, sexo, altura, peso, percentual de gordura' },
            { icon: 'barbell', text: 'Treinos personalizados, exercícios, séries, repetições e cargas' },
            { icon: 'fitness', text: 'Histórico de sessões de treino e volumes' },
            { icon: 'trophy', text: 'Recordes pessoais (PRs), e1RM e progressões' },
            { icon: 'restaurant', text: 'Refeições registradas, calorias e macronutrientes' },
            { icon: 'water', text: 'Registro de ingestão de água e suplementos' },
            { icon: 'analytics', text: 'Medidas corporais e fotos de progresso' },
            { icon: 'notifications', text: 'Lembretes configurados e tokens de notificação push' },
            { icon: 'card', text: 'Status de assinatura VythaLab Pro e ID de transações' },
            { icon: 'sparkles', text: 'Histórico de uso da Inteligência Artificial' },
          ].map((item, i) => (
            <View key={i} style={styles.dataItem}>
              <Ionicons name={item.icon as any} size={16} color="#10B981" />
              <Text style={styles.dataItemText}>{item.text}</Text>
            </View>
          ))}
        </View>

        {/* What is retained */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>O Que Pode Ser Retido</Text>
          <Text style={styles.sectionDescription}>
            Por obrigação legal, alguns dados são retidos por períodos específicos após a exclusão:
          </Text>

          <View style={styles.retentionItem}>
            <View style={styles.retentionRow}>
              <Ionicons name="receipt" size={16} color="#F59E0B" />
              <Text style={styles.retentionLabel}>Registros fiscais de pagamento</Text>
            </View>
            <Text style={styles.retentionPeriod}>Retidos por 5 anos</Text>
            <Text style={styles.retentionReason}>Obrigação legal — Código Tributário Nacional</Text>
          </View>

          <View style={styles.retentionItem}>
            <View style={styles.retentionRow}>
              <Ionicons name="shield-checkmark" size={16} color="#F59E0B" />
              <Text style={styles.retentionLabel}>Logs de segurança anonimizados</Text>
            </View>
            <Text style={styles.retentionPeriod}>Retidos por até 6 meses</Text>
            <Text style={styles.retentionReason}>Prevenção a fraude e auditoria — Marco Civil da Internet</Text>
          </View>

          <Text style={styles.retentionNote}>
            ⚠️ Esses dados retidos são <Text style={styles.bold}>anonimizados</Text> e não podem mais ser associados à sua identidade.
          </Text>
        </View>

        {/* Timing */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Prazo de Exclusão</Text>
          <View style={styles.timelineCard}>
            <View style={styles.timelineRow}>
              <Ionicons name="flash" size={18} color="#10B981" />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.timelineTitle}>Exclusão pelo app</Text>
                <Text style={styles.timelineSub}>Imediata — efetivada no momento da confirmação</Text>
              </View>
            </View>
            <View style={styles.timelineRow}>
              <Ionicons name="time" size={18} color="#A1A1AA" />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.timelineTitle}>Exclusão por e-mail</Text>
                <Text style={styles.timelineSub}>Até 15 dias após o recebimento da solicitação</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Privacy link */}
        <TouchableOpacity style={styles.linkCard} onPress={() => router.push('/privacy')}>
          <Ionicons name="shield-checkmark-outline" size={20} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={styles.linkCardTitle}>Política de Privacidade</Text>
            <Text style={styles.linkCardSub}>Saiba mais sobre como tratamos seus dados</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Contact */}
        <View style={styles.contactCard}>
          <Ionicons name="help-circle" size={28} color="#FFFFFF" />
          <Text style={styles.contactTitle}>Precisa de ajuda?</Text>
          <Text style={styles.contactSubtitle}>
            Em caso de dúvidas sobre o processo de exclusão, entre em contato.
          </Text>
          <TouchableOpacity style={styles.contactBtn} onPress={handleEmail}>
            <Ionicons name="mail-outline" size={16} color="#000000" />
            <Text style={styles.contactBtnText}>contato@fitkeep.com.br</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.copyright}>© 2025 Giovanni Greco. VythaLab. Todos os direitos reservados.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1F1F22',
  },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', letterSpacing: -0.2 },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingTop: 20 },

  banner: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 24,
    alignItems: 'center',
    marginBottom: 28,
  },
  bannerIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#1A0808',
    borderWidth: 1,
    borderColor: '#3F1212',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  appName: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5 },
  devName: { fontSize: 13, color: '#A1A1AA', fontWeight: '500', marginTop: 2 },
  bannerSubtitle: { fontSize: 13, color: '#D4D4D8', textAlign: 'center', marginTop: 12, lineHeight: 20 },

  section: { marginBottom: 28 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: '#FFFFFF', marginBottom: 8, letterSpacing: -0.2 },
  sectionDescription: { fontSize: 13, color: '#A1A1AA', marginBottom: 16, lineHeight: 19 },

  stepBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
  },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  stepNumberText: { fontSize: 12, fontWeight: '800', color: '#000000' },
  stepText: { flex: 1, fontSize: 14, color: '#D4D4D8', lineHeight: 21 },
  bold: { fontWeight: '700', color: '#FFFFFF' },

  emailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 16,
  },
  emailBtnText: { fontSize: 14, fontWeight: '700', color: '#000000' },

  dataItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#0A0A0A',
    borderRadius: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#1F1F22',
  },
  dataItemText: { flex: 1, fontSize: 13, color: '#D4D4D8', lineHeight: 18 },

  retentionItem: {
    backgroundColor: '#0A0A0A',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 12,
    marginBottom: 10,
  },
  retentionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  retentionLabel: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  retentionPeriod: { fontSize: 12, color: '#F59E0B', marginTop: 4, fontWeight: '600' },
  retentionReason: { fontSize: 11, color: '#71717A', marginTop: 2 },
  retentionNote: { fontSize: 12, color: '#A1A1AA', marginTop: 8, lineHeight: 18, fontStyle: 'italic' },

  timelineCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 14,
    gap: 14,
  },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start' },
  timelineTitle: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  timelineSub: { fontSize: 12, color: '#A1A1AA', marginTop: 2 },

  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0A0A0A',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 16,
    marginVertical: 16,
  },
  linkCardTitle: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  linkCardSub: { fontSize: 12, color: '#A1A1AA', marginTop: 2 },

  contactCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 24,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  contactTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', marginTop: 12, marginBottom: 4 },
  contactSubtitle: { fontSize: 13, color: '#A1A1AA', marginBottom: 16, textAlign: 'center', lineHeight: 19 },
  contactBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 50 },
  contactBtnText: { fontSize: 14, fontWeight: '700', color: '#000000' },

  copyright: { textAlign: 'center', fontSize: 12, color: '#52525B', marginTop: 8, fontWeight: '500' },
});
