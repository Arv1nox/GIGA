import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/context/AuthContext';
import { ActionButton } from '@/components/MarketplaceUI';
import { SectionCard, SettingsPage, StatusText } from '@/components/SettingsPage';
import { COMMISSION_GROUP_LABELS, COMMISSION_RATES, formatRate, type CommissionGroup } from '@/constants/commission';
import { fetchProviderQr, removeProviderQr, saveProviderQr, uploadPendingQr } from '@/lib/remotePayments';

type Status = { kind: 'error' | 'success'; message: string } | null;

/** Provider: add, change or remove the QR customers scan to pay you, and see GIGAribo's commission rates. */
export default function PaymentQrScreen() {
  const colors = useColors();
  const { session, isProvider, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    if (!userId || !isProvider) {
      setLoading(false);
      return;
    }
    let active = true;
    // A QR picked during sign-up that could not be uploaded yet goes up now.
    uploadPendingQr(userId)
      .then(() => fetchProviderQr(userId))
      .then((url) => { if (active) setQrUrl(url); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, isProvider]);

  if (!authLoading && (!session || !isProvider)) {
    return (
      <SettingsPage title="Payment QR">
        <SectionCard>
          <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>
            Payment QR codes are for provider accounts. Sign in with a provider account to add yours.
          </Text>
          <ActionButton label="Sign in" icon="log-in" onPress={() => router.push({ pathname: '/login', params: { redirect: '/settings/payment-qr' } })} />
        </SectionCard>
      </SettingsPage>
    );
  }

  async function pickQr() {
    if (!userId || busy) return;
    setStatus(null);
    let picked: ImagePicker.ImagePickerAsset | undefined;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
      if (result.canceled || !result.assets[0]) return;
      picked = result.assets[0];
    } catch {
      setStatus({ kind: 'error', message: 'Could not open your photos. Allow photo access in your settings and try again.' });
      return;
    }
    setBusy(true);
    try {
      const url = await saveProviderQr(picked.uri, userId, picked.mimeType);
      setQrUrl(url);
      setStatus({ kind: 'success', message: 'Saved. Customers will now see this QR when they pay you.' });
    } catch {
      setStatus({ kind: 'error', message: 'Could not save your QR. Check your connection, and that supabase/payment-qr.sql has been run, then try again.' });
    } finally {
      setBusy(false);
    }
  }

  async function removeQr() {
    if (!userId || busy) return;
    setStatus(null);
    setBusy(true);
    try {
      await removeProviderQr(userId);
      setQrUrl(null);
      setStatus({ kind: 'success', message: 'Your QR was removed. Customers will be told to ask you how to pay.' });
    } catch {
      setStatus({ kind: 'error', message: 'Could not remove your QR. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  const groups = Object.keys(COMMISSION_RATES) as CommissionGroup[];

  return (
    <SettingsPage title="Payment QR">
      <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>
        Upload the QR code of the e-wallet or bank account where you want to be paid. Customers scan it, and the payment goes straight to you.
      </Text>

      <SectionCard>
        <Text style={[styles.heading, { color: colors.foreground }]}>Your payment QR</Text>
        <View style={[styles.qrBox, { borderColor: colors.border }]}>
          {loading ? (
            <ActivityIndicator color={colors.primary} />
          ) : qrUrl ? (
            <Image source={{ uri: qrUrl }} style={styles.qr} resizeMode="contain" accessibilityLabel="Your payment QR code" />
          ) : (
            <View style={styles.empty}>
              <Feather name="grid" size={26} color="#5B667F" />
              <Text style={styles.emptyText}>No QR added yet</Text>
            </View>
          )}
        </View>
        <ActionButton label={busy ? 'Saving…' : qrUrl ? 'Change QR' : 'Upload QR'} icon="upload" disabled={busy || loading} onPress={() => { void pickQr(); }} />
        {qrUrl ? <ActionButton label="Remove QR" secondary icon="trash-2" disabled={busy} onPress={() => { void removeQr(); }} /> : null}
        <StatusText kind={status?.kind ?? 'success'} message={status?.message ?? ''} />
      </SectionCard>

      <SectionCard>
        <Text style={[styles.heading, { color: colors.foreground }]}>GIGAribo commission</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 12, lineHeight: 18 }}>
          After a job is completed, you send GIGAribo a percentage of the job total. The rate depends on the type of service, and your receipt shows the exact amount.
        </Text>
        <View style={{ gap: 9 }}>
          {groups.map((group, index) => (
            <View key={group} style={[styles.rateRow, index < groups.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 9 }]}>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '600', flex: 1 }}>{COMMISSION_GROUP_LABELS[group]}</Text>
              <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '800' }}>{formatRate(COMMISSION_RATES[group])}</Text>
            </View>
          ))}
        </View>
      </SectionCard>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 14, fontWeight: '800' },
  // White so the QR stays scannable in dark mode.
  qrBox: { width: 220, height: 220, alignSelf: 'center', borderWidth: 1, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  qr: { width: 208, height: 208 },
  empty: { alignItems: 'center', gap: 8 },
  emptyText: { color: '#5B667F', fontSize: 12, fontWeight: '700' },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});