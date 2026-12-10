import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { ActionButton } from '@/components/MarketplaceUI';
import { formatCheckoutPrice } from '@/constants/marketplace';
import { GIGA_COMMISSION_QR_URL } from '@/constants/commission';
import { fetchProviderQr } from '@/lib/remotePayments';

type Props = {
  /** pay-provider: a customer scans the provider's own QR. commission: a provider scans GIGAribo's QR to send the commission. */
  mode: 'pay-provider' | 'commission';
  amount: number;
  /** Who gets the money: the provider's business name, or GIGAribo's account name. */
  payeeName: string;
  /** pay-provider only: the provider whose QR is shown. */
  ownerId?: string;
  /** Shown under the amount, e.g. the receipt number. */
  reference?: string;
  onClose: () => void;
};

/** A pop-up with a QR code to scan, the amount to pay and who it goes to. */
export function PaymentQrModal({ mode, amount, payeeName, ownerId, reference, onClose }: Props) {
  const colors = useColors();
  const commission = mode === 'commission';
  const [qrUrl, setQrUrl] = useState<string | null>(commission ? GIGA_COMMISSION_QR_URL || null : null);
  const [loading, setLoading] = useState(!commission);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    if (commission) return;
    let active = true;
    if (!ownerId) {
      setLoading(false);
      return;
    }
    fetchProviderQr(ownerId)
      .then((url) => { if (active) setQrUrl(url); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [commission, ownerId]);

  const missingText = commission
    ? "GIGAribo's commission QR is not set up in the app yet. Please contact GIGAribo to send your commission."
    : `${payeeName} has not added a payment QR yet. Ask them in the chat how to pay, or pay them directly after the service.`;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.modalScrim }]}>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View style={[styles.icon, { backgroundColor: colors.accent }]}>
              <Feather name={commission ? 'percent' : 'smartphone'} size={20} color={colors.primary} />
            </View>
            <Text style={[styles.title, { color: colors.foreground }]}>{commission ? 'Send GIGAribo commission' : `Pay ${payeeName}`}</Text>
            <Text style={[styles.amount, { color: colors.primary }]}>{formatCheckoutPrice(amount)}</Text>
            {reference ? <Text style={{ color: colors.mutedForeground, fontSize: 11, fontWeight: '700' }}>Ref. {reference}</Text> : null}

            <View style={[styles.qrBox, { borderColor: colors.border }]}>
              {loading ? (
                <ActivityIndicator color={colors.primary} />
              ) : qrUrl && !imageFailed ? (
                // The QR sits on white so every e-wallet app can scan it, even in dark mode.
                <Image source={{ uri: qrUrl }} style={styles.qr} resizeMode="contain" accessibilityLabel={commission ? 'GIGAribo commission QR code' : `${payeeName} payment QR code`} onError={() => setImageFailed(true)} />
              ) : (
                <View style={styles.missing}>
                  <Feather name="alert-circle" size={22} color="#5B667F" />
                  <Text style={styles.missingText}>{imageFailed ? 'The QR image could not be loaded. Check your connection and try again.' : missingText}</Text>
                </View>
              )}
            </View>

            {qrUrl && !imageFailed ? (
              <Text style={[styles.hint, { color: colors.mutedForeground }]}>
                {commission
                  ? `Open your e-wallet or banking app, scan this QR and send exactly ${formatCheckoutPrice(amount)} to ${payeeName}. Put the reference in the note.`
                  : `Open your e-wallet or banking app and scan this QR, or take a screenshot and upload it there. Send ${formatCheckoutPrice(amount)} straight to ${payeeName}. GIGAribo does not hold the money.`}
              </Text>
            ) : null}

            <ActionButton label="Done" onPress={onClose} style={{ alignSelf: 'stretch' }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 23 },
  card: { borderRadius: 22, width: '100%', maxWidth: 420, maxHeight: '90%', alignSelf: 'center' },
  content: { padding: 22, alignItems: 'center', gap: 11 },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  amount: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  qrBox: { width: 250, height: 250, borderWidth: 1, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginVertical: 4 },
  qr: { width: 238, height: 238 },
  missing: { alignItems: 'center', gap: 8, padding: 16 },
  missingText: { color: '#5B667F', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  hint: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
});