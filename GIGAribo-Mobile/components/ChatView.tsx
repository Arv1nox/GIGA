import { BookingLines } from '@/components/BookingLines';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '@/lib/alert';
import { useColors } from '@/hooks/useColors';
import { useMarketplace } from '@/context/MarketplaceContext';
import { ActionButton, IconButton } from '@/components/MarketplaceUI';
import { EditRequestSheet } from '@/components/EditRequestSheet';
import { ReceiptModal, receiptFromBooking } from '@/components/ReceiptModal';
import { PaymentQrModal } from '@/components/PaymentQrModal';
import { GIGA_COMMISSION_ACCOUNT, receiptNumber, splitCommission } from '@/constants/commission';
import { fetchBooking, type Booking, type BookingStatus } from '@/lib/remoteBookings';
import {
  fetchMessages,
  sendMessage,
  sendProposal,
  subscribeToMessages,
  type ChatMessage,
  type ProposalInput,
} from '@/lib/remoteChat';
import {
  formatCheckoutPrice,
  getService,
  isFlexibleSlot,
  methodUsesQr,
  paymentMethodLabel,
} from '@/constants/marketplace';

type Props = {
  bookingId: string;
  /** Signed-in user's id, used to tell their messages from the other person's. */
  myId: string;
  onClose: () => void;
};

const LIVE = '#2E9E6B';
const WARN = '#F3A64C';

/** Adds new messages and replaces ones that changed (a proposal going from pending to confirmed). */
const mergeMessages = (list: ChatMessage[], incoming: ChatMessage[]) => {
  const byId = new Map(list.map((item) => [item.id, item]));
  let changed = false;
  for (const message of incoming) {
    const old = byId.get(message.id);
    if (!old || old.kind !== message.kind || old.proposal?.state !== message.proposal?.state) changed = true;
    byId.set(message.id, message);
  }
  return changed ? [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : list;
};

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });

