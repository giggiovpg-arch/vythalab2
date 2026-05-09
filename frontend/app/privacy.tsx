import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

const SECTIONS: { title: string; body: string | string[]; subtitle?: string }[] = [
  {
    title: '1. Introdução',
    body:
      'Bem-vindo(a) ao VythaLab, aplicativo de monitoramento de treinos e nutrição com inteligência artificial, desenvolvido e operado por Giovanni Greco ("nós", "Controlador"). Esta Política descreve como coletamos, usamos e protegemos seus dados, em conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD).\n\nAo criar conta, fazer login ou utilizar o app, você declara ter lido e concordado com esta Política.',
  },
  {
    title: '2. Controlador dos Dados',
    body: [
      'Controlador: Giovanni Greco',
      'País: Brasil',
      'E-mail (DPO): contato@fitkeep.com.br',
      'Para qualquer questão de privacidade, escreva para o e-mail acima.',
    ],
  },
  {
    title: '3. Dados que Coletamos',
    subtitle: '3.1. Fornecidos por você',
    body: [
      '• Identificação: nome, e-mail, foto e ID Google (via OAuth).',
      '• Perfil físico: idade, sexo, altura, peso, % de gordura.',
      '• Objetivos: meta calórica, macros, objetivo de treino.',
      '• Treinos: exercícios, séries, repetições, cargas, RPE.',
      '• Sessões: histórico de execuções, recordes pessoais (PRs).',
      '• Nutrição: refeições, calorias, macros, água, suplementos.',
      '• Medidas corporais e lembretes configurados.',
    ],
  },
  {
    title: '',
    subtitle: '3.2. Coletados automaticamente',
    body: [
      '• Token de sessão (autenticação)',
      '• Token de notificação push (Expo/FCM)',
      '• Logs técnicos (segurança)',
      '• Status de assinatura (Free/Pro)',
    ],
  },
  {
    title: '',
    subtitle: '3.3. O que NÃO coletamos',
    body: [
      '✗ GPS / localização precisa',
      '✗ Contatos, SMS, ligações',
      '✗ Dados de menores de 13 anos',
      '✗ Não vendemos seus dados',
    ],
  },
  {
    title: '4. Como Usamos os Dados',
    body: [
      '• Criar e manter sua conta (execução do contrato)',
      '• Personalizar treinos e dietas (consentimento)',
      '• Gerar treinos via IA - GPT-5.2 e Gemini (consentimento)',
      '• Calcular PRs, platôs e progressão de carga',
      '• Enviar lembretes que você configurou',
      '• Processar assinaturas Pro via Google Play Billing',
      '• Detectar fraudes e cumprir obrigações legais',
    ],
  },
  {
    title: '5. Permissões do Dispositivo',
    body: [
      '📷 CÂMERA: para foto de refeição (IA estima calorias) e leitura de código de barras. A foto não é armazenada permanentemente.',
      '🖼️ GALERIA: para selecionar foto da refeição.',
      '🔔 NOTIFICAÇÕES: para lembretes de treino, água e refeições configurados por você. Pode ser desativado nas Configurações do sistema.',
    ],
  },
  {
    title: '6. Compartilhamento com Terceiros',
    body: [
      'Compartilhamos apenas o estritamente necessário com operadores sob acordos de proteção de dados:',
      '• Google (OAuth + Play Billing) — autenticação e pagamentos',
      '• OpenAI GPT-5.2 — geração de treinos e cálculos nutricionais',
      '• Google Gemini Vision — análise de fotos de refeições',
      '• OpenFoodFacts — dados de produtos por código de barras',
      '• MongoDB Atlas — banco de dados (criptografado)',
      '• Expo/FCM — entrega de notificações push',
      '',
      '⚠️ Esses parceiros podem armazenar dados fora do Brasil, com cláusulas contratuais padrão (Art. 33, IX da LGPD).',
      '',
      '✗ NUNCA vendemos seus dados a anunciantes ou data brokers.',
    ],
  },
  {
    title: '7. Segurança',
    body: [
      '🔒 Criptografia em trânsito (HTTPS/TLS 1.2+)',
      '🔒 Criptografia em repouso (MongoDB Atlas)',
      '🔒 Tokens armazenados localmente (AsyncStorage)',
      '🔒 Acesso restrito sob NDA',
      '',
      'Em caso de incidente de segurança, comunicaremos você e a ANPD em até 72 horas (Art. 48 LGPD).',
    ],
  },
  {
    title: '8. Retenção',
    body: [
      '• Dados da conta ativa: enquanto a conta existir',
      '• Após exclusão da conta: removidos em até 30 dias',
      '• Logs de segurança: até 6 meses',
      '• Dados fiscais: 5 anos (obrigação legal)',
    ],
  },
  {
    title: '9. Seus Direitos (LGPD)',
    body: [
      'Você pode solicitar gratuitamente, em até 15 dias, pelo e-mail contato@fitkeep.com.br:',
      '✓ Confirmação e acesso aos seus dados',
      '✓ Correção de dados incompletos ou desatualizados',
      '✓ Anonimização ou eliminação',
      '✓ Portabilidade (formato JSON)',
      '✓ Revogação do consentimento',
      '✓ Oposição a tratamentos irregulares',
      '✓ Reclamação à ANPD (gov.br/anpd)',
      '',
      'Para excluir sua conta: vá em Perfil → Configurações → Excluir Conta, ou envie e-mail para contato@fitkeep.com.br.',
    ],
  },
  {
    title: '10. Compras In-App',
    body:
      'Assinaturas VythaLab Pro são processadas exclusivamente pelo Google Play Billing. Não temos acesso aos dados do seu cartão. Recebemos apenas: ID da transação, status da assinatura e data de expiração.',
  },
  {
    title: '11. Crianças e Adolescentes',
    body:
      'O VythaLab não é direcionado a menores de 13 anos. Caso identifiquemos coleta inadvertida, excluiremos os dados imediatamente. Para usuários de 13 a 17 anos, recomendamos uso supervisionado por responsável.',
  },
  {
    title: '12. Inteligência Artificial',
    body:
      'Utilizamos modelos de IA (OpenAI GPT-5.2 e Google Gemini Vision) para gerar treinos, estimar calorias por foto, calcular nutrientes e sugerir progressão de carga. As informações são ESTIMATIVAS e NÃO substituem orientação profissional de educador físico, nutricionista ou médico. Não treinamos modelos de IA com seus dados.',
  },
  {
    title: '13. Alterações',
    body:
      'Esta Política pode ser atualizada. Mudanças significativas serão notificadas no app e/ou por e-mail. A data no topo deste documento sempre reflete a versão vigente. Uso continuado após alterações = concordância.',
  },
  {
    title: '14. Legislação e Foro',
    body:
      'Esta Política é regida pelas leis brasileiras: LGPD (Lei 13.709/2018), Marco Civil da Internet (Lei 12.965/2014) e CDC (Lei 8.078/1990). Foro: comarca do domicílio do usuário.',
  },
];

