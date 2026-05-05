import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import SafeScreen from '../components/SafeScreen';

export default function ScanBarcodeScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(true);
  const [lookingUp, setLookingUp] = useState(false);
  const lastScanRef = useRef<string | null>(null);

  useEffect(() => {
    if (!permission) return;
    if (!permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission]);

  const handleScan = async (result: BarcodeScanningResult) => {
    const code = result.data?.trim();
    if (!code || code === lastScanRef.current || lookingUp) return;
    lastScanRef.current = code;
    setScanning(false);
    setLookingUp(true);
    try {
      const res = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_pt,brands,nutriments,serving_size,image_small_url`,
      );
      const data = await res.json();
      if (data?.status !== 1 || !data.product) {
        Alert.alert(
          'Produto não encontrado',
          `Código ${code} não está no banco do OpenFoodFacts. Tente outro produto ou adicione manualmente.`,
          [
            { text: 'Tentar outro', onPress: () => { lastScanRef.current = null; setScanning(true); setLookingUp(false); } },
            { text: 'Voltar', onPress: () => router.back() },
          ],
        );
        return;
      }
      const p = data.product;
      const n = p.nutriments || {};
      // OpenFoodFacts returns per 100g. Use serving size if available.
      const cal100 = Number(n['energy-kcal_100g'] || n['energy-kcal'] || 0);
      const prot100 = Number(n['proteins_100g'] || 0);
      const carb100 = Number(n['carbohydrates_100g'] || 0);
      const fat100 = Number(n['fat_100g'] || 0);
      // Default to 100g portion (user can adjust). If serving size in grams, use it.
      let portion = 100;
      const ss = p.serving_size as string | undefined;
      if (ss) {
        const m = ss.match(/(\d+\.?\d*)\s*g/i);
        if (m) portion = parseFloat(m[1]);
      }
      const factor = portion / 100;
      const item = {
        barcode: code,
        name: p.product_name_pt || p.product_name || 'Produto',
        brand: p.brands || '',
        portion: Math.round(portion),
        calories: Math.round(cal100 * factor),
        protein: Math.round(prot100 * factor * 10) / 10,
        carbs: Math.round(carb100 * factor * 10) / 10,
        fat: Math.round(fat100 * factor * 10) / 10,
      };
      router.replace({
        pathname: '/(tabs)/nutrition',
        params: {
          scannedItem: JSON.stringify(item),
        },
      });
    } catch (e) {
      console.log('barcode lookup err', e);
      Alert.alert('Erro', 'Falha ao consultar o produto. Verifique sua conexão.');
      lastScanRef.current = null;
      setScanning(true);
    } finally {
      setLookingUp(false);
    }
  };

  if (!permission) {
    return (
      <SafeScreen>
        <View style={styles.center}>
          <ActivityIndicator color="#FFF" />
        </View>
      </SafeScreen>
    );
  }

  if (!permission.granted) {
    return (
      <SafeScreen includeBottom>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Escanear código</Text>
          <View style={{ width: 26 }} />
        </View>
        <View style={styles.center}>
          <Ionicons name="camera-outline" size={56} color="#71717A" />
          <Text style={styles.permTitle}>Acesso à câmera necessário</Text>
          <Text style={styles.permSub}>
            Precisamos da câmera para escanear códigos de barras de produtos.
          </Text>
          <TouchableOpacity
            style={styles.permBtn}
            onPress={() => {
              if (permission.canAskAgain) requestPermission();
              else Linking.openSettings();
            }}
          >
            <Text style={styles.permBtnText}>
              {permission.canAskAgain ? 'Permitir' : 'Abrir configurações'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeScreen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={StyleSheet.absoluteFillObject}
        facing="back"
        barcodeScannerSettings={{
          barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'],
        }}
        onBarcodeScanned={scanning ? handleScan : undefined}
      />

      {/* Overlay */}
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={styles.iconBg}>
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.overlayTitle}>Escanear código</Text>
          <View style={{ width: 38 }} />
        </View>

        <View style={styles.frameWrap}>
          <View style={styles.frame}>
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} />
            <View style={[styles.corner, styles.br]} />
          </View>
          {lookingUp ? (
            <View style={styles.lookupBadge}>
              <ActivityIndicator color="#000" size="small" />
              <Text style={styles.lookupText}>Buscando produto...</Text>
            </View>
          ) : (
            <Text style={styles.hint}>Aponte a câmera para o código de barras</Text>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.poweredBy}>Banco de dados: OpenFoodFacts</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 12 },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },

  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  iconBg: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlayTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 100,
  },
  frameWrap: { alignItems: 'center', justifyContent: 'center' },
  frame: {
    width: 280,
    height: 200,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#FFFFFF',
  },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4 },
  hint: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 18,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 100,
    overflow: 'hidden',
  },
  lookupBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 100,
    marginTop: 18,
  },
  lookupText: { color: '#000000', fontSize: 13, fontWeight: '800' },
  footer: { alignItems: 'center', paddingBottom: 32 },
  poweredBy: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
  },
  permTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginTop: 12, textAlign: 'center' },
  permSub: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', lineHeight: 18 },
  permBtn: { backgroundColor: '#FFFFFF', borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12, marginTop: 12 },
  permBtnText: { color: '#000', fontSize: 14, fontWeight: '900' },
});
