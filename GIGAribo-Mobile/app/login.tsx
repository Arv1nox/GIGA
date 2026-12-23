import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, FormField, Page } from '@/components/MarketplaceUI';

import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { supabase } from '@/lib/supabase';

export default function LoginScreen() {
  const colors = useColors();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  const hasRedirect = typeof redirect === 'string' && /^\/(?:service\/|provider\/|chat\/|settings\/|shop$|explore$|requests$|account$|favourites$|\(tabs\)\/|bookings$|add-service$|my-services$)/.test(redirect);

  async function signIn() {
    if (loading) return;
    if (!email.includes('@') || password.length < 1) {
      Alert.alert('Check your details', 'Enter a valid email and password to continue.');
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);
    if (error) {
      Alert.alert('Could not sign in', error.message);
      return;
    }
    const provider = data.user.user_metadata?.role === 'provider';
    const target = provider ? (data.user.user_metadata.location_prompt_pending ? '/add-service' : '/(tabs)/requests') : '/(tabs)/shop';
    router.replace((hasRedirect ? redirect : target) as Href);
  }

  return (
    <Page>
      <KeyboardAwareScrollViewCompat contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bottomOffset={72}>
        <View style={styles.logo}><BrandMark /></View>
        <Text style={[styles.title, { color: colors.foreground }]}>Sign in to Gibo</Text>
        <Text style={[styles.copy, { color: colors.mutedForeground }]}>Use your Gmail or account email and password.</Text>
        <FormField label="Email or Gmail" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} submitBehavior="submit" />
        <FormField label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password" secureTextEntry inputRef={passwordRef} returnKeyType="go" onSubmitEditing={signIn} />
        <ActionButton label={loading ? 'Signing in...' : 'Sign in'} onPress={signIn} disabled={loading} />
        <View style={styles.bottom}>
          <View style={styles.signup}>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Don't have an account?</Text>
            <Pressable onPress={() => router.push('/register')}><Text style={{ color: colors.primary, fontWeight: '800', fontSize: 13 }}> Sign up</Text></Pressable>
          </View>
        </View>
      </KeyboardAwareScrollViewCompat>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 23, paddingTop: 9, paddingBottom: 24, gap: 16 },
  logo: { alignItems: 'center', marginTop: 12, marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '800' },
  copy: { fontSize: 13, marginTop: -10 },
  forgot: { alignSelf: 'flex-end', marginTop: -8 },
  bottom: { marginTop: 'auto', gap: 14 },
  signup: { flexDirection: 'row', justifyContent: 'center' },
});