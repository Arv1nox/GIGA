import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { IconButton } from '@/components/MarketplaceUI';
import { fetchMessages, sendMessage, subscribeToMessages, type ChatMessage } from '@/lib/remoteChat';

type Props = {
  bookingId: string;
  /** Signed-in user's id, used to tell their messages from the other person's. */
  myId: string;
  /** Who you are talking to, e.g. the customer's or provider's name. */
  otherName: string;
  /** What the chat is about, e.g. the service title. */
  subtitle: string;
  onClose: () => void;
};

const mergeMessages = (list: ChatMessage[], incoming: ChatMessage[]) => {
  const seen = new Set(list.map((item) => item.id));
  const added = incoming.filter((item) => !seen.has(item.id));
  return added.length ? [...list, ...added].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : list;
};

/** Chat between a customer and a provider about one booking. */
export function ChatModal({ bookingId, myId, otherName, subtitle, onClose }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const scroller = useRef<ScrollView>(null);

  useEffect(() => {
    let active = true;
    const load = () => fetchMessages(bookingId).then((rows) => { if (active) { setMessages((prev) => mergeMessages(prev ?? [], rows)); setError(''); } }).catch(() => { if (active) setError('Could not load messages. Check your connection.'); });
    void load();
    const stop = subscribeToMessages(bookingId, (message) => setMessages((prev) => mergeMessages(prev ?? [], [message])));
    const poll = setInterval(load, 8000); // backup in case live updates are not switched on
    return () => { active = false; stop(); clearInterval(poll); };
  }, [bookingId]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      await sendMessage(bookingId, body);
      setText('');
      const rows = await fetchMessages(bookingId);
      setMessages((prev) => mergeMessages(prev ?? [], rows));
    } catch {
      setError('Message not sent. Please try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={[styles.header, { paddingTop: Platform.OS === 'web' ? 18 : insets.top + 8, borderBottomColor: colors.border }]}>
          <IconButton icon="chevron-left" accessibilityLabel="Close chat" onPress={onClose} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: '800' }}>{otherName}</Text>
            <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 11 }}>{subtitle}</Text>
          </View>
        </View>
        <ScrollView ref={scroller} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })} contentContainerStyle={styles.list}>
          {messages === null ? <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} /> : null}
          {messages?.length === 0 ? <Text style={[styles.empty, { color: colors.mutedForeground }]}>No messages yet. Say hello and ask about the job.</Text> : null}
          {messages?.map((message) => {
            const mine = message.senderId === myId;
            return (
              <View key={message.id} style={[styles.bubble, mine ? styles.mine : styles.theirs, { backgroundColor: mine ? colors.primary : colors.card, borderColor: colors.border }]}>
                <Text style={{ color: mine ? colors.primaryForeground : colors.foreground, fontSize: 14, lineHeight: 20 }}>{message.body}</Text>
                <Text style={{ color: mine ? colors.primaryForeground : colors.mutedForeground, fontSize: 9, opacity: 0.75, marginTop: 3, alignSelf: 'flex-end' }}>
                  {new Date(message.createdAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}
                </Text>
              </View>
            );
          })}
        </ScrollView>
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}
        <View style={[styles.composer, { borderTopColor: colors.border, paddingBottom: Platform.OS === 'web' ? 12 : insets.bottom + 8 }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type a message"
            placeholderTextColor={colors.mutedForeground}
            multiline
            maxLength={1000}
            style={[styles.input, { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Send message" onPress={() => { void send(); }} disabled={sending || !text.trim()} style={[styles.send, { backgroundColor: colors.primary, opacity: sending || !text.trim() ? 0.5 : 1 }]}>
            <Feather name="send" size={18} color={colors.primaryForeground} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  list: { padding: 16, gap: 8, flexGrow: 1 },
  empty: { textAlign: 'center', marginTop: 30, fontSize: 13 },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9, borderWidth: 1 },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 4 },
  error: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingBottom: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1 },
  input: { flex: 1, maxHeight: 110, minHeight: 42, borderWidth: 1, borderRadius: 21, paddingHorizontal: 15, paddingTop: 11, paddingBottom: 11, fontSize: 14 },
  send: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
