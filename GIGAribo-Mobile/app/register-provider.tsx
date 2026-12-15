import React, { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { useMarketplace } from '@/context/MarketplaceContext';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { supabase } from '@/lib/supabase';
import { keepPendingQr, saveProviderQr } from '@/lib/remotePayments';

export default function RegisterProviderScreen() {
  const colors = useColors();
  const { updateProfile } = useMarketplace();

  const [business, setBusiness] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('Naga City');
  const [about, setAbout] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The QR customers scan to pay this provider (optional now, can be changed any time in Account > Payment QR).
  const [qrUri, setQrUri] = useState<string | null>(null);
  const [qrType, setQrType] = useState<string | null>(null);
  const nameRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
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

  async function createProviderAccount() {
    const cleanBusiness = business.trim();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    const cleanArea = area.trim();

    if (cleanBusiness.length < 2 || cleanName.length < 2) {
      Alert.alert('Review your details', 'Add your business or provider name and your own name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || password.length < 6) {
      Alert.alert('Review your details', 'Add a valid email and a password with at least 6 characters.');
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
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            name: cleanName,
            role: 'provider',
            business_name: cleanBusiness,
            base_area: cleanArea,
            phone: cleanPhone,
            about: about.trim(),
          },
        },
      });

      if (error) {
        Alert.alert('Registration failed', /already registered/i.test(error.message) ? 'This email already has a GIGAribo account. Sign in with it, then open Account and tap "Become a provider".' : error.message);
        return;
      }

      // Supabase hides whether an email exists: with email confirmation on, a repeat sign-up returns a user with no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        Alert.alert('Email already registered', 'This email already has a GIGAribo account. Sign in with it, then open Account and tap "Become a provider" to offer services with the same account.', [{ text: 'Sign in', onPress: () => router.replace('/login') }, { text: 'Cancel', style: 'cancel' }]);
        return;
      }


      // Send the payment QR to the shared database, or keep it on this phone until the provider can sign in.
      let qrSaved = !qrUri;
      if (qrUri && data.user) {
        if (data.session) {
          try {
            await saveProviderQr(qrUri, data.user.id, qrType);
            qrSaved = true;
          } catch {
            await keepPendingQr(data.user.id, qrUri, qrType);
          }
        } else {
          await keepPendingQr(data.user.id, qrUri, qrType);
          qrSaved = true;
        }
      }

      // Email confirmation is required before the user can sign in.
      if (!data.session) {
        Alert.alert(
          'Verify your email',
          'Your provider account was created! Please check your email and verify it before signing in.',
          [{ text: 'OK', onPress: () => router.replace('/login') }]
        );
        return;
      }

      updateProfile({ name: cleanName, email: cleanEmail, phone: cleanPhone });
      Alert.alert(
        'Provider account created',
        qrSaved
          ? 'Next, add the services you offer so customers can find you.'
          : 'Your QR could not be saved yet. You can add it again in Account > Payment QR. Next, add the services you offer so customers can find you.',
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
        <Text style={[styles.title, { color: colors.foreground }]}>Offer your service</Text>
        <Text style={[styles.copy, { color: colors.mutedForeground }]}>Create a provider account to reach customers around you.</Text>

        <FormField
          label="Business or provider name"
          value={business}
          onChangeText={setBusiness}
          placeholder="Bicol Roof Pros"
          autoCapitalize="words"
          returnKeyType="next"
          onSubmitEditing={() => nameRef.current?.focus()}
          submitBehavior="submit"
        />
        <FormField
          label="Your name"
          value={name}
          onChangeText={setName}
          placeholder="Aldwin Dela Cruz"
          autoCapitalize="words"
          inputRef={nameRef}
          returnKeyType="next"
          onSubmitEditing={() => emailRef.current?.focus()}
          submitBehavior="submit"
        />
        <FormField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          inputRef={emailRef}
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          submitBehavior="submit"
        />
        <FormField
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="At least 6 characters"
          secureTextEntry
          autoCapitalize="none"
          inputRef={passwordRef}
          returnKeyType="next"
          onSubmitEditing={() => phoneRef.current?.focus()}
          submitBehavior="submit"
        />
        <FormField
          label="Mobile number"
          value={phone}
          onChangeText={setPhone}
          placeholder="9XX XXX XXXX"
          keyboardType="phone-pad"
          maxLength={16}
          inputRef={phoneRef}
        />

        <FormField
          label="Where are you based?"
          value={area}
          onChangeText={setArea}
          placeholder="Naga City"
          autoCapitalize="words"
          inputRef={areaRef}
          returnKeyType="next"
          submitBehavior="submit"
        />
        <FormField
          label="About your service (optional)"
          value={about}
          onChangeText={setAbout}
          placeholder="Tell customers what you offer"
          multiline
          numberOfLines={3}
          maxLength={240}
          textAlignVertical="top"
        />

        <View style={{ gap: 7 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: '700' }}>Payment QR (optional)</Text>
          <View style={[styles.qrCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.qrPreview}>
              {qrUri ? (
                <Image source={{ uri: qrUri }} style={styles.qrImage} resizeMode="contain" accessibilityLabel="Your payment QR code" />
              ) : (
                <Feather name="grid" size={24} color="#5B667F" />
              )}
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16 }}>
                Upload the QR of your GCash, Maya or bank account. Customers scan it and the payment goes straight to you. You can change it any time in Account.
              </Text>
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

        <Text style={[styles.disclaimer, { color: colors.mutedForeground }]}>
          Your account information is securely managed by Supabase.
        </Text>

        <ActionButton label={isSubmitting ? 'Creating account...' : 'Create provider account'} onPress={createProviderAccount} disabled={isSubmitting} />

        <View style={styles.signin}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Already have an account?</Text>
          <Pressable onPress={() => router.replace('/login')}>
            <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 13 }}>{' '}Sign in</Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollViewCompat>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 23, paddingTop: 9, paddingBottom: 24, gap: 16 },
  logo: { alignItems: 'center', marginTop: 7, marginBottom: 4 },
  title: { fontSize: 25, fontWeight: '800' },
  copy: { fontSize: 13, marginTop: -10 },
  disclaimer: { fontSize: 11, lineHeight: 16, marginTop: -6 },
  signin: { flexDirection: 'row', justifyContent: 'center', marginTop: 'auto' },
  qrCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12 },
  qrPreview: { width: 86, height: 86, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  qrImage: { width: 80, height: 80 },
  qrActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qrButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 7 },
});