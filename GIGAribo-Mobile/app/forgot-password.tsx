import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { StatusText } from '@/components/SettingsPage';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { View } from 'react-native';
import { supabase } from '@/lib/supabase';

type Step = 'email' | 'code' | 'password';

export default function ForgotPasswordScreen() {
  const colors = useColors();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function sendCode() {
    if (busy) return;
    setError('');
    setInfo('');
    if (!email.includes('@')) return setError('Enter the email you signed up with.');
    setBusy(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim());
    setBusy(false);
    if (err) return setError(err.message);
    setInfo(`We sent a code to ${email.trim()}.`);
    setStep('code');
  }

  async function verifyCode() {
    if (busy) return;
    setError('');
    if (code.trim().length < 6) return setError('Enter the code from your email.');
    setBusy(true);
    const { error: err } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' });
    setBusy(false);
    if (err) return setError('That code is wrong or has expired. Check it or request a new one.');
    setInfo('');
    setStep('password');
  }

  async function savePassword() {
    if (busy) return;
    setError('');
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) {
      setBusy(false);
      return setError(err.message);
    }
    await supabase.auth.signOut();
    setBusy(false);
    router.replace('/login');
  }

  const titles: Record<Step, [string, string]> = {
    email: ['Forgot your password?', "Enter your email and we'll send you a confirmation code."],
    code: ['Check your email', 'Type the code we sent to confirm it is you.'],
    password: ['Choose a new password', 'Your code is verified. Set a new password to sign in.'],
  };

  return (
    <Page>
      <KeyboardAwareScrollViewCompat contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bottomOffset={72}>
        <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <View style={styles.logo}><BrandMark /></View>
        <Text style={[styles.title, { color: colors.foreground }]}>{titles[step][0]}</Text>
        <Text style={[styles.copy, { color: colors.mutedForeground }]}>{titles[step][1]}</Text>

        {step === 'email' ? (
          <>
            <FormField label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
            {error ? <StatusText kind="error" message={error} /> : null}
            <ActionButton label={busy ? 'Sending...' : 'Send code'} onPress={() => { void sendCode(); }} disabled={busy} />
          </>
        ) : null}

        {step === 'code' ? (
          <>
            {info ? <StatusText kind="success" message={info} /> : null}
            <FormField label="Confirmation code" value={code} onChangeText={setCode} placeholder="Enter the code" keyboardType="number-pad" autoCapitalize="none" maxLength={10} />
            {error ? <StatusText kind="error" message={error} /> : null}
            <ActionButton label={busy ? 'Checking...' : 'Verify code'} onPress={() => { void verifyCode(); }} disabled={busy} />
            <ActionButton label="Send a new code" secondary onPress={() => { setCode(''); void sendCode(); }} disabled={busy} />
          </>
        ) : null}

        {step === 'password' ? (
          <>
            <FormField label="New password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none" />
            <FormField label="Confirm new password" value={confirm} onChangeText={setConfirm} placeholder="Type it again" secureTextEntry autoCapitalize="none" />
            {error ? <StatusText kind="error" message={error} /> : null}
            <ActionButton label={busy ? 'Saving...' : 'Change password'} onPress={() => { void savePassword(); }} disabled={busy} />
          </>
        ) : null}
      </KeyboardAwareScrollViewCompat>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 23, paddingTop: 9, paddingBottom: 24, gap: 16 },
  logo: { alignItems: 'center', marginTop: 12, marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '800' },
  copy: { fontSize: 13, marginTop: -10 },
});
