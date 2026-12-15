import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import { DEFAULT_ACCEPTED_METHODS, isPaymentMethod, PAYMENT_METHODS, type PaymentMethod } from '@/constants/marketplace';

/**
 * A provider's own payment QR (GCash, Maya, bank...). Customers scan it so the money goes straight to the provider.
 * Needs supabase/payment-qr.sql: the `provider_payment_qr` table and the public `payment-qr` bucket.
 */
const BUCKET = 'payment-qr';
const PENDING_KEY = 'gigaribo-pending-payment-qr';

/** Uploads a picked QR image, saves it as the provider's QR and returns its web URL. Replaces any older one. */
export async function saveProviderQr(uri: string, ownerId: string, mimeType?: string | null): Promise<string> {
  const type = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const response = await fetch(uri);
  const body = await response.arrayBuffer();
  // A fresh file name each time, so phones never show a cached copy of the old QR.
  const path = `${ownerId}/${Date.now().toString(36)}.${ext}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: type, upsert: false });
  if (uploadError) throw uploadError;
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await supabase.from('provider_payment_qr').upsert({ owner_id: ownerId, qr_url: url, updated_at: new Date().toISOString() });
  if (error) throw error;
  return url;
}

/** The QR a provider uploaded, or null if they have none (or the database is not set up yet). */
export async function fetchProviderQr(ownerId: string): Promise<string | null> {
  const { data, error } = await supabase.from('provider_payment_qr').select('qr_url').eq('owner_id', ownerId).maybeSingle();
  if (error || !data) return null;
  return (data as { qr_url: string }).qr_url || null;
}

export async function removeProviderQr(ownerId: string) {
  const { error } = await supabase.from('provider_payment_qr').delete().eq('owner_id', ownerId);
  if (error) throw error;
}

/**
 * At sign-up the provider may not be signed in yet (email confirmation), so the picked QR cannot be uploaded straight away.
 * It is kept on this device and uploaded the first time that provider is signed in.
 */
export async function keepPendingQr(userId: string, uri: string, mimeType?: string | null) {
  try {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ userId, uri, mimeType: mimeType ?? null }));
  } catch {
    // the provider can add it later from Account > Payment QR
  }
}

/** Uploads the QR kept at sign-up, if it belongs to this provider. Safe to call often. */
export async function uploadPendingQr(userId: string) {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return;
    const pending = JSON.parse(raw) as { userId?: string; uri?: string; mimeType?: string | null };
    if (pending.userId !== userId || !pending.uri) return;
    await saveProviderQr(pending.uri, userId, pending.mimeType);
    await AsyncStorage.removeItem(PENDING_KEY);
  } catch {
    // keep it and try again next time
  }
}
/**
 * Which payment methods a provider accepts (Cash, GCash, Maya, Card). Customers only see these at checkout.
 * Needs supabase/payment-methods.sql: the `provider_payment_methods` table.
 */
export async function fetchAcceptedMethods(ownerId: string): Promise<PaymentMethod[]> {
  const { data, error } = await supabase.from('provider_payment_methods').select('methods').eq('owner_id', ownerId).maybeSingle();
  if (error || !data) return DEFAULT_ACCEPTED_METHODS;
  const saved = ((data as { methods: unknown }).methods as unknown[] | null) ?? [];
  const valid = PAYMENT_METHODS.filter((method) => saved.includes(method));
  return valid.length > 0 ? valid : DEFAULT_ACCEPTED_METHODS;
}

export async function saveAcceptedMethods(ownerId: string, methods: PaymentMethod[]) {
  const { error } = await supabase.from('provider_payment_methods').upsert({ owner_id: ownerId, methods, updated_at: new Date().toISOString() });
  if (error) throw error;
}

const PREFERRED_KEY = 'gigaribo-preferred-payment';

/** The method this customer used last. Only the method's name is kept on the device, never any card or account details. */
export async function getPreferredMethod(): Promise<PaymentMethod | null> {
  try {
    const value = await AsyncStorage.getItem(PREFERRED_KEY);
    return isPaymentMethod(value) ? value : null;
  } catch {
    return null;
  }
}

export async function setPreferredMethod(method: PaymentMethod | null) {
  try {
    if (method) await AsyncStorage.setItem(PREFERRED_KEY, method);
    else await AsyncStorage.removeItem(PREFERRED_KEY);
  } catch {
    // not critical
  }
}