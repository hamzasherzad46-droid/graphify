import { Platform } from 'react-native';
import { PRICE, SUBSCRIPTION_ID } from '../config';
import { setSubscription } from '../state/subscription';

type Store = typeof import('expo-iap');

export type BuyOutcome = 'bought' | 'cancelled' | 'pending' | 'failed' | 'no-store';

/** There is no app store on the web, or in Expo Go. */
const store = (): Store | null => {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-iap') as Store;
  } catch {
    return null;
  }
};

let ready: Promise<boolean> | null = null;
let waiting: ((outcome: BuyOutcome) => void) | null = null;

const settle = (outcome: BuyOutcome) => {
  waiting?.(outcome);
  waiting = null;
};

/** One calendar month on, or the last day of a shorter month. */
export const monthAfter = (from: Date, months = 1): Date => {
  const date = new Date(from);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return date;
};

/** Google doesn't tell the app the next payment date, so it's counted from the first one. */
export const nextPayment = (started: number, now: Date): Date => {
  let months = 1;
  while (monthAfter(new Date(started), months) <= now) months++;
  return monthAfter(new Date(started), months);
};

export const checkSubscription = async (): Promise<void> => {
  const iap = store();
  if (!iap || !(await connect())) return;
  try {
    const active = await iap.getActiveSubscriptions([SUBSCRIPTION_ID]);
    const mine = active.find((entry) => entry.isActive && entry.productId === SUBSCRIPTION_ID);
    if (!mine) return setSubscription({ active: false, ending: false, renews: null });
    const renewing =
      Platform.OS === 'ios' ? mine.renewalInfoIOS?.willAutoRenew !== false : mine.autoRenewingAndroid !== false;
    const date = mine.expirationDateIOS
      ? new Date(mine.expirationDateIOS)
      : nextPayment(mine.transactionDate, new Date());
    setSubscription({ active: true, ending: !renewing, renews: date.toISOString() });
  } catch {
    // The store can't be reached. Keep what we last knew.
  }
};

const connect = (): Promise<boolean> => {
  ready ??= (async () => {
    const iap = store();
    if (!iap) return false;
    try {
      await iap.initConnection();
      iap.purchaseUpdatedListener(async (purchase) => {
        if (purchase.productId !== SUBSCRIPTION_ID) return;
        if (purchase.purchaseState === 'pending') return settle('pending');
        await iap.finishTransaction({ purchase, isConsumable: false });
        await checkSubscription();
        settle('bought');
      });
      iap.purchaseErrorListener((error) => settle(/cancel/i.test(String(error.code)) ? 'cancelled' : 'failed'));
      return true;
    } catch {
      ready = null;
      return false;
    }
  })();
  return ready;
};

const product = async () => {
  const found = await store()!.fetchProducts({ skus: [SUBSCRIPTION_ID], type: 'subs' });
  return (found ?? []).find((item) => item.id === SUBSCRIPTION_ID);
};

/** The store's own price, which is what will be charged. */
export const currentPrice = async (): Promise<string> => {
  if (!(await connect())) return PRICE;
  try {
    return (await product())?.displayPrice ?? PRICE;
  } catch {
    return PRICE;
  }
};

export const buy = async (): Promise<BuyOutcome> => {
  if (!(await connect())) return 'no-store';
  const iap = store()!;
  try {
    const item = await product();
    if (!item) return 'failed';
    const outcome = new Promise<BuyOutcome>((resolve) => {
      waiting = resolve;
    });
    const offers =
      item.platform === 'android' && 'subscriptionOffers' in item
        ? (item.subscriptionOffers ?? []).flatMap((offer) =>
            offer.offerTokenAndroid ? [{ sku: SUBSCRIPTION_ID, offerToken: offer.offerTokenAndroid }] : [],
          )
        : [];
    await iap.requestPurchase({
      type: 'subs',
      request: {
        apple: { sku: SUBSCRIPTION_ID },
        google: { skus: [SUBSCRIPTION_ID], subscriptionOffers: offers.slice(0, 1) },
      },
    });
    return await outcome;
  } catch (error) {
    waiting = null;
    return /cancel/i.test(String((error as { code?: string }).code)) ? 'cancelled' : 'failed';
  }
};

export const restorePurchase = async (): Promise<void> => {
  if (!(await connect())) return;
  try {
    await store()!.restorePurchases();
  } catch {
    // Checked below either way.
  }
  await checkSubscription();
};

/** Opens the phone's own page for cancelling. Apple and Google don't let an app cancel by itself. */
export const openCancel = async (): Promise<boolean> => {
  if (!(await connect())) return false;
  try {
    await store()!.deepLinkToSubscriptions({ skuAndroid: SUBSCRIPTION_ID, packageNameAndroid: 'uk.everwell.app' });
    return true;
  } catch {
    return false;
  }
};
