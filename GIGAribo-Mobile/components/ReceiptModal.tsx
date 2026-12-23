import React from 'react';
import { Modal, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { ActionButton } from '@/components/MarketplaceUI';
import {
  formatCheckoutPrice,
  isFlexibleSlot,
  paymentMethodLabel,
  type Service,
  type ServiceRequest,
} from '@/constants/marketplace';
import {
  COMMISSION_GROUP_LABELS,
  formatRate,
  getCommissionGroup,
  getCommissionRate,
  receiptNumber,
  splitCommission,
  type CommissionGroup,
} from '@/constants/commission';
import type { Booking } from '@/lib/remoteBookings';

const LIVE = '#2E9E6B';

/** Everything a receipt shows. Both the customer's copy and the provider's copy are built from this. */
export type ReceiptData = {
  items?: Booking['items'];
  bookingId: string;
  serviceTitle: string;
  providerName: string;
  customerName: string;
  /** YYYY-MM-DD, or empty if no date was ever agreed. */
  serviceDate: string;
  timeSlot: string;
  area: string;
  total: number;
  paymentMethod: string;
  commissionGroup: CommissionGroup;
  commissionRate: number;
};

type ServiceLike = Pick<Service, 'category' | 'title' | 'subtitle'>;

/** The provider's side: built from a booking in the shared database. */
export function receiptFromBooking(booking: Booking, service?: Service): ReceiptData {
  const like: ServiceLike = booking.items?.[0] ?? {
    category: service?.category ?? '',
    title: booking.serviceTitle,
    subtitle: service?.subtitle ?? '',
  };
  return {
    items: booking.items,
    bookingId: booking.id,
    serviceTitle: booking.serviceTitle,
    providerName: booking.providerName,
    customerName: booking.customerName,
    serviceDate: booking.scheduledDate.slice(0, 10),
    timeSlot: booking.timeSlot,
    area: booking.serviceArea,
    total: booking.total,
    paymentMethod: paymentMethodLabel(booking.paymentMethod),
    commissionGroup: getCommissionGroup(like),
    commissionRate: receiptRate(booking.items, like),
  };
}

/** The customer's side: built from the request saved on their phone. */
export function receiptFromRequest(request: ServiceRequest, service: Service, customerName: string): ReceiptData {
  return {
    items: request.items,
    bookingId: request.id,
    serviceTitle: service.title,
    providerName: service.provider,
    customerName: request.customerName || customerName,
    serviceDate: request.checkout?.scheduledDate.slice(0, 10) ?? '',
    timeSlot: request.checkout?.timeSlot ?? '',
    area: request.serviceArea ?? service.area,
    total: request.checkout?.total ?? service.price,
    paymentMethod: paymentMethodLabel(request.checkout?.paymentMethod ?? 'Pay after service'),
    commissionGroup: getCommissionGroup(service),
    commissionRate: receiptRate(request.items, service),
  };
}

function receiptRate(items: Booking['items'], fallback: ServiceLike) {
  if (!items?.length) return getCommissionRate(fallback);
  const total = items.reduce((sum, s) => sum + s.price, 0);
  return total ? items.reduce((sum, s) => sum + s.price * getCommissionRate(s), 0) / total : 0;
}

function formatLongDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
}

function whenText(receipt: ReceiptData) {
  const day = receipt.serviceDate ? formatLongDate(receipt.serviceDate) : '';
  const time = receipt.timeSlot && !isFlexibleSlot(receipt.timeSlot) ? receipt.timeSlot : '';
  return [day, time].filter(Boolean).join(' · ') || 'Date not set';
}

/** Plain-text copy of the receipt, for sharing by message or email. */
function receiptText(receipt: ReceiptData, viewer: 'customer' | 'provider') {
  const split = splitCommission(receipt.total, receipt.commissionRate);
  const lines = [
    'Gibo receipt',
    `Receipt no.: ${receiptNumber(receipt.bookingId)}`,
    `Service: ${receipt.serviceTitle}`,
    ...(receipt.items ?? []).map((item) => item.title + ' · listed ' + formatCheckoutPrice(item.price)),
    `Provider: ${receipt.providerName}`,
    `Customer: ${receipt.customerName}`,
    `Date: ${whenText(receipt)}`,
    receipt.area ? `Area: ${receipt.area}` : '',
    `Payment: ${receipt.paymentMethod}`,
    `Total: ${formatCheckoutPrice(split.total)}`,
  ];
  if (viewer === 'provider') {
    lines.push(
      `Gibo commission (${formatRate(receipt.commissionRate)}): ${formatCheckoutPrice(split.commission)}`,
    );
    lines.push(`You receive: ${formatCheckoutPrice(split.providerNet)}`);
  }
  return lines.filter(Boolean).join('\n');
}

type Props = {
  receipt: ReceiptData;
  /** The customer sees the job total. The provider also sees Gibo's commission and what they keep. */
  viewer: 'customer' | 'provider';
  onClose: () => void;
  /** Provider only: opens the QR for sending the commission. */
  onPayCommission?: () => void;
};

