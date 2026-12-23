import { isPaymentMethod, type ServiceRequest, type BookingItem, type Service } from '@/constants/marketplace';
import { supabase } from '@/lib/supabase';

export type BookingStatus = 'new' | 'confirmed' | 'completed' | 'declined' | 'cancelled';

/** A customer's booking of a provider's service (a row in the Supabase `bookings` table, see supabase/bookings.sql). */
export type Booking = {
  items?: BookingItem[];
  notes?: string;
  id: string;
  serviceId: string;
  serviceTitle: string;
  providerName: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  serviceArea: string;
  scheduledDate: string;
  timeSlot: string;
  paymentMethod: string;
  promoCode: string | null;
  total: number;
  status: BookingStatus;
  /** True once the provider has opened their bookings list since this booking arrived. */
  seen: boolean;
  createdAt: string;
};

type BookingRow = {
  booking_items?: BookingItem[];
  notes?: string;
  id: string;
  service_id: string;
  service_title: string;
  provider_name: string;
  owner_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  service_area: string;
  scheduled_date: string;
  time_slot: string;
  payment_method: string;
  promo_code: string | null;
  total: number;
  status: BookingStatus;
  provider_seen: boolean;
  created_at: string;
};

function rowToBooking(row: BookingRow): Booking {
  return {
    items: row.booking_items?.slice().sort((a, b) => a.position - b.position),
    notes: row.notes,
    id: row.id,
    serviceId: row.service_id,
    serviceTitle: row.service_title,
    providerName: row.provider_name,
    ownerId: row.owner_id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    serviceArea: row.service_area,
    scheduledDate: row.scheduled_date,
    timeSlot: row.time_slot,
    paymentMethod: row.payment_method,
    promoCode: row.promo_code,
    total: Number(row.total),
    status: row.status,
    seen: row.provider_seen,
    createdAt: row.created_at,
  };
}

export function asRequest(b: Booking): ServiceRequest {
  return {
    id: b.id,
    serviceId: b.serviceId,
    serviceArea: b.serviceArea,
    createdAt: b.createdAt,
    customerName: b.customerName,
    customerPhone: b.customerPhone,
    ownerId: b.ownerId,
    providerName: b.providerName,
    items: b.items,
    notes: b.notes,
    serviceTitle: b.serviceTitle,
    providerNotified: true,
    providerStatus: b.status,
    status: b.status === 'cancelled' ? 'Cancelled' : 'Placed',
    checkout: {
      scheduledDate: b.scheduledDate,
      timeSlot: b.timeSlot,
      total: b.total,
      paymentMethod: isPaymentMethod(b.paymentMethod) ? b.paymentMethod : 'Pay after service',
    },
  };
}

export async function insertRemoteBooking(
  booking: Pick<
    Booking,
    | 'id'
    | 'ownerId'
    | 'customerName'
    | 'customerPhone'
    | 'serviceArea'
    | 'scheduledDate'
    | 'timeSlot'
    | 'paymentMethod'
    | 'notes'
  >,
  items: Service[],
) {
  const { data, error } = await supabase.rpc('place_gibo_booking', {
    p_id: booking.id,
    p_owner: booking.ownerId,
    p_items: items.map(({ id, title, price }) => ({ id, title, price })),
    p_address: booking.serviceArea,
    p_date: booking.scheduledDate,
    p_slot: booking.timeSlot,
    p_method: booking.paymentMethod,
    p_name: booking.customerName,
    p_phone: booking.customerPhone,
    p_notes: booking.notes?.trim() || '',
  });
  if (error?.code === '23505' || error?.message === 'Invalid schedule')
    throw new Error('That time is unavailable. Please choose a different date or time.');
  if (error?.message === 'Listing changed' || error?.message === 'Outside coverage')
    throw new Error('A price, listing or service area changed. Close checkout and refresh the services.');
  if (error?.message === 'Address changed')
    throw new Error('Your saved address changed. Reopen the app to check it.');
  if (error?.message === 'Payment method changed')
    throw new Error('The payment options changed. Please reopen checkout.');
  if (error?.message === 'Open chat exists' || error?.message === 'Request already used')
    throw new Error('Check Requests for the existing booking before continuing.');
  if (error?.code === 'PGRST202') throw new Error('Booking setup is not complete. Please contact support.');
  if (error || !data?.id || data.booking_items?.length !== items.length)
    throw new Error('Could not verify your booking. Check Requests or retry with the same details.');
  return asRequest(rowToBooking(data));
}

