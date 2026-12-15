import React, { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { useMarketplace } from '@/context/MarketplaceContext';
import { useAuth } from '@/context/AuthContext';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { supabase } from '@/lib/supabase';
import { keepPendingQr, saveProviderQr } from '@/lib/remotePayments';

/** A signed-in customer turns their existing account (same email and password) into a provider account too. */
export default function BecomeProviderScreen() {
  const colors = useColors();
  const { session } = useAuth();
  const { profile, updateProfile } = useMarketplace();
  const meta = (session?.user.user_metadata ?? {}) as Record<string, unknown>;

  const [business, setBusiness] = useState(String(meta.business_name ?? ''));
  const [phone, setPhone] = useState(String(meta.phone ?? profile.phone ?? ''));
  const [area, setArea] = useState(String(meta.base_area ?? 'Naga City'));
  const [about, setAbout] = useState(String(meta.about ?? ''));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [qrUri, setQrUri] = useState<string | null>(null);
  const [qrType, setQrType] = useState<string | null>(null);
  const phoneRef = useRef<TextInput>(null);
  const areaRef = useRef<TextInput>(null);

  async function pickQr() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
      if (result.canceled || !result.assets[0]) return;
      setQrUri(result.assets[0].uri);
      setQrType(result.assets[0].mimeType ?? null);
    } catch {
      Alert.alert('Could not open photos', 'Allow photo access in your settings and try again.');
    }
  }

  async function submit() {
    const cleanBusiness = business.trim();
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    const cleanArea = area.trim();
    if (!session) {
      router.replace('/login');
      return;
    }
    if (cleanBusiness.length < 2) {
      Alert.alert('Review your details', 'Add your business or provider name.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 10) {
      Alert.alert('Review your details', 'Add a mobile number customers can reach you on.');
      return;
    }
    if (cleanArea.length < 2) {
      Alert.alert('Review your details', 'Add the place where you are based, for example Naga City.');
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      // Same account, same email: just add the provider details and switch it to provider mode.
      const { error } = await supabase.auth.updateUser({
        data: { role: 'provider', provider_enabled: true, business_name: cleanBusiness, base_area: cleanArea, phone: cleanPhone, about: about.trim() },
      });
      if (error) {
        Alert.alert('Could not set up your provider account', error.message);
        return;
      }
      updateProfile({ ...profile, phone: cleanPhone });

      let qrSaved = !qrUri;
      if (qrUri) {
        try {
          await saveProviderQr(qrUri, session.user.id, qrType);
          qrSaved = true;
        } catch {
          await keepPendingQr(session.user.id, qrUri, qrType);
        }
      }
      Alert.alert(
        'You are now a provider',
        `${qrSaved ? '' : 'Your QR could not be saved yet; add it again in Account > Payment QR. '}You can switch between customer and provider mode any time in Account. Next, add the services you offer.`,
        [{ text: 'Add a service', onPress: () => router.replace('/add-service') }]
      );
    } catch (error) {
      Alert.alert('Something went wrong', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Page>
      <KeyboardAwareScrollViewCompat contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bottomOffset={72}>
        <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <View style={styles.logo}><BrandMark /></View>
        <Text style={[styles.title, { color: colors.foreground }]}>Become a provider</Text>
        <Text style={[styles.copy, { color: colors.mutedForeground }]}>
          {`You keep signing in with ${session?.user.email ?? 'your email'}. Your requests and bookings as a customer stay as they are.`}
        </Text>

        <FormField label="Business or provider name" value={business} onChangeText={setBusiness} placeholder="Bicol Roof Pros" autoCapitalize="words" returnKeyType="next" onSubmitEditing={() => phoneRef.current?.focus()} submitBehavior="submit" />
        <FormField label="Mobile number" value={phone} onChangeText={setPhone} placeholder="9XX XXX XXXX" keyboardType="phone-pad" maxLength={16} inputRef={phoneRef} />
        <FormField label="Where are you based?" value={area} onChangeText={setArea} placeholder="Naga City" autoCapitalize="words" inputRef={areaRef} returnKeyType="next" submitBehavior="submit" />
        <FormField label="About your service (optional)" value={about} onChangeText={setAbout} placeholder="Tell customers what you offer" multiline numberOfLines={3} maxLength={240} textAlignVertical="top" />

        <View style={{ gap: 7 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: '700' }}>Payment QR (optional)</Text>
          <View style={[styles.qrCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.qrPreview}>
              {qrUri ? <Image source={{ uri: qrUri }} style={styles.qrImage} resizeMode="contain" accessibilityLabel="Your payment QR code" /> : <Feather name="grid" size={24} color="#5B667F" />}
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16 }}>Upload the QR of your GCash, Maya or bank account. You can also pick which payment methods you accept later in Account.</Text>
              <View style={styles.qrActions}>
                <Pressable accessibilityRole="button" onPress={() => { void pickQr(); }} style={[styles.qrButton, { backgroundColor: colors.accent }]}>
                  <Feather name="upload" size={13} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>{qrUri ? 'Change QR' : 'Upload QR'}</Text>
                </Pressable>
                {qrUri ? (
                  <Pressable accessibilityRole="button" onPress={() => { setQrUri(null); setQrType(null); }} hitSlop={8}>
                    <Text style={{ color: colors.destructive, fontSize: 12, fontWeight: '700' }}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        </View>

        <ActionButton label={isSubmitting ? 'Setting up...' : 'Become a provider'} onPress={submit} disabled={isSubmitting} />
      </KeyboardAwareScrollViewCompat>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 23, paddingTop: 9, paddingBottom: 24, gap: 16 },
  logo: { alignItems: 'center', marginTop: 7, marginBottom: 4 },
  title: { fontSize: 25, fontWeight: '800' },
  copy: { fontSize: 13, marginTop: -10, lineHeight: 19 },
  qrCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12 },
  qrPreview: { width: 86, height: 86, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  qrImage: { width: 80, height: 80 },
  qrActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qrButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 7 },
});