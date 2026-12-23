import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActionButton, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { PlacePicker } from '@/components/PlacePicker';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useColors } from '@/hooks/useColors';
import { useMarketplace } from '@/context/MarketplaceContext';
import { useAuth } from '@/context/AuthContext';
import { blank, addressText, byCode, places, regions, complete, type Address } from '@/lib/addresses';
import { locate } from '@/lib/deviceLocation';
import { supabase } from '@/lib/supabase';

const independent = 'Independent cities & municipalities';
export function AddressScreen({ gate = false }: { gate?: boolean }) {
  const c = useColors();
  const { session, isProvider } = useAuth();
  const { addresses, saveAddress, localBook, signOut } = useMarketplace();
  const required = !addresses.length;
  const [draft, setDraft] = useState<Address | null>(required ? blank : null);
  const [region, setRegion] = useState('');
  const [province, setProvince] = useState('');
  const [building, setBuilding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const place = byCode.get(draft?.code || '');
  const regional = places.filter((p) => p.region === region);
  const provinces = [...new Set(regional.map((p) => p.province || independent))].sort();
  const cities = regional
    .filter((p) => (p.province || independent) === province)
    .sort((a, b) => a.city.localeCompare(b.city));
  const patch = (fields: Partial<Address>) => {
    setError('');
    setDraft((prev) => prev && { ...prev, ...fields });
  };
  const back = () =>
    router.canGoBack() ? router.back() : router.replace(isProvider ? '/(tabs)/requests' : '/(tabs)/shop');
  function edit(a: Address) {
    const p = byCode.get(a.code);
    setRegion(p?.region || '');
    setProvince(p ? p.province || independent : '');
    setBuilding(!!a.building);
    setDraft(a);
    setError('');
    setNotice('');
  }
  async function gps() {
    setFinding(true);
    setError('');
    setNotice('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        locate(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(reject, 20000);
        }),
      ]);
      const p = result.place;
      setRegion(p.region);
      setProvince(p.province || independent);
      patch({
        code: p.code,
        barangay: result.barangay,
        house: building ? '' : result.house,
        zone: '',
        building: '',
        unit: '',
      });
      setNotice('Approximate location. Check the city and complete the address below.');
    } catch {
      setNotice(
        'Could not find a reliable location. Allow location access and retry, or enter your address below.',
      );
    } finally {
      clearTimeout(timer);
      setFinding(false);
    }
  }
  async function save(a: Address) {
    if (busy || finding) return;
    const item = {
      ...a,
      id: a.id || Date.now().toString(36),
      label: a.label.trim(),
      house: a.house.trim(),
      building: a.building.trim(),
      unit: a.unit.trim(),
      zone: a.zone.trim(),
    };
    if (!complete(item)) {
      setError('Select your region through barangay, then add a house number or both building and unit.');
      return;
    }
    setBusy(true);
    try {
      await saveAddress(item);
      if (session?.user.user_metadata.location_prompt_pending)
        void supabase.auth.updateUser({ data: { location_prompt_pending: false } });
      if (!gate) back();
    } catch {
      setError('Could not save this address. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  const body = { color: c.mutedForeground, fontSize: 13, lineHeight: 20 };
  const section = { color: c.primary, fontWeight: '800' as const, fontSize: 11, letterSpacing: 1.2, marginTop: 6 };
  return (
    <Page>
      <KeyboardAwareScrollViewCompat
        key={draft ? 'edit' : 'list'}
        bottomOffset={80}
        contentContainerStyle={styles.content}
      >
        <View style={styles.row}>
          {required ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => signOut().catch(() => setError('Could not log out. Try again.'))}
            >
              <Text style={{ color: c.primary, fontWeight: '700' }}>Log out</Text>
            </Pressable>
          ) : (
            <IconButton
              icon="chevron-left"
              accessibilityLabel="Back"
              onPress={() => (draft ? (setDraft(null), setError(''), setNotice('')) : back())}
            />
          )}
          <Text style={{ ...section, marginTop: 0 }}>GIBO / SERVICE ADDRESS</Text>
        </View>
        <View style={{ gap: 7 }}>
          <Text style={{ color: c.foreground, fontSize: 26, fontWeight: '800' }}>
            {required
              ? 'Where do you need service?'
              : draft
                ? draft.id
                  ? 'Edit address'
                  : 'Add an address'
                : 'Your addresses'}
          </Text>
          <Text style={body}>
            {draft
              ? 'Confirm the address to see providers who serve it. You can also book for someone else.'
              : 'Choose a service address. Existing bookings keep their original address.'}
          </Text>
        </View>
        {localBook && <Text style={body}>Addresses are saved on this device only.</Text>}
        {draft ? (
          <>
            <Pressable
              accessibilityRole="button"
              disabled={finding || busy}
              onPress={gps}
              style={[styles.row, { backgroundColor: c.accent, padding: 15, borderRadius: 18 }]}
            >
              <View style={{ backgroundColor: c.primary, borderRadius: 14, padding: 11 }}>
                <Feather name="crosshair" size={21} color="#fff" />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: c.primary, fontWeight: '800' }}>
                  {finding ? 'Finding your location…' : 'Use my current location'}
                </Text>
                <Text style={{ color: c.mutedForeground, fontSize: 12 }}>One-time GPS suggestion</Text>
              </View>
              <Feather name="chevron-right" size={18} color={c.primary} />
            </Pressable>
            {!!notice && (
              <Text accessibilityLiveRegion="polite" style={body}>
                {notice}
              </Text>
            )}
            <View
              pointerEvents={finding || busy ? 'none' : 'auto'}
              style={{ gap: 15, opacity: finding ? 0.6 : 1 }}
            >
              <Text style={section}>01 SERVICE AREA</Text>
              <PlacePicker
                label="Region"
                options={regions}
                value={region}
                onPick={(name) => {
                  setRegion(name);
                  setProvince(places.some((p) => p.region === name && p.province) ? '' : independent);
                  patch({ code: '', barangay: '' });
                }}
              />
              {provinces.length !== 1 && (
                <PlacePicker
                  label="Province"
                  disabled={!region}
                  options={provinces}
                  value={province}
                  onPick={(name) => {
                    setProvince(name);
                    patch({ code: '', barangay: '' });
                  }}
                />
              )}
              <PlacePicker
                label="City or municipality"
                disabled={!cities.length}
                options={cities.map((p) => p.city)}
                value={place?.city || ''}
                onPick={(name) => patch({ code: cities.find((p) => p.city === name)!.code, barangay: '' })}
              />
              <PlacePicker
                label="Barangay"
                disabled={!place}
                options={place?.barangays || []}
                value={draft.barangay}
                onPick={(barangay) => patch({ barangay })}
              />
              <Text style={section}>02 ADDRESS DETAILS</Text>
              <FormField
                label="Zone or subdivision (optional)"
                placeholder="e.g. Zone 2, Sunrise Village"
                value={draft.zone}
                onChangeText={(zone) => patch({ zone })}
                maxLength={120}
              />
              <View style={styles.row}>
                {['House', 'Building'].map((name, i) => {
                  const active = building === !!i;
                  return (
                    <Pressable
                      key={name}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      onPress={() => {
                        if (!active) {
                          setBuilding(!!i);
                          patch({ building: '', house: '', unit: '' });
                        }
                      }}
                      style={[
                        styles.choice,
                        {
                          backgroundColor: active ? c.accent : c.card,
                          borderColor: active ? c.primary : c.border,
                        },
                      ]}
                    >
                      <Feather name={i ? 'layers' : 'home'} color={active ? c.primary : c.foreground} size={17} />
                      <Text style={{ color: active ? c.primary : c.foreground, fontWeight: '700' }}>{name}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {building ? (
                <>
                  <FormField
                    label="Building name"
                    placeholder="Building or condominium"
                    value={draft.building}
                    onChangeText={(building) => patch({ building })}
                    maxLength={100}
                  />
                  <FormField
                    label="Unit number"
                    placeholder="e.g. 4B"
                    value={draft.unit}
                    onChangeText={(unit) => patch({ unit })}
                    maxLength={50}
                  />
                </>
              ) : (
                <FormField
                  label="House number and street"
                  placeholder="e.g. 12 Mabini Street"
                  value={draft.house}
                  onChangeText={(house) => patch({ house })}
                  maxLength={140}
                />
              )}
              <FormField
                label="Address label (optional)"
                placeholder="Home, Work, Family…"
                value={draft.label}
                onChangeText={(label) => patch({ label })}
                maxLength={40}
              />
              {complete({ ...draft, id: 'preview' }) && (
                <Text
                  style={[body, { backgroundColor: c.accent, padding: 15, borderRadius: 14, color: c.foreground }]}
                >
                  {addressText(draft)}
                </Text>
              )}
            </View>
          </>
        ) : (
          <>
            {addresses.map((a, i) => (
              <View
                key={a.id}
                style={[
                  styles.row,
                  {
                    padding: 15,
                    borderRadius: 18,
                    borderWidth: 1,
                    borderColor: i ? c.border : c.primary,
                    backgroundColor: i ? c.card : c.accent,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: !i }}
                  disabled={busy}
                  onPress={() => (i ? save(a) : back())}
                  style={{ flex: 1, gap: 6 }}
                >
                  <Text style={{ color: c.primary, fontWeight: '800' }}>
                    {a.label || byCode.get(a.code)?.city}
                    {!i ? '  ·  Selected' : ''}
                  </Text>
                  <Text style={{ ...body, color: c.foreground }}>{addressText(a)}</Text>
                </Pressable>
                <IconButton
                  icon="edit-2"
                  accessibilityLabel={`Edit ${a.label || a.barangay}`}
                  onPress={() => edit(a)}
                />
              </View>
            ))}
          </>
        )}
        {!!error && (
          <Text accessibilityRole="alert" style={{ color: c.destructive }}>
            {error}
          </Text>
        )}
        <ActionButton
          label={busy ? 'Saving…' : draft ? 'Save and use address' : 'Add another address'}
          disabled={busy || finding}
          icon={draft ? 'check' : 'plus'}
          onPress={() => (draft ? save(draft) : edit(blank))}
        />
      </KeyboardAwareScrollViewCompat>
    </Page>
  );
}
const styles = StyleSheet.create({
  content: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48, gap: 18 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  choice: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
  },
});
