import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { ActionButton, FormField } from '@/components/MarketplaceUI';
import { SectionCard, SettingsPage, StatusText } from '@/components/SettingsPage';
import { useAuth } from '@/context/AuthContext';
import { useMarketplace } from '@/context/MarketplaceContext';
import { supabase } from '@/lib/supabase';

type Status = { kind: 'error' | 'success'; message: string } | null;

export default function MyDetailsScreen() {
  const colors = useColors();
  const { session, isProvider } = useAuth();
  const { hydrated } = useMarketplace();

  if (!session) {
    return (
      <SettingsPage title="My details">
        <SectionCard>
          <Text style={[styles.copy, { color: colors.mutedForeground }]}>
            Sign in to view and edit your details.
          </Text>
          <ActionButton
            label="Sign in"
            icon="log-in"
            onPress={() => router.push({ pathname: '/login', params: { redirect: '/settings/details' } })}
          />
          <ActionButton label="Create account" secondary onPress={() => router.push('/register')} />
        </SectionCard>
      </SettingsPage>
    );
  }

  // Wait until the saved details have loaded, otherwise the form can open blank and then overwrite the saved number.
  if (!hydrated) {
    return (
      <SettingsPage title="My details">
        <Text style={[styles.copy, { color: colors.mutedForeground }]}>Loading your details...</Text>
      </SettingsPage>
    );
  }

  // The form is its own component so its fields start from the signed-in profile.
  const meta = (session.user.user_metadata ?? {}) as Record<string, unknown>;
  return (
    <DetailsForm
      email={session.user.email ?? ''}
      userId={session.user.id}
      isProvider={isProvider}
      currentShopName={String(meta.business_name ?? '').trim()}
      accountName={String(meta.full_name ?? meta.name ?? '').trim()}
      accountPhone={String(meta.phone ?? meta.phone_number ?? '')}
    />
  );
}

// "+63 9515296337", "09515296337" and "9515296337" all become "9515296337".
const toLocalNumber = (value: string) => value.replace(/\D/g, '').slice(-10);

function DetailsForm({ email, userId, isProvider, currentShopName, accountName, accountPhone }: { email: string; userId: string; isProvider: boolean; currentShopName: string; accountName: string; accountPhone: string }) {
  const colors = useColors();
  const { profile, updateProfile, refreshServices, refreshBookings } = useMarketplace();
  const [shopName, setShopName] = useState(currentShopName);

  // Start from what is saved on this device, and fall back to what is saved on the account (for example after signing in on a new device).
  const [name, setName] = useState((profile.name === 'Guest' ? '' : profile.name) || accountName);
  const [phone, setPhone] = useState(toLocalNumber(profile.phone || accountPhone));
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsStatus, setDetailsStatus] = useState<Status>(null);

  async function saveDetails() {
    setDetailsStatus(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setDetailsStatus({ kind: 'error', message: 'Enter your name.' });
      return;
    }
    const digits = toLocalNumber(phone);
    if (phone.trim() && digits.length < 10) {
      setDetailsStatus({ kind: 'error', message: 'Enter a 10-digit Philippine mobile number, or leave it blank.' });
      return;
    }
    const formattedPhone = digits ? `+63 ${digits}` : '';
    const cleanShop = shopName.trim().replace(/\s+/g, ' ');
    if (isProvider && cleanShop.length < 2) {
      setDetailsStatus({ kind: 'error', message: 'Enter your shop name.' });
      return;
    }

    setSavingDetails(true);
    const { error } = await supabase.auth.updateUser({
      data: isProvider
        ? { name: trimmed, full_name: trimmed, phone: formattedPhone, phone_number: formattedPhone, business_name: cleanShop }
        : { name: trimmed, full_name: trimmed, phone: formattedPhone, phone_number: formattedPhone },
    });
    setSavingDetails(false);
    if (error) {
      setDetailsStatus({ kind: 'error', message: error.message });
      return;
    }
    updateProfile({ ...profile, name: trimmed, phone: formattedPhone });
    if (isProvider && cleanShop !== currentShopName) {
      // Customers see the shop name saved on each service and booking, so rename those too.
      await Promise.all([
        supabase.from('services').update({ provider: cleanShop }).eq('owner_id', userId),
        supabase.from('bookings').update({ provider_name: cleanShop }).eq('owner_id', userId),
      ]).catch(() => undefined);
      await Promise.all([refreshServices(), refreshBookings()]);
    }
    // Saved: go back to the Account page.
    router.dismissTo('/(tabs)/account');
  }

  return (
    <SettingsPage title="My details">
      <SectionCard>
        {isProvider ? (
          <FormField label="Shop name" value={shopName} onChangeText={setShopName} placeholder="Your shop or business name" autoCapitalize="words" maxLength={60} />
        ) : null}
        <FormField label="Name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" />
        <FormField
          label="Mobile number (+63)"
          value={phone}
          onChangeText={setPhone}
          placeholder="9XX XXX XXXX"
          keyboardType="phone-pad"
          maxLength={13}
        />
        <FormField label="Email" value={email} editable={false} style={{ opacity: 0.7 }} />
        <Text style={[styles.hint, { color: colors.mutedForeground }]}>Your email is your login, so it can't be changed here yet.</Text>
        {detailsStatus ? <StatusText kind={detailsStatus.kind} message={detailsStatus.message} /> : null}
        <ActionButton label={savingDetails ? 'Saving...' : 'Save details'} onPress={() => { void saveDetails(); }} disabled={savingDetails} />
      </SectionCard>

    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  copy: { fontSize: 14, lineHeight: 21 },
  hint: { fontSize: 11, lineHeight: 16, marginTop: -6 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginTop: 6 },
});