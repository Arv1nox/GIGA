import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '@/lib/alert';
import * as Location from 'expo-location';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { ActionButton, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { useMarketplace } from '@/context/MarketplaceContext';
import { supabase } from '@/lib/supabase';

const suggestions = [
  'Bagumbayan Sur, Naga City',
  'Concepcion Pequeña, Naga City',
  'San Felipe, Naga City',
  'Pili, Camarines Sur',
];

export default function LocationScreen() {
  const colors = useColors();
  const { location, setLocation } = useMarketplace();
  const { onboarding, next } = useLocalSearchParams<{ onboarding?: string; next?: string }>();
  const [selected, setSelected] = useState(location);
  const [custom, setCustom] = useState('');
  const [loading, setLoading] = useState(false);
  const startedOnboarding = useRef(false);

  async function finishLocation(finalLocation: string, continueOnboarding = false) {
    setLocation(finalLocation);
    if (continueOnboarding) {
      await supabase.auth.updateUser({ data: { location_prompt_pending: false } });
      const nextRoute: Href = next === '/add-service' ? '/add-service' : '/(tabs)/shop';
      router.replace(nextRoute);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/shop');
  }

  async function useCurrentLocation(continueOnboarding = false) {
    setLoading(true);
    try {
      let latitude: number;
      let longitude: number;
      if (Platform.OS === 'web') {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          if (!navigator.geolocation) {
            reject(new Error('Location is not available in this browser.'));
            return;
          }
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 12000 });
        });
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
      } else {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) {
          const result = await Location.requestForegroundPermissionsAsync();
          if (!result.granted) {
            if (!result.canAskAgain) {
              Alert.alert('Location access is off', 'Choose an address below or enable location in Settings.', [
                { text: 'Choose address', style: 'cancel' },
                { text: 'Open Settings', onPress: () => { void Linking.openSettings(); } },
              ]);
            } else {
              Alert.alert('Location permission needed', 'Choose an address below or allow location access to use your current area.');
            }
            return;
          }
        }
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
      }
      let address = `Current location (${latitude.toFixed(3)}, ${longitude.toFixed(3)})`;
      if (Platform.OS !== 'web') {
        const [place] = await Location.reverseGeocodeAsync({ latitude, longitude });
        address = [place?.district || place?.subregion, place?.city, place?.region].filter(Boolean).join(', ') || address;
      }
      if (address) {
        setSelected(address);
        setCustom('');
        if (continueOnboarding) await finishLocation(address, true);
      }
      else Alert.alert('Location found', 'Choose the matching service area from the list below.');
    } catch {
      Alert.alert("Couldn't get your location", 'You can still choose your neighborhood from the list.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (onboarding !== '1' || startedOnboarding.current) return;
    startedOnboarding.current = true;
    void useCurrentLocation(true);
  }, [onboarding]);

  function onCustomChange(text: string) {
    setCustom(text);
    // Typing an address makes it the selected one; clearing it falls back to the saved location.
    setSelected(text.trim() ? text : location);
  }

  function pickSuggestion(address: string) {
    setCustom('');
    setSelected(address);
  }

  function saveLocation() {
    const finalLocation = (custom.trim() || selected).trim();
    if (!finalLocation) {
      Alert.alert('Enter a location', 'Type your address or choose one from the list.');
      return;
    }
    void finishLocation(finalLocation, onboarding === '1');
  }

  return (
    <Page>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <View style={[styles.mapCard, { backgroundColor: colors.accent }]}>
          <View style={[styles.mapStrip, { backgroundColor: colors.categoryGreen }]} />
          <View style={[styles.mapRoad, { backgroundColor: colors.card }]} />
          <View style={[styles.pin, { backgroundColor: colors.primary }]}>
            <Feather name="map-pin" size={30} color="#FFFFFF" />
          </View>
          <View style={[styles.mapLabel, { backgroundColor: colors.card }]}>
            <Text style={{ color: colors.foreground, fontWeight: '700', fontSize: 11 }}>Your service area</Text>
          </View>
        </View>
        <Text style={[styles.title, { color: colors.foreground }]}>{onboarding === '1' ? 'Allow location access?' : 'Where do you need the service?'}</Text>
        <Text style={[styles.copy, { color: colors.mutedForeground }]}>
          Choose your own address or another location for someone you are booking for.
        </Text>
        <Pressable onPress={() => { void useCurrentLocation(); }} style={[styles.currentLocation, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <View style={[styles.locationIcon, { backgroundColor: colors.accent }]}><Feather name="crosshair" size={18} color={colors.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '700' }}>{loading ? 'Finding your location…' : 'Use my current location'}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 3 }}>The selected service address is shared when you book</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
        </Pressable>
        <Text style={[styles.label, { color: colors.mutedForeground }]}>SEARCH FOR A SERVICE ADDRESS</Text>
        <FormField
          label="Area, barangay, or city"
          value={custom}
          onChangeText={onCustomChange}
          placeholder="Search Naga City or another area"
          autoCapitalize="words"
          accessibilityLabel="Type your address"
        />
        {(custom.trim() ? [custom.trim(), ...suggestions.filter((item) => item.toLowerCase().includes(custom.trim().toLowerCase()))] : suggestions).length > 0 ? (
          <>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>{custom.trim() ? 'MATCHING LOCATIONS' : 'POPULAR NEARBY'}</Text>
            <View style={[styles.list, { borderColor: colors.border, backgroundColor: colors.card }]}>
          {(custom.trim() ? Array.from(new Set([custom.trim(), ...suggestions.filter((item) => item.toLowerCase().includes(custom.trim().toLowerCase()))])) : suggestions).map((address, index, list) => (
            <Pressable
              key={`${address}-${index}`}
              onPress={() => pickSuggestion(address)}
              style={[styles.address, index < list.length - 1 && { borderBottomColor: colors.border, borderBottomWidth: 1 }]}
            >
              <Feather name="map-pin" size={16} color={(selected === address || custom.trim() === address) ? colors.primary : colors.mutedForeground} />
              <Text style={[styles.addressText, { color: colors.foreground, fontWeight: (selected === address || custom.trim() === address) ? '700' : '500' }]}>{address}</Text>
              {selected === address ? <Feather name="check" size={17} color={colors.primary} /> : null}
            </Pressable>
          ))}
            </View>
          </>
        ) : null}
        <ActionButton label={onboarding === '1' ? 'Use this service address' : 'Set service address'} onPress={saveLocation} icon="arrow-right" />
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 21, paddingTop: 9, paddingBottom: 22, gap: 14 },
  mapCard: { height: 168, borderRadius: 24, overflow: 'hidden', justifyContent: 'center', alignItems: 'center', marginTop: 3 },
  mapStrip: { position: 'absolute', width: 250, height: 26, borderRadius: 20, transform: [{ rotate: '-20deg' }] },
  mapRoad: { position: 'absolute', width: 330, height: 16, borderRadius: 20, transform: [{ rotate: '30deg' }] },
  pin: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
  mapLabel: { position: 'absolute', bottom: 13, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  title: { fontSize: 22, textAlign: 'center', fontWeight: '800', marginTop: 3 },
  copy: { fontSize: 13, lineHeight: 19, textAlign: 'center', paddingHorizontal: 22, marginTop: -7, marginBottom: 3 },
  currentLocation: { minHeight: 67, borderWidth: 1, borderRadius: 17, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 11 },
  locationIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginTop: 3 },
  list: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  address: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13 },
  addressText: { flex: 1, fontSize: 12 },
});