import { View, Text, StyleSheet, Platform, StatusBar } from 'react-native';
import { ReactNode } from 'react';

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
  return (
    <View style={[styles.container, includeBottom && { paddingBottom: SAFE_BOTTOM }]}>
      <View style={[styles.statusBarSpace, { height: SAFE_TOP }]} />
      {title && (
        <View style={styles.header}>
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
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  statusBarSpace: {
    backgroundColor: '#000000',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#000000',
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  content: {
    flex: 1,
  },
});
