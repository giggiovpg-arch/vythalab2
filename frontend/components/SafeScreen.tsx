import { View, StyleSheet, Platform, StatusBar } from 'react-native';
import { ReactNode } from 'react';

interface Props {
  children: ReactNode;
  includeBottom?: boolean;
}

const ANDROID_STATUS_BAR = Platform.OS === 'android' ? (StatusBar.currentHeight || 40) : 0;
const ANDROID_NAV_BAR = Platform.OS === 'android' ? 48 : 0;

export const SAFE_TOP = ANDROID_STATUS_BAR + 8;
export const SAFE_BOTTOM = ANDROID_NAV_BAR;

export default function SafeScreen({ children, includeBottom = false }: Props) {
  return (
    <View style={[
      styles.container,
      { paddingTop: SAFE_TOP },
      includeBottom && { paddingBottom: SAFE_BOTTOM }
    ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
