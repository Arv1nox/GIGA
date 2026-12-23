import { PlacePicker } from '@/components/PlacePicker';
import { cityLabel, places, parseAreas } from '@/lib/addresses';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, FormField, IconButton, Page } from '@/components/MarketplaceUI';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useMarketplace } from '@/context/MarketplaceContext';
import { useAuth } from '@/context/AuthContext';
import { ALL_DAYS, categories, guessCategory, DEFAULT_WORK_END, DEFAULT_WORK_START, WEEKDAYS, formatPrice, formatTime, formatWorkingDays, getWorkingDays, getWorkingHours } from '@/constants/marketplace';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

const cityOptions = places.map(cityLabel).sort();
const PRICE_IDEAS = [500, 850, 1200, 2000];
const DAY_SHORTCUTS: { label: string; days: number[] }[] = [
  { label: 'Every day', days: ALL_DAYS },
  { label: 'Mon to Fri', days: [1, 2, 3, 4, 5] },
  { label: 'Mon to Sat', days: [1, 2, 3, 4, 5, 6] },
  { label: 'Weekends', days: [6, 0] },
];

const pad2 = (value: number) => String(value).padStart(2, '0');

/** "8", "01", PM -> minutes after midnight (13:01 = 781). Returns null while the boxes hold something that is not a time yet. */
function parseTime(hourText: string, minuteText: string, pm: boolean) {
  if (!/^\d{1,2}$/.test(hourText) || !/^\d{1,2}$/.test(minuteText)) return null;
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  return ((hour % 12) + (pm ? 12 : 0)) * 60 + minute;
}

