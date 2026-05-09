import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

const SECTIONS: { title: string; body: string | string[]; subtitle?: string }[] = [
  {
    title: '1. Aceitação dos Termos',
    body:
      'Ao baixar, instalar, acessar ou utilizar o aplicativo VythaLab (o "App"), desenvolvido por Giovanni Greco ("nós", "VythaLab"), você ("Usuário") declara ter lido, compreendido e concordado integralmente com estes Termos de Uso e com a Política de Privacidade.\n\nSe você não concorda com qualquer disposição destes Termos, não utilize o App.',
  },
  {
    title: '2. Sobre o VythaLab',
    body: [
      'O VythaLab é um aplicativo de monitoramento pessoal de treinos e nutrição que oferece:',
      '• Registro de treinos com cargas, séries e repetições',
      '• Cálculo automático de PRs, volume e e1RM',
      '• Geração de treinos com IA (GPT-5.2)',
      '• Estimativa nutricional via foto (Gemini Vision)',
      '• Leitura de código de barras (OpenFoodFacts)',
      '• Acompanhamento de água, suplementos, medidas e corridas',
      '• Lembretes e gamificação (XP, níveis, conquistas)',
      '• Assinatura VythaLab Pro com recursos avançados',
    ],
  },
  {
    title: '3. Cadastro e Conta',
    subtitle: '3.1. Requisitos',
    body: [
      '• Idade mínima: 13 anos. De 13 a 17 anos requer consentimento dos responsáveis.',
      '• Cadastro via Login com Google (OAuth).',
      '• Você é responsável pela confidencialidade da sua conta.',
    ],
  },
  {
    title: '',
    subtitle: '3.2. Suas obrigações',
    body: [
      '• Fornecer informações verdadeiras e atualizadas',
      '• Não compartilhar sua conta',
      '• Notificar imediatamente acessos não autorizados',
      '• Não criar múltiplas contas para burlar limites',
    ],
  },
  {
    title: '',
    subtitle: '3.3. Encerramento',
    body:
      'Você pode encerrar sua conta a qualquer momento em Perfil → Configurações → Excluir Conta, conforme garantido pela LGPD.',
  },
  {
    title: '4. Uso Aceitável',
    body: [
      'Você concorda em NÃO:',
      '✗ Usar o App para fins ilegais ou fraudulentos',
      '✗ Acessar contas de outros usuários',
      '✗ Aplicar engenharia reversa ou modificar o App',
      '✗ Usar bots/scripts ou sobrecarregar nossos servidores',
      '✗ Divulgar conteúdo ofensivo ou ilegal',
      '✗ Vender ou sublicenciar o acesso ao App',
      '✗ Burlar restrições do plano Free com contas fictícias',
      '✗ Usar o App para diagnóstico médico profissional',
      '',
      'A violação pode resultar em suspensão imediata, sem aviso e sem reembolso.',
    ],
  },
  {
    title: '5. Propriedade Intelectual',
    subtitle: '5.1. Direitos do VythaLab',
    body:
      'Código-fonte, design, marca "VythaLab", logotipos, layout, ícones, textos e funcionalidades pertencem exclusivamente a Giovanni Greco. Concedemos licença pessoal, não-exclusiva, intransferível e revogável para uso conforme estes Termos.',
  },
  {
    title: '',
    subtitle: '5.2. Conteúdo do Usuário',
    body:
      'Os dados que você insere (treinos, refeições, fotos, anotações) permanecem de sua propriedade. Você nos concede licença não-exclusiva, mundial e gratuita para processar tais dados exclusivamente para operação do App, conforme a Política de Privacidade.',
  },
  {
    title: '6. Plano Free e VythaLab Pro',
    subtitle: '6.1. Plano Free',
    body:
      'Funcionalidades limitadas (ex: máx. 3 treinos salvos, limite diário de IA, sem detector de platô).',
  },
  {
    title: '',
    subtitle: '6.2. VythaLab Pro',
    body: [
      '✓ Treinos ilimitados',
      '✓ Calculadora Katch-McArdle de macros',
      '✓ Detector de platô com IA',
      '✓ Calculadora de nutrientes via texto',
      '✓ Uso ilimitado de IA',
      '✓ Conteúdo exclusivo',
    ],
  },
  {
    title: '',
    subtitle: '6.3. Pagamentos',
    body: [
      '• Processados exclusivamente pelo Google Play Billing',
      '• Preço, periodicidade e duração exibidos antes da compra',
      '• Renovação automática salvo cancelamento prévio',
      '• Não armazenamos dados do seu cartão',
    ],
  },
  {
    title: '',
    subtitle: '6.4. Cancelamento e reembolso',
    body: [
      '• Cancele a qualquer momento em Perfil → Plano ou no Google Play',
      '• Após cancelar, mantém os benefícios até o fim do período pago',
      '• Sem reembolso pro-rata. Reembolso conforme política do Google Play (geralmente até 48h)',
      '• Casos excepcionais: contato@fitkeep.com.br',
    ],
  },
  {
    title: '',
    subtitle: '6.5. Alterações de preço',
    body:
      'Aumentos serão notificados com pelo menos 30 dias de antecedência. Você poderá cancelar antes da mudança entrar em vigor.',
  },
  {
    title: '7. Disclaimer de IA',
    body: [
      '⚠️ As sugestões geradas pela IA do VythaLab (treinos, cálculos nutricionais, estimativas por foto, sugestões de progressão, detecção de platô) são ESTIMATIVAS estatísticas e NÃO substituem a orientação de:',
      '• Educadores físicos registrados (CREF)',
      '• Nutricionistas registrados (CRN)',
      '• Médicos ou outros profissionais de saúde',
      '',
      'O VythaLab não realiza diagnóstico médico, prescrição de exercícios ou tratamento. Se você tem qualquer condição de saúde, consulte um profissional qualificado antes de iniciar qualquer programa.',
      '',
      'A IA pode cometer erros. Verifique sempre as informações antes de tomar decisões importantes.',
    ],
  },
  {
    title: '8. Limitação de Responsabilidade',
    body: [
      'Na máxima extensão permitida pela lei brasileira:',
      '• O VythaLab é fornecido "como está" sem garantias',
      '• Não nos responsabilizamos por:',
      '   — Lesões decorrentes de treinos ou dietas sugeridas',
      '   — Imprecisão de estimativas geradas pela IA',
      '   — Indisponibilidade temporária do serviço',
      '   — Perda de dados por falha de provedores externos',
      '   — Decisões financeiras baseadas em recomendações',
      '   — Conteúdo de terceiros (ex: OpenFoodFacts)',
      '',
      'Nossa responsabilidade total não excederá o valor pago pela assinatura nos últimos 12 meses.',
      '',
      'Estas limitações não se aplicam a casos de dolo, culpa grave ou direitos do consumidor (CDC).',
    ],
  },
  {
    title: '9. Disponibilidade e Modificações',
    body: [
      '• Buscamos disponibilidade 24/7, mas não garantimos serviço ininterrupto',
      '• Podemos suspender ou modificar funcionalidades a qualquer momento',
      '• Atualizações destes Termos serão notificadas com mínimo de 15 dias',
      '• Uso continuado após alterações = aceitação da nova versão',
    ],
  },
  {
    title: '10. Lei Aplicável e Foro',
    body: [
      'Regidos pelas leis brasileiras:',
      '• Código de Defesa do Consumidor (Lei 8.078/1990)',
      '• Marco Civil da Internet (Lei 12.965/2014)',
      '• LGPD (Lei 13.709/2018)',
      '',
      'Foro: comarca de domicílio do Usuário, conforme garantido pelo CDC.',
    ],
  },
  {
    title: '11. Disposições Gerais',
    body: [
      '• Independência: cláusulas inválidas não afetam as demais',
      '• Não-renúncia: tolerância a descumprimento não constitui renúncia',
      '• Cessão: você não pode ceder; nós podemos',
      '• Idioma: prevalece a versão em português brasileiro',
    ],
  },
];

