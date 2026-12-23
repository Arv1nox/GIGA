import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { complete, type Address } from './addresses';

// First address is selected. A missing migration is distinct from an offline or denied request.
const localKey = (id: string) => `gibo-addresses-v1:${id}`;
export type Book = { owner: string; addresses: Address[]; local: boolean };
export async function loadBook(owner: string): Promise<Book> {
  const { data, error } = await supabase
    .from('address_books')
    .select('addresses')
    .eq('owner_id', owner)
    .maybeSingle();
  const local = error?.code === 'PGRST205' || error?.code === '42P01';
  if (error && !local) throw error;
  const cached = await AsyncStorage.getItem(localKey(owner));
  const device: Address[] = JSON.parse(cached || '[]');
  const addresses: Address[] = data?.addresses ?? [];
  if (!Array.isArray(addresses) || !Array.isArray(device)) throw new Error('Invalid address book');
  const merged = [
    ...addresses,
    ...device.filter((a) => a && !addresses.some((existing) => existing?.id === a.id)),
  ];
  const book = { owner, addresses: merged.filter(complete), local };
  if (!local && cached) {
    if (merged.length > addresses.length) await saveBook(book);
    await AsyncStorage.removeItem(localKey(owner));
  }
  return book;
}
export async function saveBook(book: Book) {
  if (book.local) return AsyncStorage.setItem(localKey(book.owner), JSON.stringify(book.addresses));
  const { error } = await supabase
    .from('address_books')
    .upsert({ owner_id: book.owner, addresses: book.addresses });
  if (error) throw error;
}
