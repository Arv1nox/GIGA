import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { IconButton, Page } from '@/components/MarketplaceUI';

const sections = [
  {
    title: '1. Accounts and marketplace roles',
    body: 'Gibo connects customers with independent providers. We operate the marketplace, not the on-site service. Use accurate details, protect your account and report misuse. Do not impersonate others, harass people, post misleading offers or request unlawful work.',
  },
  {
    title: '2. Requests and price',
    body: 'One request covers one provider and one address. Check each item, listed price, total and Philippine time before sending. Listings may change before submission. A pending request is not acceptance. The provider accepts or declines a combined request as a whole. The recorded names and prices do not change with later edits to listings. Cancel and rebook to change a bundle. For individually negotiated work, review and confirm the final proposal in Chat; it can differ from the listing. Agree to any extra work and charges in writing before work starts.',
  },
  {
    title: '3. Paying the provider',
    body: 'Pay the provider directly using the agreed method and timing. Verify the payee, amount and QR before transferring. Gibo does not collect card numbers, hold funds or guarantee refunds. A booking receipt records the job, not proof of payment or a tax invoice. Providers handle applicable taxes, receipts and agreed commissions. Never share passwords, PINs or verification codes.',
  },
  {
    title: '4. Cancellation, refunds and disputes',
    body: 'Cancel an eligible request in Requests and inform the provider promptly. Cancellation covers all services and does not reverse a payment. If the provider cannot attend, they should notify the customer immediately. Discuss refunds, incomplete or unsafe work and any previously disclosed lawful costs directly. Keep messages and payment evidence. For unresolved issues use Account → Help with the booking ID. You may also use your payment provider, the Department of Trade and Industry or other competent authorities. Mandatory remedies still apply.',
  },
  {
    title: '5. Providers and safety',
    body: 'Providers must describe prices, coverage, availability and qualifications honestly, maintain required permits and insurance, and work safely. Submit only genuine, authorized onboarding documents. Uploads and ratings do not guarantee identity, licensing, safety or quality. Verify credentials, arrange safe access and stop unsafe work. This is not an emergency service. In immediate danger call 911.',
  },
  {
    title: '6. Responsibility and Philippine law',
    body: 'Each party remains responsible for its conduct. To the extent allowed by Philippine law, Gibo does not guarantee continuous availability or the independent provider’s work and is not liable for indirect losses outside its reasonable control. Nothing excludes responsibility for fraud, gross negligence or liability that cannot lawfully be limited. Consumer, privacy and other mandatory rights are preserved.',
  },
  {
    title: 'Privacy • Account and service data',
    body: 'We use names, email, phone, profile details, messages, reviews, payment preferences and booking records to run accounts, arrange services, support users and resolve disputes. Processing may be necessary for a contract, legal duty, legitimate safety interest or your consent where required. Listings, uploaded service images and published reviews are visible to other users. Keep private details out of public content.',
  },
  {
    title: 'Privacy • Location and booking for others',
    body: 'A service address is required; GPS is not. Use my current location asks your device for a one-time suggestion. Device location services may process coordinates. Deny or revoke permission in device settings and enter details manually. Check the suggested address. Saved addresses are private to your account, stored on the device or synced with Supabase. You may edit or switch them. Only book for someone else with permission to share their details and arrange access.',
  },
  {
    title: 'Privacy • Sharing and documents',
    body: 'Sending a request or starting a service chat shares the selected address, name, phone, booking details and instructions with the provider before acceptance. Providers may use these only for the job and lawful recordkeeping. Private provider onboarding uploads include a government ID, signed agreement and photo for identity and contract review. Authorized operations staff and infrastructure providers such as Supabase may process data. Email delivery services may process booking confirmations and receipts, including service addresses. Data may be handled outside the Philippines or disclosed when law requires.',
  },
  {
    title: 'Privacy • Retention, choices and updates',
    body: 'Changing an address or hiding device history does not erase earlier booking records. Records may be needed for ongoing services, disputes, fraud prevention or legal duties. Use Account → Help to request access, correction, deletion or blocking, portability, objection or withdrawal of consent where applicable. You may complain to the National Privacy Commission. Check the dated version for changes. Material changes may require fresh agreement.',
  },
];

export default function TermsScreen() {
  const colors = useColors();

  return (
    <Page>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <IconButton
          icon="chevron-left"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))}
        />
        <View style={{ gap: 8 }}>
          <Text style={[styles.title, { color: colors.foreground }]}>Terms of Service and Privacy Notice</Text>
          <Text style={[styles.intro, { color: colors.mutedForeground }]}>
            Version 23 December 2026 · Review before signing up, sending a request or offering services.
          </Text>
        </View>
        {sections.map((section) => (
          <View
            key={section.title}
            style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.foreground }]}>
              {section.title}
            </Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{section.body}</Text>
          </View>
        ))}
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          These terms are a product draft, not legal advice. Have a qualified Philippine lawyer review them before
          public launch.
        </Text>
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingTop: 9,
    paddingBottom: 28,
    gap: 14,
  },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5 },
  intro: { fontSize: 13, lineHeight: 19 },
  section: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 7 },
  heading: { fontSize: 14, fontWeight: '800' },
  body: { fontSize: 14, lineHeight: 21 },
  note: { fontSize: 11, lineHeight: 16, paddingHorizontal: 2 },
});