export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleEmail = () => {
    Linking.openURL('mailto:contato@fitkeep.com.br?subject=Privacidade%20-%20VythaLab').catch(() => {});
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Política de Privacidade</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top meta */}
        <View style={styles.metaCard}>
          <Text style={styles.appName}>VythaLab</Text>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={14} color="#A1A1AA" />
            <Text style={styles.metaText}>Última atualização: 06/06/2025</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="globe-outline" size={14} color="#A1A1AA" />
            <Text style={styles.metaText}>Brasil — LGPD</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="person-outline" size={14} color="#A1A1AA" />
            <Text style={styles.metaText}>Controlador: Giovanni Greco</Text>
          </View>
        </View>

        {/* Sections */}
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

        {/* Contact CTA */}
        <View style={styles.contactCard}>
          <Ionicons name="mail" size={28} color="#FFFFFF" />
          <Text style={styles.contactTitle}>Dúvidas sobre privacidade?</Text>
          <Text style={styles.contactSubtitle}>Respondemos em até 15 dias.</Text>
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
  appName: {
    fontSize: 28,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.5,
    marginBottom: 12,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  metaText: { fontSize: 13, color: '#A1A1AA', fontWeight: '500' },

  section: { marginBottom: 22 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 10,
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#A1A1AA',
    marginBottom: 8,
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 22,
    color: '#D4D4D8',
    marginBottom: 4,
    fontWeight: '400',
  },

  contactCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 24,
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 24,
  },
  contactTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 12,
    marginBottom: 4,
  },
  contactSubtitle: { fontSize: 13, color: '#A1A1AA', marginBottom: 16 },
  contactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 50,
  },
  contactBtnText: { fontSize: 14, fontWeight: '700', color: '#000000' },

  copyright: {
    textAlign: 'center',
    fontSize: 12,
    color: '#52525B',
    marginTop: 8,
    fontWeight: '500',
  },
});