export default function TermsOfUseScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleEmail = () => {
    Linking.openURL('mailto:contato@fitkeep.com.br?subject=Termos%20de%20Uso%20-%20VythaLab').catch(() => {});
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Termos de Uso</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.metaCard}>
          <Text style={styles.appName}>VythaLab</Text>
          <View style={styles.metaRow}>
            <Ionicons name="document-text-outline" size={14} color="#A1A1AA" />
            <Text style={styles.metaText}>Termos de Uso</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={14} color="#A1A1AA" />
            <Text style={styles.metaText}>Última atualização: 06/06/2025</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="globe-outline" size={14} color="#A1A1AA" />
            <Text style={styles.metaText}>Brasil — CDC + Marco Civil + LGPD</Text>
          </View>
        </View>

        {SECTIONS.map((s, i) => (
          <View key={i} style={styles.section}>
            {!!s.title && <Text style={styles.sectionTitle}>{s.title}</Text>}
            {!!s.subtitle && <Text style={styles.sectionSubtitle}>{s.subtitle}</Text>}
            {Array.isArray(s.body) ? (
              s.body.map((line, idx) => (
                <Text key={idx} style={styles.bodyText}>{line}</Text>
              ))
            ) : (
              <Text style={styles.bodyText}>{s.body}</Text>
            )}
          </View>
        ))}

        {/* Privacy link */}
        <TouchableOpacity style={styles.linkCard} onPress={() => router.push('/privacy')}>
          <Ionicons name="shield-checkmark-outline" size={20} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={styles.linkCardTitle}>Política de Privacidade</Text>
            <Text style={styles.linkCardSub}>Veja como tratamos seus dados</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Contact CTA */}
        <View style={styles.contactCard}>
          <Ionicons name="mail" size={28} color="#FFFFFF" />
          <Text style={styles.contactTitle}>Dúvidas sobre os termos?</Text>
          <Text style={styles.contactSubtitle}>Respondemos em até 15 dias úteis.</Text>
          <TouchableOpacity style={styles.contactBtn} onPress={handleEmail}>
            <Ionicons name="mail-outline" size={16} color="#000000" />
            <Text style={styles.contactBtnText}>contato@fitkeep.com.br</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.copyright}>© 2025 Giovanni Greco. Todos os direitos reservados.</Text>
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

  metaCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 18,
    marginBottom: 28,
  },
  appName: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5, marginBottom: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  metaText: { fontSize: 13, color: '#A1A1AA', fontWeight: '500' },

  section: { marginBottom: 22 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: '#FFFFFF', marginBottom: 10, letterSpacing: -0.2 },
  sectionSubtitle: { fontSize: 13, fontWeight: '700', color: '#A1A1AA', marginBottom: 8, marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  bodyText: { fontSize: 14, lineHeight: 22, color: '#D4D4D8', marginBottom: 4, fontWeight: '400' },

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
  contactSubtitle: { fontSize: 13, color: '#A1A1AA', marginBottom: 16 },
  contactBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 50 },
  contactBtnText: { fontSize: 14, fontWeight: '700', color: '#000000' },

  copyright: { textAlign: 'center', fontSize: 12, color: '#52525B', marginTop: 8, fontWeight: '500' },
});
