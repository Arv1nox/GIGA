import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { ProviderUploadField, type PickedProviderFile } from '@/components/ProviderUploadField';
import { TermsAgreement } from '@/components/TermsAgreement';
import { useMarketplace } from '@/context/MarketplaceContext';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { supabase } from '@/lib/supabase';
import { queueProviderDocuments, uploadPendingProviderDocuments, type ProviderDocument } from '@/lib/providerDocuments';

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
  const [governmentId, setGovernmentId] = useState<PickedProviderFile | null>(null);
  const [signedContract, setSignedContract] = useState<PickedProviderFile | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<PickedProviderFile | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const nameRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const areaRef = useRef<TextInput>(null);

  async function pickImage(setFile: (file: PickedProviderFile) => void) {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      setFile({ uri: asset.uri, name: asset.fileName ?? 'provider-photo.jpg', mimeType: asset.mimeType ?? 'image/jpeg' });
    } catch {
      Alert.alert('Could not open photos', 'Allow photo access in your settings and try again.');
    }
  }

  async function pickContract() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const file = result.assets[0];
      setSignedContract({ uri: file.uri, name: file.name, mimeType: file.mimeType ?? null });
    } catch {
      Alert.alert('Could not open files', 'Try selecting the signed provider contract again.');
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
    if (!governmentId || !signedContract || !profilePhoto || !termsAccepted) {
      Alert.alert('Complete provider registration', 'Upload a valid ID, signed provider contract, and profile photo, then accept the Terms of Service.');
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const documents: ProviderDocument[] = [
        { ...governmentId, kind: 'government_id' },
        { ...signedContract, kind: 'signed_contract' },
        { ...profilePhoto, kind: 'profile_photo' },
      ];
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
            location_prompt_pending: true,
          },
        },
      });

      if (error) {
        Alert.alert('Registration failed', /already registered/i.test(error.message) ? 'This email already has a Gibo account. Sign in with it, then open Account and tap "Become a provider".' : error.message);
        return;
      }

      // Supabase hides whether an email exists: with email confirmation on, a repeat sign-up returns a user with no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        Alert.alert('Email already registered', 'This email already has a Gibo account. Sign in with it, then open Account and tap "Become a provider" to offer services with the same account.', [{ text: 'Sign in', onPress: () => router.replace('/login') }, { text: 'Cancel', style: 'cancel' }]);
        return;
      }

      if (data.user) await queueProviderDocuments(data.user.id, documents);
      const documentsUploaded = data.session && data.user
        ? await uploadPendingProviderDocuments(data.user.id)
        : false;

      // Email confirmation is required before the user can sign in.
      if (!data.session) {
        Alert.alert(
          'Verify your email',
          'Your provider account was created. Verify your email, then sign in to finish uploading your private registration files.',
          [{ text: 'OK', onPress: () => router.replace('/login') }]
        );
        return;
      }

      updateProfile({ name: cleanName, email: cleanEmail, phone: cleanPhone });
      Alert.alert(
        'Provider account created',
        documentsUploaded
          ? 'Your private registration files were uploaded. Set your service location, then add the services you offer.'
          : 'Your account is ready, but private files could not upload yet. Check that the provider-verification storage setup is installed. Set your service location to continue.',
        [{ text: 'Continue', onPress: () => router.replace({ pathname: '/location', params: { onboarding: '1', next: '/add-service' } }) }]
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

        <View style={{ gap: 9 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '800' }}>Provider verification</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16 }}>
            These files are private to your account. Upload your own valid ID and a signed copy of the provider agreement.
          </Text>
          <ProviderUploadField
            title="Valid government ID"
            detail="Photo of a current, valid ID"
            value={governmentId}
            onPick={() => { void pickImage(setGovernmentId); }}
            onRemove={() => setGovernmentId(null)}
          />
          <ProviderUploadField
            title="Signed provider contract"
            detail="PDF or image of your signed agreement"
            value={signedContract}
            onPick={() => { void pickContract(); }}
            onRemove={() => setSignedContract(null)}
          />
          <ProviderUploadField
            title="Profile photo"
            detail="Clear photo of yourself"
            value={profilePhoto}
            image
            onPick={() => { void pickImage(setProfilePhoto); }}
            onRemove={() => setProfilePhoto(null)}
          />
        </View>

        <Text style={[styles.disclaimer, { color: colors.mutedForeground }]}>
          Uploads are stored privately. Run the provider verification storage setup in Supabase before launching.
        </Text>

        <TermsAgreement checked={termsAccepted} onChange={setTermsAccepted} />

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
});