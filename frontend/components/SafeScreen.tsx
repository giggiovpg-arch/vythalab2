import { View, Text, StyleSheet, Platform, StatusBar } from 'react-native';
import { ReactNode } from 'react';
import { useTheme } from '../context/ThemeContext';

interface Props {
  children: ReactNode;
  title?: string;
  includeBottom?: boolean;
  headerRight?: ReactNode;
}

const ANDROID_STATUS_BAR = Platform.OS === 'android' ? (StatusBar.currentHeight || 40) : 44;
const ANDROID_NAV_BAR = Platform.OS === 'android' ? 48 : 34;

export const SAFE_TOP = ANDROID_STATUS_BAR;
export const SAFE_BOTTOM = ANDROID_NAV_BAR;

export default function SafeScreen({ children, title, includeBottom = false, headerRight }: Props) {
  const { theme } = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.bgTint }, includeBottom && { paddingBottom: SAFE_BOTTOM }]}>
      <View style={[styles.statusBarSpace, { height: SAFE_TOP, backgroundColor: theme.bgTint }]} />
      {title && (
        <View style={[styles.header, { backgroundColor: theme.bgTint, borderBottomColor: theme.borderColor }]}>
          <Text style={styles.headerTitle}>{title}</Text>
          {headerRight && <View>{headerRight}</View>}
        </View>
      )}
      <View style={styles.content}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  statusBarSpace: {},
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  content: { flex: 1 },
});
