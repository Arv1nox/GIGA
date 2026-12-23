import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import {
  ActionButton,
  BrandMark,
  FormField,
  IconButton,
  Page,
} from '@/components/MarketplaceUI';
import { TermsAgreement } from '@/components/TermsAgreement';
import { useMarketplace } from '@/context/MarketplaceContext';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { supabase } from '@/lib/supabase';

export default function RegisterScreen() {
  const colors = useColors();
  const { updateProfile } = useMarketplace();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);

  async function createAccount() {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.replace(/[^\d+]/g, '');

    if (
      cleanName.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
      password.length < 6 ||
      cleanPhone.replace(/\D/g, '').length < 10 ||
      !termsAccepted
    ) {
      Alert.alert(
        'Review your details',
        'Add your name, a valid email, a mobile number, a password with at least 6 characters, and accept the Terms of Service.'
      );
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
            role: 'customer',
            phone: cleanPhone,
            location_prompt_pending: true,
          },
        },
      });

      if (error) {
        Alert.alert('Registration failed', error.message);
        return;
      }

      // Supabase hides whether an email exists: with email confirmation on, a repeat sign-up returns a user with no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        Alert.alert('Email already registered', 'This email already has a Gibo account. Please sign in with it instead of creating a new one.', [{ text: 'Sign in', onPress: () => router.replace('/login') }, { text: 'Cancel', style: 'cancel' }]);
        return;
      }


      // Email confirmation is required before the user can sign in.
      if (!data.session) {
        Alert.alert(
          'Verify your email',
          'Your account was created! Please check your email and verify your account before signing in.',
          [
            {
              text: 'OK',
              onPress: () => router.replace('/login'),
            },
          ]
        );
        return;
      }

      updateProfile({
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
      });

      router.replace({ pathname: '/location', params: { onboarding: '1' } });
    } catch (error) {
      Alert.alert(
        'Something went wrong',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Page>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        bottomOffset={72}
      >
        <IconButton
          icon="chevron-left"
          accessibilityLabel="Back"
          onPress={() => router.back()}
        />

        <View style={styles.logo}>
          <BrandMark />
        </View>

        <Text style={[styles.title, { color: colors.foreground }]}>
          Create your account
        </Text>

        <Text style={[styles.copy, { color: colors.mutedForeground }]}>
          Your local service shortlist starts here.
        </Text>

        <FormField
          label="Your name"
          value={name}
          onChangeText={setName}
          placeholder="Aldwin Dela Cruz"
          autoCapitalize="words"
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
          onSubmitEditing={() => phoneRef.current?.focus()}
          submitBehavior="submit"
        />

        <FormField
          label="Phone number"
          value={phone}
          onChangeText={setPhone}
          placeholder="09XX XXX XXXX"
          keyboardType="phone-pad"
          maxLength={16}
          inputRef={phoneRef}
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
          inputRef={passwordRef}
          returnKeyType="go"
          onSubmitEditing={createAccount}
        />

        <Text style={[styles.disclaimer, { color: colors.mutedForeground }]}>
          Your account information is managed by Gibo and Supabase.
        </Text>

        <TermsAgreement checked={termsAccepted} onChange={setTermsAccepted} />

        <ActionButton
          label={isSubmitting ? 'Creating account...' : 'Sign up'}
          onPress={createAccount}
          disabled={isSubmitting}
        />

        <Pressable
          onPress={() => router.push('/register-provider')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.providerCta,
            { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <View style={[styles.providerIcon, { backgroundColor: colors.accent }]}>
            <Feather name="briefcase" size={17} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800' }}>Sign up as a provider</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 2 }}>Offer services in your area</Text>
          </View>
          <Feather name="chevron-right" size={17} color={colors.mutedForeground} />
        </Pressable>

        <View style={styles.signin}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
            Already have an account?
          </Text>

          <Pressable onPress={() => router.replace('/login')}>
            <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 13 }}>
              {' '}Sign in
            </Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollViewCompat>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingHorizontal: 23,
    paddingTop: 9,
    paddingBottom: 24,
    gap: 16,
  },
  logo: {
    alignItems: 'center',
    marginTop: 7,
    marginBottom: 4,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
  },
  copy: {
    fontSize: 13,
    marginTop: -10,
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: -6,
  },
  providerCta: { flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderRadius: 16, padding: 12 },
  providerIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  signin: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 'auto',
  },
});