const statusText: Record<BookingStatus, string> = {
  new: 'Planning',
  confirmed: 'Accepted',
  completed: 'Completed',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

/** Chat between a customer and a provider about one request. The provider can edit the request and the customer confirms it here. */
export function ChatView({ bookingId, myId, onClose }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { confirmChatRequest, refreshBookings, customServices } = useMarketplace();
  // customServices is read so this screen re-renders when the shared service list refreshes.
  void customServices;
  const [booking, setBooking] = useState<Booking | null | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  // Receipt (job completed), provider QR (customer paying) and Gibo's commission QR (provider paying).
  const [showReceipt, setShowReceipt] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [showCommission, setShowCommission] = useState(false);
  const scroller = useRef<ScrollView>(null);

  const loadBooking = useCallback(() => {
    fetchBooking(bookingId)
      .then(setBooking)
      .catch(() => setBooking((previous) => previous ?? null));
  }, [bookingId]);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchMessages(bookingId)
        .then((rows) => {
          if (active) {
            setMessages((prev) => mergeMessages(prev ?? [], rows));
            setError('');
          }
        })
        .catch(() => {
          if (active) setError('Could not load messages. Check your connection.');
        });
      loadBooking();
    };
    load();
    const stop = subscribeToMessages(bookingId, (message) => {
      setMessages((prev) => mergeMessages(prev ?? [], [message]));
      loadBooking();
    });
    const poll = setInterval(load, 8000); // backup in case live updates are not switched on
    return () => {
      active = false;
      stop();
      clearInterval(poll);
    };
  }, [bookingId, loadBooking]);

  const isProvider = booking ? booking.ownerId === myId : false;
  const service = booking ? getService(booking.serviceId) : undefined;
  const open = booking ? booking.status === 'new' || booking.status === 'confirmed' : false;
  const closed = booking ? !open : false;
  const otherName = booking ? (isProvider ? booking.customerName : booking.providerName) : 'Chat';
  const lastProposal =
    [...(messages ?? [])].reverse().find((item) => item.kind === 'proposal' && item.proposal) ?? null;
  const scheduled = booking ? !isFlexibleSlot(booking.timeSlot) : false;

  async function send(body = text) {
    const value = body.trim();
    if (!value || sending) return;
    setSending(true);
    setError('');
    try {
      await sendMessage(bookingId, value);
      setText('');
      const rows = await fetchMessages(bookingId);
      setMessages((prev) => mergeMessages(prev ?? [], rows));
    } catch {
      setError('Message not sent. Please try again.');
    } finally {
      setSending(false);
    }
  }

  async function sendRequest(input: ProposalInput) {
    await sendProposal(bookingId, input);
    setEditing(false);
    const rows = await fetchMessages(bookingId);
    setMessages((prev) => mergeMessages(prev ?? [], rows));
    loadBooking();
    void refreshBookings();
  }

  async function confirm(message: ChatMessage) {
    if (confirming) return;
    setConfirming(message.id);
    try {
      await confirmChatRequest(bookingId, message.id);
      const rows = await fetchMessages(bookingId);
      setMessages((prev) => mergeMessages(prev ?? [], rows));
      loadBooking();
    } catch (err) {
      Alert.alert('Could not confirm', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setConfirming(null);
    }
  }

  const summaryColor = !booking
    ? colors.mutedForeground
    : booking.status === 'confirmed' || booking.status === 'completed'
      ? LIVE
      : booking.status === 'new'
        ? WARN
        : colors.mutedForeground;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <IconButton icon="chevron-left" accessibilityLabel="Close chat" onPress={onClose} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: '800' }}>
            {otherName}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 11 }}>
            {booking?.serviceTitle ?? ''}
          </Text>
        </View>
        {isProvider && open && (booking?.items?.length ?? 0) < 2 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit request"
            onPress={() => setEditing(true)}
            style={[styles.editBtn, { backgroundColor: colors.navy }]}
          >
            <Feather name="edit-2" size={13} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Edit request</Text>
          </Pressable>
        ) : null}
      </View>

      {booking ? (
        <View style={[styles.summary, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={styles.summaryRow}>
              <Feather name="calendar" size={12} color={colors.mutedForeground} />
              <Text
                numberOfLines={1}
                style={[styles.summaryText, { color: scheduled ? colors.foreground : colors.mutedForeground }]}
              >
                {scheduled
                  ? `${dayLabel(booking.scheduledDate)} · ${booking.timeSlot}`
                  : 'Date and time not set yet'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Feather name="map-pin" size={12} color={colors.mutedForeground} />
              <Text numberOfLines={1} style={[styles.summaryText, { color: colors.foreground }]}>
                {booking.serviceArea || 'Area not given'}
              </Text>
              <Text style={[styles.summaryText, { color: colors.foreground, flex: 0 }]}>
                {formatCheckoutPrice(booking.total)}
              </Text>
            </View>
          </View>
          <View style={[styles.statusPill, { backgroundColor: colors.accent }]}>
            <Text style={{ color: summaryColor, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 }}>
              {statusText[booking.status].toUpperCase()}
            </Text>
          </View>
        </View>
      ) : null}

      {booking && ((booking.status === 'confirmed' && !isProvider) || booking.status === 'completed') ? (
        <View style={styles.actionBar}>
          {booking.status === 'confirmed' && !isProvider && methodUsesQr(booking.paymentMethod) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pay with QR"
              onPress={() => setShowPay(true)}
              style={[styles.actionChip, { backgroundColor: colors.accent }]}
            >
              <Feather name="smartphone" size={13} color={colors.primary} />
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>Pay with QR</Text>
            </Pressable>
          ) : null}
          {booking.status === 'completed' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="View receipt"
              onPress={() => setShowReceipt(true)}
              style={[styles.actionChip, { backgroundColor: colors.accent }]}
            >
              <Feather name="file-text" size={13} color={colors.primary} />
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>View receipt</Text>
            </Pressable>
          ) : null}
          {booking.status === 'completed' && isProvider ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pay commission"
              onPress={() => setShowCommission(true)}
              style={[styles.actionChip, { backgroundColor: colors.accent }]}
            >
              <Feather name="percent" size={13} color={colors.primary} />
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>Pay commission</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <ScrollView
        ref={scroller}
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={styles.list}
      >
        {booking && <BookingLines record={booking} />}
        {messages === null || booking === undefined ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} />
        ) : null}
        {booking === null ? (
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>
            This chat is not available. It may have been removed.
          </Text>
        ) : null}
        {messages?.length === 0 && booking ? (
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>
            {isProvider
              ? 'No messages yet. Say hello, then tap Edit request to send the final date, time and price.'
              : 'No messages yet. Say hello and tell the provider when you would like the job done.'}
          </Text>
        ) : null}
        {messages?.map((message) => {
          const mine = message.senderId === myId;
          if (message.kind === 'proposal' && message.proposal) {
            const proposal = message.proposal;
            const actionable =
              (booking?.items?.length ?? 0) < 2 &&
              !isProvider &&
              proposal.state === 'pending' &&
              open &&
              lastProposal?.id === message.id;
            const stateColor =
              proposal.state === 'confirmed'
                ? LIVE
                : proposal.state === 'replaced'
                  ? colors.mutedForeground
                  : WARN;
            return (
              <View
                key={message.id}
                style={[
                  styles.proposal,
                  {
                    backgroundColor: colors.card,
                    borderColor: proposal.state === 'pending' ? WARN : colors.border,
                    opacity: proposal.state === 'replaced' ? 0.6 : 1,
                  },
                ]}
              >
                <View style={styles.proposalTop}>
                  <Feather name="file-text" size={15} color={colors.primary} />
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800', flex: 1 }}>
                    {isProvider ? 'Request you sent' : 'Request from provider'}
                  </Text>
                  <Text style={{ color: stateColor, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 }}>
                    {proposal.state === 'confirmed'
                      ? 'CONFIRMED'
                      : proposal.state === 'replaced'
                        ? 'REPLACED'
                        : 'WAITING FOR CUSTOMER'}
                  </Text>
                </View>
                <View style={styles.proposalRows}>
                  <View style={styles.summaryRow}>
                    <Feather name="calendar" size={13} color={colors.mutedForeground} />
                    <Text style={[styles.proposalText, { color: colors.foreground }]}>
                      {dayLabel(proposal.date)} · {proposal.slot}
                    </Text>
                  </View>
                  {proposal.area ? (
                    <View style={styles.summaryRow}>
                      <Feather name="map-pin" size={13} color={colors.mutedForeground} />
                      <Text style={[styles.proposalText, { color: colors.foreground }]}>{proposal.area}</Text>
                    </View>
                  ) : null}
                  <View style={styles.summaryRow}>
                    <Feather name="credit-card" size={13} color={colors.mutedForeground} />
                    <Text style={[styles.proposalText, { color: colors.foreground }]}>
                      {formatCheckoutPrice(proposal.total)} ·{' '}
                      {booking ? paymentMethodLabel(booking.paymentMethod) : 'Pay after service'}
                    </Text>
                  </View>
                  {proposal.note ? (
                    <View style={styles.summaryRow}>
                      <Feather name="message-square" size={13} color={colors.mutedForeground} />
                      <Text style={[styles.proposalText, { color: colors.foreground, fontWeight: '500' }]}>
                        {proposal.note}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {actionable ? (
                  <View style={{ gap: 8 }}>
                    <ActionButton
                      label={confirming === message.id ? 'Confirming…' : 'Confirm request'}
                      icon="check"
                      disabled={confirming !== null}
                      onPress={() => {
                        void confirm(message);
                      }}
                    />
                    <ActionButton
                      label="Ask for changes"
                      secondary
                      disabled={confirming !== null}
                      onPress={() => setText((value) => value || 'Can we change ')}
                    />
                  </View>
                ) : null}
                <Text style={{ color: colors.mutedForeground, fontSize: 9, alignSelf: 'flex-end' }}>
                  {new Date(message.createdAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}
                </Text>
              </View>
            );
          }
          return (
            <View
              key={message.id}
              style={[
                styles.bubble,
                mine ? styles.mine : styles.theirs,
                { backgroundColor: mine ? colors.primary : colors.card, borderColor: colors.border },
              ]}
            >
              <Text
                style={{
                  color: mine ? colors.primaryForeground : colors.foreground,
                  fontSize: 14,
                  lineHeight: 20,
                }}
              >
                {message.body}
              </Text>
              <Text
                style={{
                  color: mine ? colors.primaryForeground : colors.mutedForeground,
                  fontSize: 9,
                  opacity: 0.75,
                  marginTop: 3,
                  alignSelf: 'flex-end',
                }}
              >
                {new Date(message.createdAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}
              </Text>
            </View>
          );
        })}
      </ScrollView>

      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>
          {error}
        </Text>
      ) : null}
      {closed ? (
        <Text
          style={[
            styles.closed,
            {
              color: colors.mutedForeground,
              borderTopColor: colors.border,
              paddingBottom: Platform.OS === 'web' ? 14 : insets.bottom + 10,
            },
          ]}
        >
          This booking is {booking ? statusText[booking.status].toLowerCase() : 'closed'}, so the chat is
          read-only.
        </Text>
      ) : (
        <View
          style={[
            styles.composer,
            { borderTopColor: colors.border, paddingBottom: Platform.OS === 'web' ? 12 : insets.bottom + 8 },
          ]}
        >
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type a message"
            placeholderTextColor={colors.mutedForeground}
            multiline
            maxLength={1000}
            style={[
              styles.input,
              { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            onPress={() => {
              void send();
            }}
            disabled={sending || !text.trim()}
            style={[styles.send, { backgroundColor: colors.primary, opacity: sending || !text.trim() ? 0.5 : 1 }]}
          >
            <Feather name="send" size={18} color={colors.primaryForeground} />
          </Pressable>
        </View>
      )}

      {showReceipt && booking ? (
        <ReceiptModal
          receipt={receiptFromBooking(booking, service)}
          viewer={isProvider ? 'provider' : 'customer'}
          onClose={() => setShowReceipt(false)}
          onPayCommission={
            isProvider
              ? () => {
                  setShowReceipt(false);
                  setShowCommission(true);
                }
              : undefined
          }
        />
      ) : null}
      {showPay && booking ? (
        <PaymentQrModal
          mode="pay-provider"
          amount={booking.total}
          payeeName={booking.providerName}
          ownerId={booking.ownerId}
          reference={receiptNumber(booking.id)}
          onClose={() => setShowPay(false)}
        />
      ) : null}
      {showCommission && booking ? (
        <PaymentQrModal
          mode="commission"
          amount={splitCommission(booking.total, receiptFromBooking(booking, service).commissionRate).commission}
          payeeName={GIGA_COMMISSION_ACCOUNT}
          reference={receiptNumber(booking.id)}
          onClose={() => setShowCommission(false)}
        />
      ) : null}
      {editing && booking ? (
        <EditRequestSheet
          booking={booking}
          service={service}
          initial={
            lastProposal?.proposal
              ? {
                  date: lastProposal.proposal.date,
                  slot: lastProposal.proposal.slot,
                  area: lastProposal.proposal.area,
                  total: lastProposal.proposal.total,
                  note: lastProposal.proposal.note,
                }
              : null
          }
          onClose={() => setEditing(false)}
          onSend={sendRequest}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  summaryText: { fontSize: 12, fontWeight: '700', flex: 1 },
  actionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: 16, marginTop: 8 },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusPill: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 5 },
  list: { padding: 16, gap: 8, flexGrow: 1 },
  empty: { textAlign: 'center', marginTop: 30, fontSize: 13, lineHeight: 19 },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9, borderWidth: 1 },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 4 },
  proposal: { borderWidth: 1.5, borderRadius: 18, padding: 14, gap: 12, marginVertical: 4 },
  proposalTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  proposalRows: { gap: 8 },
  proposalText: { fontSize: 13, fontWeight: '700', flex: 1 },
  error: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingBottom: 6 },
  closed: { fontSize: 12, textAlign: 'center', paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    maxHeight: 110,
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 21,
    paddingHorizontal: 15,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 14,
  },
  send: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
