import { supabase } from '@/lib/supabase';

export type ChatMessage = { id: string; senderId: string; body: string; createdAt: string };

type Row = { id: string; sender_id: string; body: string; created_at: string };
const toMessage = (row: Row): ChatMessage => ({ id: row.id, senderId: row.sender_id, body: row.body, createdAt: row.created_at });

/** The conversation for one booking, oldest first. */
export async function fetchMessages(bookingId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase.from('messages').select('id,sender_id,body,created_at').eq('booking_id', bookingId).order('created_at', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toMessage);
}

export async function sendMessage(bookingId: string, body: string) {
  const { error } = await supabase.from('messages').insert({ booking_id: bookingId, body });
  if (error) throw error;
}

/** Calls onMessage for each new message in this booking's chat. Returns a function that stops listening. */
export function subscribeToMessages(bookingId: string, onMessage: (message: ChatMessage) => void) {
  const channel = supabase
    .channel(`chat-${bookingId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `booking_id=eq.${bookingId}` }, (payload) => onMessage(toMessage(payload.new as Row)))
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}
