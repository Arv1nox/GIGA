import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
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
import { useColors } from '@/hooks/useColors';
import { ActionButton, IconButton } from '@/components/MarketplaceUI';
import { Calendar, dayId } from '@/components/RequestCheckout';
import { fetchTakenSlots, type Booking } from '@/lib/remoteBookings';
import type { ProposalInput } from '@/lib/remoteChat';
import {
  manilaNow,
  formatCheckoutPrice,
  getServiceSlots,
  getWorkingDays,
  isFlexibleSlot,
  isSlotPast,
  type Service,
} from '@/constants/marketplace';

type Props = {
  booking: Booking;
  service: Service | undefined;
  /** Starting values: the last request the provider sent, if any. */
  initial?: ProposalInput | null;
  onClose: () => void;
  /** Sends the finished request into the chat. Throws an Error with a message that is safe to show. */
  onSend: (input: ProposalInput) => Promise<void>;
};

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });

/** Provider's editor for the whole request: date, time, area, price and a note. "Send to customer" posts it in the chat. */
export function EditRequestSheet({ booking, service, initial, onClose, onSend }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const hasSchedule = !isFlexibleSlot(booking.timeSlot);
  const flexible = service?.flexible === true;
  const areas = useMemo(() => {
    const list = service?.serviceAreas?.length ? service.serviceAreas : [booking.serviceArea].filter(Boolean);
    return booking.serviceArea && !list.includes(booking.serviceArea) ? [booking.serviceArea, ...list] : list;
  }, [service, booking.serviceArea]);

  const [date, setDate] = useState<string | null>(initial?.date ?? (hasSchedule ? booking.scheduledDate : null));
  const [time, setTime] = useState<string | null>(initial?.slot ?? (hasSchedule ? booking.timeSlot : null));
  const [customTime, setCustomTime] = useState('');
  const [area, setArea] = useState(initial?.area || booking.serviceArea || areas[0] || '');
  const [price, setPrice] = useState(String(initial?.total ?? booking.total));
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [taken, setTaken] = useState<Set<string>>(new Set());

  // Times other bookings already hold are reserved. This booking's own current time stays available.
  useEffect(() => {
    let active = true;
    void fetchTakenSlots(booking.ownerId)
      .then((rows) => {
        if (!active) return;
        setTaken(
          new Set(
            rows
              .filter(
                (row) => !(hasSchedule && row.date === booking.scheduledDate && row.slot === booking.timeSlot),
              )
              .map((row) => `${row.date}|${row.slot}`),
          ),
        );
      })
      .catch(() => {
        if (active) setError('Could not check availability. Reopen to retry.');
      });
    return () => {
      active = false;
    };
  }, [booking.ownerId, booking.scheduledDate, booking.timeSlot, hasSchedule]);

  const range = useMemo(() => {
    const idFor = (offset: number) => {
      const day = manilaNow();
      day.setHours(12, 0, 0, 0);
      day.setDate(day.getDate() + offset);
      return dayId(day.getFullYear(), day.getMonth(), day.getDate());
    };
    return { min: idFor(0), max: idFor(90) };
  }, []);
  const slots = useMemo(() => getServiceSlots(service), [service]);
  const openDays = getWorkingDays(service);
  const isTaken = (day: string, slot: string) => taken.has(`${day}|${slot}`);
  const isSlotUnavailable = (day: string, slot: string) => isTaken(day, slot) || isSlotPast(day, slot);
  // Commission (flexible) providers have no fixed hours, so no day is closed for them.
  const isFullDay = (day: string) =>
    (!flexible && !openDays.includes(new Date(`${day}T12:00:00`).getDay())) ||
    (!flexible && slots.every((slot) => isSlotUnavailable(day, slot)));

  const chosenTime = customTime.trim() || time;
  const amount = Number(price.replace(/[^0-9.]/g, ''));

  async function send() {
    if (busy) return;
    if (!date) return setError('Pick the date.');
    if (!chosenTime) return setError('Pick the time.');
    if (!Number.isFinite(amount) || amount <= 0) return setError('Enter the final price.');
    if (isTaken(date, chosenTime)) return setError('That time is already reserved. Pick another time.');
    if (isSlotPast(date, chosenTime)) return setError('That time has already passed. Pick an upcoming time.');
    setBusy(true);
    setError('');
    try {
      await onSend({ date, slot: chosenTime, area, total: Math.round(amount), note: note.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the request. Please try again.');
      setBusy(false);
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      onRequestClose={busy ? undefined : onClose}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <Pressable
          accessibilityLabel="Close"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.modalScrim }]}
          onPress={busy ? undefined : onClose}
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.card, paddingBottom: Platform.OS === 'web' ? 24 : insets.bottom + 14 },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.foreground }]}>Edit request</Text>
            <IconButton icon="x" accessibilityLabel="Close" onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            <Text style={{ color: colors.mutedForeground, fontSize: 12, lineHeight: 17 }}>
              Set the final details for {booking.customerName}. When you send it, it appears in the chat and the
              customer confirms it.
            </Text>

            <Text style={[styles.label, { color: colors.mutedForeground }]}>DATE</Text>
            <Calendar
              selected={date}
              min={range.min}
              max={range.max}
              isFull={isFullDay}
              onSelect={(id) => {
                setDate(id);
                if (time && isSlotUnavailable(id, time)) setTime(null);
                setError('');
              }}
            />

            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              {date ? `TIME ON ${dayLabel(date).toUpperCase()}` : 'PICK A DATE TO SEE TIMES'}
            </Text>
            <View style={styles.slots}>
              {slots.map((slot) => {
                const reserved = date ? isTaken(date, slot) : false;
                const passed = date ? !reserved && isSlotPast(date, slot) : false;
                const chosen = !customTime.trim() && time === slot;
                const disabled = !date || reserved || passed;
                return (
                  <Pressable
                    key={slot}
                    accessibilityRole="button"
                    accessibilityState={{ selected: chosen, disabled }}
                    disabled={disabled}
                    onPress={() => {
                      setTime(slot);
                      setCustomTime('');
                      setError('');
                    }}
                    style={[
                      styles.slot,
                      {
                        backgroundColor: chosen ? colors.accent : colors.card,
                        borderColor: chosen ? colors.primary : colors.border,
                        opacity: disabled ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: chosen ? colors.primary : colors.foreground,
                        fontSize: 13,
                        fontWeight: '700',
                        textDecorationLine: reserved || passed ? 'line-through' : 'none',
                      }}
                    >
                      {slot}
                    </Text>
                    <Text
                      style={{
                        color: reserved
                          ? colors.destructive
                          : passed
                            ? colors.mutedForeground
                            : chosen
                              ? colors.primary
                              : colors.mutedForeground,
                        fontSize: 10,
                        fontWeight: '800',
                      }}
                    >
                      {reserved ? 'Reserved' : passed ? 'Passed' : chosen ? 'Selected' : 'Open'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {flexible ? (
              <TextInput
                value={customTime}
                onChangeText={(value) => {
                  setCustomTime(value);
                  setError('');
                }}
                placeholder="Or type another time, e.g. 3:30 PM"
                placeholderTextColor={colors.mutedForeground}
                maxLength={30}
                style={[
                  styles.input,
                  { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border },
                ]}
              />
            ) : null}

            {areas.length > 0 ? (
              <>
                <Text style={[styles.label, { color: colors.mutedForeground }]}>SERVICE AREA</Text>
                <View style={styles.chips}>
                  {areas.map((item) => {
                    const selected = area === item;
                    return (
                      <Pressable
                        key={item}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setArea(item)}
                        style={[styles.chip, { backgroundColor: selected ? colors.navy : colors.accent }]}
                      >
                        <Feather name="map-pin" size={11} color={selected ? '#FFFFFF' : colors.primary} />
                        <Text
                          style={{
                            color: selected ? '#FFFFFF' : colors.foreground,
                            fontSize: 11,
                            fontWeight: '600',
                          }}
                        >
                          {item}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Text style={[styles.label, { color: colors.mutedForeground }]}>FINAL PRICE (₱, WHOLE PESOS)</Text>
            <TextInput
              value={price}
              onChangeText={(value) => {
                setPrice(value);
                setError('');
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.mutedForeground}
              maxLength={10}
              style={[
                styles.input,
                { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border },
              ]}
            />
            <Text style={[styles.label, { color: colors.mutedForeground }]}>NOTE FOR THE CUSTOMER (OPTIONAL)</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="What is included, what to prepare…"
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={500}
              style={[
                styles.input,
                styles.multiline,
                { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border },
              ]}
            />
            {error ? (
              <Text
                accessibilityRole="alert"
                style={{ color: colors.destructive, fontSize: 12, fontWeight: '600' }}
              >
                {error}
              </Text>
            ) : null}
          </ScrollView>
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <View style={styles.totalLine}>
              <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '800' }}>Total</Text>
              <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '800' }}>
                {formatCheckoutPrice(Number.isFinite(amount) ? amount : 0)}
              </Text>
            </View>
            <ActionButton
              label={busy ? 'Sending…' : 'Send to customer'}
              icon="send"
              disabled={busy}
              onPress={() => {
                void send();
              }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    overflow: 'hidden',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: {
    height: 58,
    paddingLeft: 21,
    paddingRight: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 18, fontWeight: '800' },
  content: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12, gap: 10 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 6 },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: {
    width: '31.5%',
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 10, borderTopWidth: 1 },
  totalLine: { flexDirection: 'row', justifyContent: 'space-between' },
});
