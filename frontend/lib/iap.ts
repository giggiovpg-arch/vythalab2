// Google Play Billing / IAP placeholder.
//
// When the app is built with the native Android binary (EAS build) and the products
// have been created in Google Play Console, swap the body of `purchaseSubscription`
// for a real `react-native-iap` flow:
//
//   import * as RNIap from 'react-native-iap';
//   await RNIap.initConnection();
//   const purchase = await RNIap.requestSubscription({ sku: productId });
//   await RNIap.finishTransaction({ purchase, isConsumable: false });
//   return { purchase_token: purchase.purchaseToken!, transaction_id: purchase.transactionId };
//
// The placeholder below sends a fake purchase_token to the backend so the Paywall flow
// is fully testable end-to-end inside Expo Go.

import { Platform } from 'react-native';

export interface IAPPurchaseResult {
  purchase_token: string;
  transaction_id?: string;
  product_id: string;
  platform: 'android' | 'ios';
}

export const PRODUCT_IDS = {
  monthly: 'fitpulse_pro_monthly',
  yearly: 'fitpulse_pro_yearly',
} as const;

export async function purchaseSubscription(productId: string): Promise<IAPPurchaseResult> {
  // PLACEHOLDER: simulate a successful in-app purchase.
  // The real implementation will use react-native-iap inside an EAS native build.
  await new Promise((r) => setTimeout(r, 800));
  return {
    purchase_token: `placeholder_${Date.now()}_${productId}`,
    transaction_id: `tx_${Date.now()}`,
    product_id: productId,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  };
}
