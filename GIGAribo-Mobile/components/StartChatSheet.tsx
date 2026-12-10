import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { ActionButton, IconButton } from '@/components/MarketplaceUI';
import { formatPrice, type Service } from '@/constants/marketplace';

type Props = {
  service: Service;
  area: string | null;
  onClose: () => void;
  /** Receives the first message to send to the provider. Throws an Error with a message that is safe to show. */
  onStart: (firstMessage: string) => Promise<void>;
};

/** Bottom sheet that opens a chat with the provider. The customer says when they would like the job done. */
export function StartChatSheet({ service, area, onClose, onStart }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [preferred, setPreferred] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start() {
    if (busy) return;
    const lines = [`Hi! I'd like to book "${service.title}"${area ? ` in ${area}` : ''}.`];
    if (preferred.trim()) lines.push(`Preferred date & time: ${preferred.trim()}`);
    else lines.push('What dates and times are you free?');
    if (note.trim()) lines.push(note.trim());
    setBusy(true);
    setError('');
    try {
      await onStart(lines.join('\n'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the chat. Please try again.');
      setBusy(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" presentationStyle="overFullScreen" onRequestClose={busy ? undefined : onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: colors.modalScrim }]} onPress={busy ? undefined : onClose} />
        <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: Platform.OS === 'web' ? 24 : insets.bottom + 14 }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.foreground }]}>Chat with provider</Text>
            <IconButton icon="x" accessibilityLabel="Close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View style={[styles.summary, { backgroundColor: colors.accent }]}>
              <View style={[styles.summaryIcon, { backgroundColor: colors.card }]}>
                <Feather name="message-circle" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 14, fontWeight: '800' }}>{service.title}</Text>
                <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 2 }}>{service.provider}{area ? ` · ${area}` : ''}</Text>
              </View>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800' }}>From {formatPrice(service.price)}</Text>
            </View>

            <Text style={[styles.label, { color: colors.mutedForeground }]}>PREFERRED DATE & TIME</Text>
            <TextInput
              value={preferred}
              onChangeText={setPreferred}
              placeholder="e.g. Saturday morning, or Dec 20 around 2 PM"
              placeholderTextColor={colors.mutedForeground}
              maxLength={120}
              style={[styles.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
            />
            <Text style={[styles.label, { color: colors.mutedForeground }]}>ANYTHING THE PROVIDER SHOULD KNOW? (OPTIONAL)</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Describe the job"
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={500}
              style={[styles.input, styles.multiline, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
            />
            <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16 }}>
              Nothing is booked yet. The provider will reply in the chat and send you the final date, time and price to confirm. No payment is taken.
            </Text>
            {error ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 12, fontWeight: '600' }}>{error}</Text> : null}
          </ScrollView>
          <View style={styles.footer}>
            <ActionButton label={busy ? 'Opening chat…' : 'Start chat'} icon="message-circle" disabled={busy} onPress={() => { void start(); }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%', overflow: 'hidden', width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { height: 58, paddingLeft: 21, paddingRight: 12, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '800' },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 10 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 16, padding: 12 },
  summaryIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  multiline: { minHeight: 84, textAlignVertical: 'top' },
  footer: { paddingHorizontal: 20, paddingTop: 10 },
});