/** The receipt for a completed job. */
export function ReceiptModal({ receipt, viewer, onClose, onPayCommission }: Props) {
  const colors = useColors();
  const split = splitCommission(receipt.total, receipt.commissionRate);
  const provider = viewer === 'provider';

  async function share() {
    try {
      await Share.share({ message: receiptText(receipt, viewer) });
    } catch {
      // sharing is not available here (for example some browsers); nothing else to do
    }
  }

  const rows: { label: string; value: string }[] = [
    { label: 'Service', value: receipt.serviceTitle },
    ...(receipt.items ?? []).map((item) => ({
      label: item.position + '. ' + item.title,
      value: 'Listed ' + formatCheckoutPrice(item.price),
    })),
    { label: 'Provider', value: receipt.providerName },
    { label: 'Customer', value: receipt.customerName },
    { label: 'Date', value: whenText(receipt) },
    ...(receipt.area ? [{ label: 'Area', value: receipt.area }] : []),
    { label: 'Payment', value: receipt.paymentMethod },
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.modalScrim }]}>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View style={styles.top}>
              <View style={[styles.icon, { backgroundColor: colors.accent }]}>
                <Feather name="file-text" size={20} color={colors.primary} />
              </View>
              <Text style={[styles.brand, { color: colors.foreground }]}>Gibo</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: '700' }}>
                {provider ? 'Provider receipt' : 'Customer receipt'}
              </Text>
              <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                <Feather name="check-circle" size={12} color={LIVE} />
                <Text style={{ color: LIVE, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 }}>
                  JOB COMPLETED
                </Text>
              </View>
              <Text style={{ color: colors.mutedForeground, fontSize: 11, fontWeight: '700' }}>
                Receipt no. {receiptNumber(receipt.bookingId)}
              </Text>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={{ gap: 10 }}>
              {rows.map((row) => (
                <View key={row.label} style={styles.row}>
                  <Text style={[styles.label, { color: colors.mutedForeground }]}>{row.label}</Text>
                  <Text style={[styles.value, { color: colors.foreground }]}>{row.value}</Text>
                </View>
              ))}
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={{ gap: 10 }}>
              <View style={styles.row}>
                <Text style={[styles.label, { color: colors.mutedForeground }]}>Job total</Text>
                <Text style={[styles.value, { color: colors.foreground }]}>
                  {formatCheckoutPrice(split.total)}
                </Text>
              </View>
              {provider ? (
                <>
                  <View style={styles.row}>
                    <Text style={[styles.label, { color: colors.mutedForeground }]}>
                      Gibo commission ·{' '}
                      {(receipt.items?.length ?? 0) > 1
                        ? 'Blended rate'
                        : COMMISSION_GROUP_LABELS[receipt.commissionGroup]}{' '}
                      ({formatRate(receipt.commissionRate)})
                    </Text>
                    <Text style={[styles.value, { color: colors.destructive }]}>
                      - {formatCheckoutPrice(split.commission)}
                    </Text>
                  </View>
                  <View style={[styles.totalBox, { backgroundColor: colors.accent }]}>
                    <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800' }}>You receive</Text>
                    <Text style={{ color: colors.primary, fontSize: 20, fontWeight: '800' }}>
                      {formatCheckoutPrice(split.providerNet)}
                    </Text>
                  </View>
                </>
              ) : (
                <View style={[styles.totalBox, { backgroundColor: colors.accent }]}>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800' }}>Total</Text>
                  <Text style={{ color: colors.primary, fontSize: 20, fontWeight: '800' }}>
                    {formatCheckoutPrice(split.total)}
                  </Text>
                </View>
              )}
            </View>

            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {provider
                ? `Please send the ${formatCheckoutPrice(split.commission)} commission to Gibo. Use the receipt number as the reference.`
                : 'Payment goes straight to the provider. Gibo does not hold your money. Thank you for using Gibo!'}
            </Text>

            <View style={{ gap: 9, alignSelf: 'stretch' }}>
              {provider && onPayCommission && split.commission > 0 ? (
                <ActionButton label="Pay commission with QR" icon="percent" onPress={onPayCommission} />
              ) : null}
              <ActionButton
                label="Share receipt"
                icon="share-2"
                secondary
                onPress={() => {
                  void share();
                }}
              />
              <ActionButton label="Close" secondary onPress={onClose} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  card: { borderRadius: 22, width: '100%', maxWidth: 440, maxHeight: '92%', alignSelf: 'center' },
  content: { padding: 22, gap: 16 },
  top: { alignItems: 'center', gap: 6 },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 2,
  },
  divider: { height: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14 },
  label: { fontSize: 12, fontWeight: '600', flex: 1 },
  value: { fontSize: 12, fontWeight: '800', flex: 1.2, textAlign: 'right' },
  totalBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  note: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
});