/** A time setting down to the minute: type the hour and minutes (8 : 01) and pick AM or PM. */
function TimeField({ label, minutes, onChange }: { label: string; minutes: number; onChange: (minutes: number) => void }) {
  const colors = useColors();
  const hour24 = Math.floor(minutes / 60);
  const pm = hour24 >= 12;
  const [hourText, setHourText] = useState(String(hour24 % 12 || 12));
  const [minuteText, setMinuteText] = useState(pad2(minutes % 60));

  // Follow outside changes (like opening a saved service) but never rewrite what is being typed.
  useEffect(() => {
    if (parseTime(hourText, minuteText, pm) !== minutes) {
      setHourText(String(hour24 % 12 || 12));
      setMinuteText(pad2(minutes % 60));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minutes]);

  const tidy = () => {
    setHourText(String(hour24 % 12 || 12));
    setMinuteText(pad2(minutes % 60));
  };
  const typeHour = (text: string) => {
    const clean = text.replace(/\D/g, '').slice(0, 2);
    setHourText(clean);
    const next = parseTime(clean, minuteText, pm);
    if (next !== null) onChange(next);
  };
  const typeMinute = (text: string) => {
    const clean = text.replace(/\D/g, '').slice(0, 2);
    setMinuteText(clean);
    const next = parseTime(hourText, clean, pm);
    if (next !== null) onChange(next);
  };
  const pickPeriod = (nextPm: boolean) => {
    const next = parseTime(hourText, minuteText, nextPm);
    onChange(next ?? ((hour24 % 12) + (nextPm ? 12 : 0)) * 60 + (minutes % 60));
  };
  const inputStyle = [styles.timeInput, { backgroundColor: colors.accent, color: colors.foreground }];

  return (
    <View style={[styles.timeCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={{ color: colors.mutedForeground, fontSize: 10, fontWeight: '800', letterSpacing: 1, width: 52 }}>{label.toUpperCase()}</Text>
      <View style={styles.timeControls}>
        <TextInput
          accessibilityLabel={`${label} hour`}
          value={hourText}
          onChangeText={typeHour}
          onBlur={tidy}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          style={inputStyle}
        />
        <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: '800' }}>:</Text>
        <TextInput
          accessibilityLabel={`${label} minutes`}
          value={minuteText}
          onChangeText={typeMinute}
          onBlur={tidy}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          style={inputStyle}
        />
        <View style={[styles.periodBox, { borderColor: colors.border }]}>
          {[false, true].map((isPm) => {
            const selected = pm === isPm;
            return (
              <Pressable
                key={isPm ? 'pm' : 'am'}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => pickPeriod(isPm)}
                style={[styles.periodButton, { backgroundColor: selected ? colors.primary : 'transparent' }]}
              >
                <Text style={{ color: selected ? '#FFFFFF' : colors.mutedForeground, fontSize: 12, fontWeight: '800' }}>{isPm ? 'PM' : 'AM'}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Providers add (or edit) a service customers can find and request. */
export default function AddServiceScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session, isProvider, loading } = useAuth();
  const { addCustomService, updateCustomService, customServices } = useMarketplace();
  const meta = session?.user.user_metadata ?? {};
  const editing = id ? customServices.find((item) => item.id === id && item.ownerId === session?.user.id) : undefined;

  const [title, setTitle] = useState(editing?.title ?? '');
  const [subtitle, setSubtitle] = useState(editing && editing.subtitle !== editing.title ? editing.subtitle : '');
  const [price, setPrice] = useState(editing ? String(editing.price) : '');
  const [area, setArea] = useState(editing?.area ?? String(meta.base_area ?? 'Naga City'));
  const [areas, setAreas] = useState(editing ? editing.serviceAreas.join('; ') : '');
  // Optional photo: starts as the saved one when editing. `imageChanged` is true once a new one is picked or it is removed.
  const [image, setImage] = useState<string | null>(editing?.imageUrl ?? null);
  const [imageType, setImageType] = useState<string | null>(null);
  const [imageChanged, setImageChanged] = useState(false);
  const savedHours = getWorkingHours(editing);
  const [workStart, setWorkStart] = useState(editing ? savedHours.start : DEFAULT_WORK_START * 60);
  const [workEnd, setWorkEnd] = useState(editing ? savedHours.end : DEFAULT_WORK_END * 60);
  // Working hours are kept in minutes after midnight so providers can pick times like 8:01 AM.
  const hoursValid = workEnd - workStart >= 60;
  // Flexible / commission work: no fixed hours or days, customers just send a request.
  const [flexible, setFlexible] = useState(editing?.flexible === true);
  const [workDays, setWorkDays] = useState<number[]>(editing ? getWorkingDays(editing) : ALL_DAYS);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const subtitleRef = useRef<TextInput>(null);
  const priceRef = useRef<TextInput>(null);
  const areaRef = useRef<TextInput>(null);
  const areasRef = useRef<TextInput>(null);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/requests');
  };

  if (!loading && !isProvider) {
    return (
      <Page>
        <View style={styles.gate}>
          <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.replace('/(tabs)/shop')} />
          <Text style={[styles.title, { color: colors.foreground }]}>Provider accounts only</Text>
          <Text style={[styles.copy, { color: colors.mutedForeground, marginTop: 0 }]}>
            Sign in with a provider account to add services. You can register one from the Get started page.
          </Text>
          <ActionButton label="Sign in" onPress={() => router.push('/login')} />
        </View>
      </Page>
    );
  }

  async function pickImage() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.6,
      });
      if (result.canceled || !result.assets[0]) return;
      setImage(result.assets[0].uri);
      setImageType(result.assets[0].mimeType ?? null);
      setImageChanged(true);
    } catch {
      Alert.alert('Could not open photos', 'Allow photo access in your settings and try again.');
    }
  }

  function removeImage() {
    setImage(null);
    setImageType(null);
    setImageChanged(true);
  }

  const amount = Number(price.replace(/[^\d.]/g, ''));
  // No category picker any more: it is worked out from what the provider types.
  const category = guessCategory(title, subtitle) !== 'other' ? guessCategory(title, subtitle) : (editing?.category ?? 'other');
  const chosen = categories.find((item) => item.id === category);
  const businessName = String(meta.business_name ?? '').trim() || String(meta.name ?? '').trim();

  async function saveService() {
    const cleanTitle = title.trim();
    const cleanSubtitle = subtitle.trim();
    const cleanArea = area.trim();
    const serviceAreas = parseAreas(areas);

    if (cleanTitle.length < 3) {
      Alert.alert('Name your service', 'Give your service a short name, for example "Aircon cleaning".');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Add a price', 'Enter the starting price in pesos, for example 850.');
      return;
    }
    if (cleanArea.length < 2) {
      Alert.alert('Add your base area', 'Add the place where you are based, for example Naga City.');
      return;
    }
    if (!flexible && !hoursValid) {
      Alert.alert('Check your working hours', 'Closing time must be at least an hour after opening time.');
      return;
    }
    if (!flexible && workDays.length === 0) {
      Alert.alert('Pick your open days', 'Choose at least one day of the week that you take jobs.');
      return;
    }
    if (!session || isSubmitting) return;

    const input = {
      title: cleanTitle,
      subtitle: cleanSubtitle || cleanTitle,
      category,
      price: Math.round(amount),
      area: cleanArea,
      serviceAreas: serviceAreas.length > 0 ? serviceAreas : [cleanArea],
      workStart: Math.floor(workStart / 60),
      workEnd: Math.ceil(workEnd / 60),
      workStartMin: workStart,
      workEndMin: workEnd,
      workDays: [...workDays].sort((a, b) => a - b),
      flexible,
      // Only send the photo when it was added or changed (an untouched saved photo stays as it is).
      ...(!editing || imageChanged ? { image, imageType } : {}),
    };

    setIsSubmitting(true);
    try {
      const result = editing
        ? await updateCustomService(editing.id, input)
        : await addCustomService(input, { id: session.user.id, businessName, about: String(meta.about ?? '') });
      const photoNote = image && imageChanged && !/^https?:\/\//.test(('service' in result ? (result as { service: { imageUrl?: string } }).service.imageUrl : undefined) ?? '')
        ? ' The photo could not be uploaded, so only you can see it for now.'
        : '';
      const message = (result.synced
        ? editing
          ? `"${cleanTitle}" was updated for customers.`
          : `"${cleanTitle}" is now listed for customers to find.`
        : `"${cleanTitle}" was saved on this phone only. Customers can't see it until the shared services table is set up in Supabase (supabase/services.sql). You can share it later from My services.`) + photoNote;
      Alert.alert(editing ? 'Service updated' : 'Service added', message, [{ text: 'OK', onPress: () => router.replace('/(tabs)/requests') }]);
    } catch (error) {
      Alert.alert('Could not save service', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Page>
      <KeyboardAwareScrollViewCompat contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bottomOffset={72}>
        <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={goBack} />
        <View style={styles.logo}><BrandMark /></View>
        <Text style={[styles.title, { color: colors.foreground }]}>{editing ? 'Edit service' : 'Add a service'}</Text>
        <Text style={[styles.copy, { color: colors.mutedForeground }]}>Tell customers what you offer and where.</Text>

        <View style={[styles.preview, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.previewIcon, { backgroundColor: colors.accent }]}>
            <Feather name={(chosen?.icon ?? 'briefcase') as FeatherName} size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.mutedForeground, fontSize: 10, fontWeight: '800', letterSpacing: 1 }}>HOW CUSTOMERS WILL SEE IT</Text>
            <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 15, fontWeight: '800' }}>{title.trim() || 'Your service name'}</Text>
            <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 12 }}>{businessName || 'Your business'} · {area.trim() || 'Your area'}</Text>
          </View>
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '800' }}>{Number.isFinite(amount) && amount > 0 ? formatPrice(Math.round(amount)) : '₱—'}</Text>
        </View>

        <View style={{ gap: 9 }}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Photo (optional)</Text>
          {image ? (
            <View style={[styles.photoBox, { borderColor: colors.border }]}>
              <Image source={{ uri: image }} style={styles.photo} resizeMode="cover" />
              <View style={styles.photoActions}>
                <Pressable accessibilityRole="button" onPress={() => void pickImage()} style={[styles.photoButton, { backgroundColor: colors.card }]}>
                  <Feather name="refresh-cw" size={13} color={colors.foreground} />
                  <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: '700' }}>Change</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={removeImage} style={[styles.photoButton, { backgroundColor: colors.card }]}>
                  <Feather name="trash-2" size={13} color={colors.destructive} />
                  <Text style={{ color: colors.destructive, fontSize: 12, fontWeight: '700' }}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add a photo"
              onPress={() => void pickImage()}
              style={[styles.photoEmpty, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Feather name="image" size={22} color={colors.primary} />
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '700' }}>Add a photo</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>Without one, a simple illustration is shown.</Text>
            </Pressable>
          )}
        </View>

        <View style={{ gap: 7 }}>
          <FormField
            label="Add your service here"
            value={title}
            onChangeText={setTitle}
            placeholder="Type the service you offer"
            autoCapitalize="sentences"
            returnKeyType="next"
            onSubmitEditing={() => subtitleRef.current?.focus()}
            submitBehavior="submit"
          />
          <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16, opacity: 0.6 }}>
            Examples: Aircon cleaning, Tutoring, Photography, Motorcycle repair, Haircut at home, Event hosting, Laundry pickup
          </Text>
        </View>
        <FormField
          label="Short description"
          value={subtitle}
          onChangeText={setSubtitle}
          placeholder="Window and split-type units"
          inputRef={subtitleRef}
          returnKeyType="next"
          onSubmitEditing={() => priceRef.current?.focus()}
          submitBehavior="submit"
        />

        <View style={{ gap: 9 }}>
          <FormField
            label="Starting price (₱)"
            value={price}
            onChangeText={setPrice}
            placeholder="850"
            keyboardType="number-pad"
            maxLength={7}
            inputRef={priceRef}
            returnKeyType="next"
            onSubmitEditing={() => areaRef.current?.focus()}
            submitBehavior="submit"
          />
          <View style={styles.chips}>
            {PRICE_IDEAS.map((idea) => (
              <Pressable
                key={idea}
                accessibilityRole="button"
                onPress={() => setPrice(String(idea))}
                style={[styles.priceChip, { backgroundColor: Number(price) === idea ? colors.accent : colors.card, borderColor: Number(price) === idea ? colors.primary : colors.border }]}
              >
                <Text style={{ color: Number(price) === idea ? colors.primary : colors.mutedForeground, fontSize: 12, fontWeight: '700' }}>{formatPrice(idea)}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <FormField
          label="Where are you based?"
          value={area}
          onChangeText={setArea}
          placeholder="Naga City"
          autoCapitalize="words"
          inputRef={areaRef}
          returnKeyType="next"
          onSubmitEditing={() => areasRef.current?.focus()}
          submitBehavior="submit"
        />
        <PlacePicker label="Find your base city" value="" options={cityOptions} onPick={setArea} />
        <FormField
          label="Barangays or towns you cover"
          value={areas}
          onChangeText={setAreas}
          placeholder="Abella; Triangulo; Pili, Camarines Sur"
          autoCapitalize="words"
          inputRef={areasRef}
          returnKeyType="go"
          onSubmitEditing={saveService}
        />

        <Text style={{color:colors.mutedForeground,fontSize:12,lineHeight:18}}>Separate areas with semicolons. Bare barangay names refer to your base city. Leave blank to cover only your base area.</Text>
        <PlacePicker label="Add a city to coverage" options={cityOptions} value="" onPick={city=>setAreas(old=>old.trim()?`${old.trim()}; ${city}`:city)} />
        <View style={{ gap: 10 }}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>How do you take jobs?</Text>
          {[
            { value: false, icon: 'calendar' as const, title: 'Fixed schedule', copy: 'Customers pick a date and time inside your working hours.' },
            { value: true, icon: 'edit-3' as const, title: 'Flexible / commission', copy: 'No set hours. Customers send a request and you agree the details, date and price together.' },
          ].map((option) => {
            const selected = flexible === option.value;
            return (
              <Pressable
                key={option.title}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setFlexible(option.value)}
                style={[styles.modeCard, { backgroundColor: selected ? colors.accent : colors.card, borderColor: selected ? colors.primary : colors.border }]}
              >
                <View style={[styles.previewIcon, { backgroundColor: colors.card, width: 36, height: 36, borderRadius: 12 }]}>
                  <Feather name={option.icon} size={16} color={colors.primary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800' }}>{option.title}</Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 15 }}>{option.copy}</Text>
                </View>
                <Feather name={selected ? 'check-circle' : 'circle'} size={18} color={selected ? colors.primary : colors.mutedForeground} />
              </Pressable>
            );
          })}
          {flexible ? (
            <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
              Good for entrepreneurs and made-to-order work. You can switch back to a fixed schedule any time by editing the service.
            </Text>
          ) : null}
        </View>

        {flexible ? null : (
          <>
        <View style={{ gap: 10 }}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Working hours</Text>
          <TimeField label="Opens" minutes={workStart} onChange={setWorkStart} />
          <TimeField label="Closes" minutes={workEnd} onChange={setWorkEnd} />
          {hoursValid ? (
            <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
              Customers can book hourly times starting {formatTime(workStart)}; the last one starts an hour before you close at {formatTime(workEnd)}.
            </Text>
          ) : (
            <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 11, fontWeight: '700' }}>
              Closing time must be at least an hour after opening time.
            </Text>
          )}
        </View>

        <View style={{ gap: 10 }}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Open on these days</Text>
          <View style={styles.dayRow}>
            {WEEKDAYS.map((day) => {
              const selected = workDays.includes(day.id);
              return (
                <Pressable
                  key={day.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${day.short} ${selected ? 'open' : 'closed'}`}
                  onPress={() => setWorkDays((days) => (days.includes(day.id) ? days.filter((item) => item !== day.id) : [...days, day.id]))}
                  style={[styles.dayChip, { backgroundColor: selected ? colors.primary : colors.card, borderColor: selected ? colors.primary : colors.border }]}
                >
                  <Text style={{ color: selected ? '#FFFFFF' : colors.mutedForeground, fontSize: 12, fontWeight: '800' }}>{day.short}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.chips}>
            {DAY_SHORTCUTS.map((shortcut) => {
              const active = shortcut.days.length === workDays.length && shortcut.days.every((day) => workDays.includes(day));
              return (
                <Pressable
                  key={shortcut.label}
                  accessibilityRole="button"
                  onPress={() => setWorkDays(shortcut.days)}
                  style={[styles.priceChip, { backgroundColor: active ? colors.accent : colors.card, borderColor: active ? colors.primary : colors.border }]}
                >
                  <Text style={{ color: active ? colors.primary : colors.mutedForeground, fontSize: 12, fontWeight: '700' }}>{shortcut.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
            {workDays.length > 0 ? `Open ${formatWorkingDays(workDays)}. Other days stay greyed out for customers.` : 'Select at least one day.'}
          </Text>
        </View>

          </>
        )}

        <ActionButton
          label={isSubmitting ? 'Saving...' : editing ? 'Save changes' : 'Add service'}
          icon={editing ? 'check' : 'plus'}
          onPress={saveService}
          disabled={isSubmitting}
        />
      </KeyboardAwareScrollViewCompat>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 23, paddingTop: 9, paddingBottom: 28, gap: 16 },
  gate: { flex: 1, paddingHorizontal: 23, paddingTop: 9, gap: 16 },
  logo: { alignItems: 'center', marginTop: 7, marginBottom: 4 },
  title: { fontSize: 25, fontWeight: '800' },
  copy: { fontSize: 13, marginTop: -10 },
  label: { fontSize: 12, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 9 },
  modeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 16, padding: 12 },
  timeCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  timeControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timeInput: { width: 46, height: 40, borderRadius: 12, textAlign: 'center', fontSize: 16, fontWeight: '800', paddingVertical: 0 },
  periodBox: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, overflow: 'hidden', marginLeft: 4 },
  periodButton: { height: 38, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center' },
  dayRow: { flexDirection: 'row', gap: 6 },
  dayChip: { flex: 1, height: 40, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  priceChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 6 },
  photoEmpty: { alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderStyle: 'dashed', borderRadius: 16, paddingVertical: 22 },
  photoBox: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 4 / 3 },
  photoActions: { position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', gap: 8 },
  photoButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 7 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12 },
  previewIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});