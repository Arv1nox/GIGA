import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { IconButton, Page } from '@/components/MarketplaceUI';

const sections = [
  {
    title: 'Using Gibo',
    body: 'Gibo helps customers find local home-service providers and send booking requests. You must provide accurate account and contact information, keep your password private, and use the app lawfully.',
  },
  {
    title: 'Bookings and payments',
    body: 'A request is not a confirmed booking until the provider accepts the details in the app. Customers and providers agree on the work, timing, service address, and final price before work begins. Payments go directly between the customer and provider; Gibo does not hold customer funds.',
  },
  {
    title: 'Provider responsibilities',
    body: 'Providers are responsible for describing their services accurately, confirming that they can work at the requested address, honoring agreed prices and schedules, and holding any permits or qualifications required for their work. A provider agreement may be collected during provider registration.',
  },
  {
    title: 'Location and permissions',
    body: 'If you allow location access, Gibo uses your device location to suggest a service address. You can deny permission and enter an address yourself, or choose a different address for someone else. Your chosen service address is shared with the provider when you send a request.',
  },
  {
    title: 'Information and uploads',
    body: 'Gibo uses your account details, phone number, service address, messages, and booking details to operate the marketplace. Provider identity documents, signed agreements, and profile photos are stored in a private area for provider onboarding and verification. Do not upload information that does not belong to you.',
  },
  {
    title: 'Safety and responsibility',
    body: 'Gibo is a marketplace and does not employ providers or perform the services. Use your judgment when choosing a provider, confirm the scope and price before work starts, and contact support if a booking has a problem.',
  },
  {
    title: 'Privacy and updates',
    body: 'We use information only to provide and improve Gibo, support bookings, and protect the marketplace. We may update these terms as the service changes. Continued use after an update means you accept the updated terms.',
  },
];

export default function TermsScreen() {
  const colors = useColors();

  return (
    <Page>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <View style={{ gap: 8 }}>
          <Text style={[styles.title, { color: colors.foreground }]}>Terms of Service and Privacy Notice</Text>
          <Text style={[styles.intro, { color: colors.mutedForeground }]}>
            Please read these terms before creating an account.
          </Text>
        </View>
        {sections.map((section) => (
          <View key={section.title} style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.heading, { color: colors.foreground }]}>{section.title}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{section.body}</Text>
          </View>
        ))}
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          These terms are a product draft, not legal advice. Have a qualified Philippine lawyer review them before public launch.
        </Text>
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 9, paddingBottom: 28, gap: 14 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5 },
  intro: { fontSize: 13, lineHeight: 19 },
  section: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 7 },
  heading: { fontSize: 14, fontWeight: '800' },
  body: { fontSize: 12, lineHeight: 18 },
  note: { fontSize: 11, lineHeight: 16, paddingHorizontal: 2 },
});
