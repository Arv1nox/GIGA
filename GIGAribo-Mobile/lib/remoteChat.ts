import { supabase } from '@/lib/supabase';

/** The finished request a provider sends into the chat for the customer to confirm. */
export type ProposalPayload = {
  /** YYYY-MM-DD */
  date: string;
  slot: string;
  area: string;
  total: number;
  note: string;
  /** pending: waiting for the customer. confirmed: the customer agreed. replaced: the provider sent a newer one. */
  state: 'pending' | 'confirmed' | 'replaced';
};

export type ChatMessage = {
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
  kind: 'text' | 'proposal';
  proposal: ProposalPayload | null;
};

type Row = { id: string; sender_id: string; body: string; created_at: string; kind?: string | null; payload?: Partial<ProposalPayload> | null };

const toMessage = (row: Row): ChatMessage => {
  const isProposal = row.kind === 'proposal' && row.payload != null;
  return {
    id: row.id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: row.created_at,
    kind: isProposal ? 'proposal' : 'text',
    proposal: isProposal
      ? {
          date: String(row.payload?.date ?? '').slice(0, 10),
          slot: String(row.payload?.slot ?? ''),
          area: String(row.payload?.area ?? ''),
          total: Number(row.payload?.total ?? 0),
          note: String(row.payload?.note ?? ''),
          state: row.payload?.state === 'confirmed' || row.payload?.state === 'replaced' ? row.payload.state : 'pending',
        }
      : null,
  };
};

/** Postgres "undefined column": the proposal migration (supabase/chat-requests.sql) has not been run yet. */
const missingColumn = (error: { code?: string } | null) => error?.code === '42703' || error?.code === 'PGRST204';

/** The conversation for one booking, oldest first. */
export async function fetchMessages(bookingId: string): Promise<ChatMessage[]> {
  const full = await supabase.from('messages').select('id,sender_id,body,created_at,kind,payload').eq('booking_id', bookingId).order('created_at', { ascending: true });
  if (!full.error) return ((full.data ?? []) as Row[]).map(toMessage);
  if (!missingColumn(full.error)) throw full.error;
  // Older database: plain text messages only.
  const plain = await supabase.from('messages').select('id,sender_id,body,created_at').eq('booking_id', bookingId).order('created_at', { ascending: true });
  if (plain.error) throw plain.error;
  return ((plain.data ?? []) as Row[]).map(toMessage);
}

export async function sendMessage(bookingId: string, body: string) {
  const { error } = await supabase.from('messages').insert({ booking_id: bookingId, body });
  if (error) throw error;
}

export type ProposalInput = { date: string; slot: string; area: string; total: number; note: string };

/** Provider: send the finalized request into the chat. Throws an Error whose message is safe to show. */
export async function sendProposal(bookingId: string, input: ProposalInput) {
  const { error } = await supabase.rpc('send_booking_proposal', {
    p_booking: bookingId,
    p_date: input.date,
    p_slot: input.slot,
    p_area: input.area,
    p_total: input.total,
    p_note: input.note,
  });
  if (!error) return;
  const text = `${error.message ?? ''}`;
  if (text.includes('NOT_OPEN')) throw new Error('This booking is already finished, so it can no longer be edited.');
  if (text.includes('NOT_ALLOWED')) throw new Error('Only the provider can edit this request.');
  if (error.code === 'PGRST202' || error.code === '42883') throw new Error('Request editing is not set up yet. Run supabase/chat-requests.sql in Supabase.');
  throw new Error('Could not send the request. Check your connection and try again.');
}

/** Customer: confirm the provider's finalized request. */
export async function confirmProposal(messageId: string) {
  const { error } = await supabase.rpc('confirm_booking_proposal', { p_message: messageId });
  if (!error) return;
  const text = `${error.message ?? ''}`;
  if (text.includes('SLOT_TAKEN')) throw new Error('That time was just taken by another booking. Ask the provider to pick a new time.');
  if (text.includes('NOT_PENDING')) throw new Error('The provider changed this request. Review the newest one in the chat.');
  if (text.includes('NOT_OPEN')) throw new Error('This booking is already finished.');
  if (error.code === 'PGRST202' || error.code === '42883') throw new Error('Confirming is not set up yet. Run supabase/chat-requests.sql in Supabase.');
  throw new Error('Could not confirm. Check your connection and try again.');
}

/** For each booking (out of the ones given) where the provider sent a request that still waits for the customer: the id of the newest such message. */
export async function fetchPendingProposals(bookingIds: string[]): Promise<Record<string, string>> {
  if (bookingIds.length === 0) return {};
  const { data, error } = await supabase.from('messages').select('id,booking_id,payload,created_at').eq('kind', 'proposal').in('booking_id', bookingIds).order('created_at', { ascending: true });
  if (error) return {}; // migration not run yet
  const pending: Record<string, string> = {};
  for (const row of (data ?? []) as { id: string; booking_id: string; payload: Partial<ProposalPayload> | null }[]) {
    if ((row.payload?.state ?? 'pending') === 'pending') pending[String(row.booking_id)] = String(row.id);
  }
  return pending;
}

/** Calls onMessage for each new or changed message in this booking's chat. Returns a function that stops listening. */
export function subscribeToMessages(bookingId: string, onMessage: (message: ChatMessage) => void) {
  const filter = `booking_id=eq.${bookingId}`;
  const channel = supabase
    .channel(`chat-${bookingId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter }, (payload) => onMessage(toMessage(payload.new as Row)))
    // A proposal changes from pending to confirmed.
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter }, (payload) => onMessage(toMessage(payload.new as Row)))
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}