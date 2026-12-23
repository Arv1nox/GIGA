import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { FormField } from '@/components/MarketplaceUI';
import { StatusText } from '@/components/SettingsPage';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { ActionButton } from '@/components/MarketplaceUI';
import { SectionCard, SettingsPage } from '@/components/SettingsPage';

// Set EXPO_PUBLIC_SUPPORT_EMAIL (in .env and in your host's environment) to show the contact button.
const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '';
const SUPPORT_PHONE = process.env.EXPO_PUBLIC_SUPPORT_PHONE ?? '';

const faqs = [
  {
    question: 'How do I request a service?',
    answer: 'Open a service to book it directly or tap the provider to select several services for one visit. Review your selection, schedule and address before sending. Track the booking in Requests.',
  },
  {
    question: 'Do I need an account?',
    answer: 'Sign in and complete a service address to see available providers. GPS is optional.',
  },
  {
    question: 'Will I be charged?',
    answer: 'No payment is taken in the app. You pay the provider directly using the agreed method.',
  },
  {
    question: 'I forgot my password.',
    answer: 'On the sign in page, tap "Forgot your password?". We email you a code, and once it is verified you can choose a new password.',
  },
];

export default function HelpScreen() {
  const colors = useColors();
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const [contactNote, setContactNote] = useState('');
  const { session } = useAuth();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [ticketEmail, setTicketEmail] = useState(session?.user.email ?? '');
  const [ticketPhone, setTicketPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [ticketStatus, setTicketStatus] = useState<{ kind: 'error' | 'success'; message: string } | null>(null);

  async function submitTicket() {
    if (sending) return;
    setTicketStatus(null);
    if (!ticketEmail.includes('@')) return setTicketStatus({ kind: 'error', message: 'Enter an email so we can reply.' });
    if (subject.trim().length < 3 || message.trim().length < 10) return setTicketStatus({ kind: 'error', message: 'Add a subject and describe the problem (at least a sentence).' });
    setSending(true);
    const { data, error } = await supabase.rpc('create_support_ticket', {
      p_email: ticketEmail.trim(),
      p_phone: ticketPhone.trim(),
      p_subject: subject.trim(),
      p_message: message.trim(),
    });
    setSending(false);
    if (error) return setTicketStatus({ kind: 'error', message: 'Could not send your ticket. Please try again.' });
    setSubject('');
    setMessage('');
    setTicketStatus({ kind: 'success', message: `Ticket #${data} received. We will reply to ${ticketEmail.trim()}.` });
  }

  async function contactSupport() {
    setContactNote('');
    try {
      await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Gibo help')}`);
    } catch {
      setContactNote(`We couldn't open your email app. Write to us at ${SUPPORT_EMAIL}.`);
    }
  }

  return (
    <SettingsPage title="Help">
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>COMMON QUESTIONS</Text>
      <SectionCard>
        {faqs.map((faq, index) => {
          const open = openIndex === index;
          return (
            <View
              key={faq.question}
              style={index < faqs.length - 1 && { paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setOpenIndex(open ? null : index)}
                style={styles.question}
              >
                <Text style={[styles.questionText, { color: colors.foreground }]}>{faq.question}</Text>
                <Feather name={open ? 'chevron-up' : 'chevron-down'} size={17} color={colors.mutedForeground} />
              </Pressable>
              {open ? <Text style={[styles.answer, { color: colors.mutedForeground }]}>{faq.answer}</Text> : null}
            </View>
          );
        })}
      </SectionCard>

      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>CONTACT SUPPORT</Text>
      <SectionCard>
        {SUPPORT_EMAIL || SUPPORT_PHONE ? (
          <Text style={[styles.answer, { color: colors.mutedForeground, marginTop: 0 }]}>
            {SUPPORT_EMAIL ? `Email: ${SUPPORT_EMAIL}` : ''}{SUPPORT_EMAIL && SUPPORT_PHONE ? '\n' : ''}{SUPPORT_PHONE ? `Phone: ${SUPPORT_PHONE}` : ''}
          </Text>
        ) : null}
        <Text style={[styles.answer, { color: colors.mutedForeground, marginTop: 0 }]}>Open a ticket and we will reply by email. You get a ticket number to quote.</Text>
        <FormField label="Your email" value={ticketEmail} onChangeText={setTicketEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
        <FormField label="Contact number (optional)" value={ticketPhone} onChangeText={setTicketPhone} placeholder="9XX XXX XXXX" keyboardType="phone-pad" />
        <FormField label="Subject" value={subject} onChangeText={setSubject} placeholder="What do you need help with?" />
        <FormField label="Message" value={message} onChangeText={setMessage} placeholder="Tell us what happened" multiline style={{ minHeight: 90 }} />
        {ticketStatus ? <StatusText kind={ticketStatus.kind} message={ticketStatus.message} /> : null}
        <ActionButton label={sending ? 'Sending...' : 'Submit ticket'} icon="send" onPress={() => { void submitTicket(); }} disabled={sending} />
        {SUPPORT_EMAIL ? <ActionButton label="Email us instead" secondary icon="mail" onPress={() => { void contactSupport(); }} /> : null}
        {contactNote ? <Text accessibilityRole="alert" style={[styles.note, { color: colors.destructive }]}>{contactNote}</Text> : null}
      </SectionCard>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginTop: 4 },
  question: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 28 },
  questionText: { flex: 1, fontSize: 13, fontWeight: '700' },
  answer: { fontSize: 12, lineHeight: 18, marginTop: 8 },
  note: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
});