/** Date and time slots a provider already has booked (and not declined or cancelled). */
export async function fetchTakenSlots(ownerId: string): Promise<{ date: string; slot: string }[]> {
  const { data, error } = await supabase.rpc('gibo_slots', { p_owner: ownerId });
  if (error) throw error;
  return ((data ?? []) as { scheduled_date: string; time_slot: string }[]).map((row) => ({
    date: String(row.scheduled_date).slice(0, 10),
    slot: row.time_slot,
  }));
}

/** Bookings for the signed-in provider's services, newest first. */
export async function fetchProviderBookings(ownerId: string): Promise<Booking[]> {
  const { data, error } = await supabase
    .from('bookings')
    .select('*, booking_items(*)')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as BookingRow[]).map(rowToBooking);
}

export async function setRemoteBookingStatus(id: string, status: BookingStatus) {
  const { error } = await supabase.from('bookings').update({ status }).eq('id', id).select('id').single();
  if (error?.code === '23505') throw new Error('SLOT_TAKEN');
  if (error) throw error;
}

export async function markRemoteBookingsSeen(ids: string[]) {
  if (ids.length === 0) return;
  const { error } = await supabase.from('bookings').update({ provider_seen: true }).in('id', ids);
  if (error) throw error;
}

/** Full bookings for the signed-in customer, newest first, so bookings stay synced across devices. */
export async function fetchCustomerBookings(customerId: string): Promise<Booking[]> {
  const { data, error } = await supabase
    .from('bookings')
    .select('*, booking_items(*)')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as BookingRow[]).map((row) => ({
    ...rowToBooking(row),
    scheduledDate: String(row.scheduled_date).slice(0, 10),
    total: Number(row.total),
  }));
}

/** What the customer's phone keeps in step with the shared booking: the provider's answer plus the agreed date, time, area and price. */
export type CustomerBookingState = {
  id: string;
  status: BookingStatus;
  scheduledDate: string;
  timeSlot: string;
  serviceArea: string;
  total: number;
};

/** The signed-in customer's own bookings, with the provider's current answer and the agreed details. */
export async function fetchCustomerBookingStatuses(customerId: string): Promise<CustomerBookingState[]> {
  const list = await fetchCustomerBookings(customerId);
  return list.map((row) => ({
    id: row.id,
    status: row.status,
    scheduledDate: row.scheduledDate,
    timeSlot: row.timeSlot,
    serviceArea: row.serviceArea,
    total: row.total,
  }));
}

/** One booking, for its chat screen. Both the customer and the provider can read it. Null if it does not exist or is not theirs. */
export async function fetchBooking(id: string): Promise<Booking | null> {
  const { data, error } = await supabase.from('bookings').select('*, booking_items(*)').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? rowToBooking(data as BookingRow) : null;
}

/** Calls `onChange` whenever one of this customer's bookings is created or updated. */
export function subscribeToCustomerBookings(customerId: string, onChange: () => void) {
  const channel = supabase
    .channel(`my-bookings-${customerId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'bookings', filter: `customer_id=eq.${customerId}` },
      onChange,
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}

/** Lets a customer cancel their own booking. */
export async function cancelRemoteBooking(id: string) {
  const { error } = await supabase.rpc('gibo_cancel', { booking_id: id });
  if (error) throw error;
}

/** Calls `onChange` whenever a booking for this provider is added or changed. Returns a function that stops listening. */
export function subscribeToProviderBookings(ownerId: string, onChange: () => void) {
  const channel = supabase
    .channel(`bookings-${ownerId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'bookings', filter: `owner_id=eq.${ownerId}` },
      onChange,
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}
