import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { ProviderUploadField, type PickedProviderFile } from '@/components/ProviderUploadField';
import { TermsAgreement, agreementRecord } from '@/components/TermsAgreement';
import { useMarketplace } from '@/context/MarketplaceContext';
import { useAuth } from '@/context/AuthContext';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { supabase } from '@/lib/supabase';
import { queueProviderDocuments, uploadPendingProviderDocuments, type ProviderDocument } from '@/lib/providerDocuments';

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
  const [governmentId, setGovernmentId] = useState<PickedProviderFile | null>(null);
  const [signedContract, setSignedContract] = useState<PickedProviderFile | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<PickedProviderFile | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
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
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
      if (result.canceled || !result.assets[0]) return;
      const file = result.assets[0];
      setSignedContract({ uri: file.uri, name: file.name, mimeType: file.mimeType ?? null });
    } catch {
      Alert.alert('Could not open files', 'Try selecting the signed provider contract again.');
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
      await queueProviderDocuments(session.user.id, documents);
      const documentsUploaded = await uploadPendingProviderDocuments(session.user.id);
      if (!documentsUploaded) {
        Alert.alert('Could not upload provider documents', 'Run the private provider-verification storage setup in Supabase, then try again.');
        return;
      }

      // Same account, same email: just add the provider details and switch it to provider mode.
      const { error } = await supabase.auth.updateUser({
        data: { ...agreementRecord(), role: 'provider', provider_enabled: true, business_name: cleanBusiness, base_area: cleanArea, phone: cleanPhone, about: about.trim() },
      });
      if (error) {
        Alert.alert('Could not set up your provider account', error.message);
        return;
      }
      updateProfile({ ...profile, phone: cleanPhone });

      Alert.alert(
        'You are now a provider',
        'Your private provider documents were uploaded. You can switch between customer and provider mode any time in Account. Next, add the services you offer.',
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

        <View style={{ gap: 9 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '800' }}>Provider verification</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16 }}>These files are private to your account.</Text>
          <ProviderUploadField title="Valid government ID" detail="Photo of a current, valid ID" value={governmentId} onPick={() => { void pickImage(setGovernmentId); }} onRemove={() => setGovernmentId(null)} />
          <ProviderUploadField title="Signed provider contract" detail="PDF or image of your signed agreement" value={signedContract} onPick={() => { void pickContract(); }} onRemove={() => setSignedContract(null)} />
          <ProviderUploadField title="Profile photo" detail="Clear photo of yourself" value={profilePhoto} image onPick={() => { void pickImage(setProfilePhoto); }} onRemove={() => setProfilePhoto(null)} />
        </View>
        <TermsAgreement checked={termsAccepted} onChange={setTermsAccepted} />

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
});