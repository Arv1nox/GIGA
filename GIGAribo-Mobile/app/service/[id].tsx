import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { Alert } from '@/lib/alert';
import { useColors } from '@/hooks/useColors';
import { useMarketplace } from '@/context/MarketplaceContext';
import { useAuth } from '@/context/AuthContext';
import { categories, formatPrice, getProvider, getService, type CheckoutDetails, type ServiceRequest } from '@/constants/marketplace';
import { ActionButton, HeartButton, IconButton, Page, ServiceImage, uiStyles } from '@/components/MarketplaceUI';
import { RequestCheckout } from '@/components/RequestCheckout';
import { ServiceReviewsModal } from '@/components/ServiceReviewsModal';
import { StartChatSheet } from '@/components/StartChatSheet';

export default function ServiceDetailScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { favorites, toggleFavorite, bookServiceDirectly, startChatRequest, hydrated, customServices, location } = useMarketplace();
  // customServices is read so this screen re-renders when the shared list refreshes.
  void customServices;
  const { session } = useAuth();
  const service = getService(id);
  const [area, setArea] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState<'checkout' | 'success' | null>(null);
  const [placedRequest, setPlacedRequest] = useState<ServiceRequest | null>(null);
  const [reviewsOpen, setReviewsOpen] = useState(false);

  // Fall back to the home tab when there is nothing to go back to (e.g. page reloaded on web).
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/shop');
  };

  if (!service) {
    return (
      <Page>
        <View style={styles.missing}>
          <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={goBack} />
          {!hydrated ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <>
              <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: '800' }}>Service not found</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>It may have been removed by the provider.</Text>
              <ActionButton label="Browse services" onPress={() => router.replace('/(tabs)/explore')} />
            </>
          )}
        </View>
      </Page>
    );
  }

  const category = categories.find((item) => item.id === service.category);
  const provider = getProvider(service.provider);
  const paused = service.active === false;
  // Only the provider who added a service can edit it.
  const isOwner = Boolean(session && service.ownerId && service.ownerId === session.user.id);
  const chosenArea = area ?? location ?? (service.serviceAreas.length === 1 ? service.serviceAreas[0] : null);
  const serviceLocationOptions = Array.from(new Set([location, ...service.serviceAreas].filter(Boolean)));

  function openBooking() {
    if (!service) return;
    if (isOwner) {
      Alert.alert('Your own service', 'You cannot book your own listing. Use Edit service to update it.');
      return;
    }
    if (!chosenArea) {
      Alert.alert('Choose an area', 'Pick the barangay or town where you need this service.');
      return;
    }
    if (!session) {
      router.push({ pathname: '/login', params: { redirect: `/service/${service.id}` } });
      return;
    }
    if (!service.ownerId || service.synced === false) {
      Alert.alert('Provider not reachable yet', 'This provider\'s listing is not online yet, so booking is not available.');
      return;
    }
    if (service.flexible) {
      setChatOpen(true);
    } else {
      setPlacedRequest(null);
      setBookingMode('checkout');
    }
  }

  async function placeDirectBooking(details: CheckoutDetails) {
    if (!service) return;
    const created = await bookServiceDirectly(service.id, chosenArea ?? undefined, details);
    setPlacedRequest(created);
    setBookingMode('success');
  }

  async function startChat(firstMessage: string) {
    if (!service) return;
    const { requestId, messageSent } = await startChatRequest(service.id, chosenArea ?? undefined, firstMessage);
    setChatOpen(false);
    if (!messageSent && firstMessage.trim()) Alert.alert('Message not sent', 'The chat is open, but your first message did not go through. Please send it again.');
    router.push({ pathname: '/chat/[id]', params: { id: requestId } });
  }

  const draftRequest: ServiceRequest = placedRequest ?? {
    id: 'draft',
    serviceId: service.id,
    serviceArea: chosenArea ?? undefined,
    createdAt: new Date().toISOString(),
    status: 'Pending checkout',
  };

  return (
    <Page>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[uiStyles.scrollContent, { paddingTop: 12, paddingBottom: 30 }]}>
        <View style={styles.topBar}>
          <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={goBack} />
          <HeartButton favorite={favorites.includes(service.id)} onPress={() => toggleFavorite(service.id)} inactiveColor={colors.mutedForeground} />
        </View>

        <ServiceImage service={service} style={styles.hero} />

        <View style={styles.header}>
          {category ? (
            <View style={[styles.categoryPill, { backgroundColor: colors.accent }]}>
              <Feather name={category.icon as React.ComponentProps<typeof Feather>['name']} size={12} color={colors.primary} />
              <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: '700' }}>{category.title}</Text>
            </View>
          ) : null}
          {service.flexible ? (
            <View style={[styles.categoryPill, { backgroundColor: colors.accent }]}>
              <Feather name="clock" size={12} color={colors.primary} />
              <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: '700' }}>Flexible schedule · by commission</Text>
            </View>
          ) : null}
          <Text style={[styles.title, { color: colors.foreground }]}>{service.title}</Text>
          {service.subtitle && service.subtitle !== service.title ? (
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{service.subtitle}</Text>
          ) : null}
          <View style={styles.metaRow}>
            <Text style={[styles.price, { color: colors.foreground }]}>From {formatPrice(service.price)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="See ratings and reviews" onPress={() => setReviewsOpen(true)} style={styles.rating}>
              <Feather name="star" size={14} color="#F3A64C" />
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '700' }}>
                {service.reviews > 0 ? `${service.rating.toFixed(1)} (${service.reviews})` : 'New'}
              </Text>
              <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
            </Pressable>
          </View>
        </View>

        {isOwner ? (
          <View style={[styles.ownerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800' }}>This is your service</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 2 }}>Update the photo, price, areas or details.</Text>
            </View>
            <ActionButton
              label="Edit service"
              icon="edit-2"
              onPress={() => router.push({ pathname: '/add-service', params: { id: service.id } })}
              style={styles.ownerButton}
            />
          </View>
        ) : null}

        {paused ? (
          <View style={[styles.notice, { backgroundColor: colors.accent }]}>
            <Feather name="pause-circle" size={16} color={colors.primary} />
            <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: '600', flex: 1 }}>This service is paused, so customers can&apos;t see it right now.</Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${service.provider}`}
          onPress={() => provider && router.push({ pathname: '/provider/[id]', params: { id: provider.id } })}
          style={[styles.providerCard, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.providerIcon, { backgroundColor: colors.accent }]}>
            <Feather name={(provider?.icon ?? 'briefcase') as React.ComponentProps<typeof Feather>['name']} size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.mutedForeground, fontSize: 10, fontWeight: '800', letterSpacing: 1 }}>PROVIDER</Text>
            <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 14, fontWeight: '800', marginTop: 2 }}>{service.provider}</Text>
            <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 2 }}>Available near {service.area}</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
        </Pressable>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Where should the provider go?</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16 }}>
            Use your saved address or choose another area. The provider will confirm availability.
          </Text>
          <View style={styles.chips}>
            {serviceLocationOptions.map((item) => {
              const selected = chosenArea === item;
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setArea(item)}
                  style={[styles.chip, { backgroundColor: selected ? colors.navy : colors.accent }]}
                >
                  <Feather name="map-pin" size={11} color={selected ? '#FFFFFF' : colors.primary} />
                  <Text style={{ color: selected ? '#FFFFFF' : colors.foreground, fontSize: 11, fontWeight: '600' }}>{item}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ marginTop: 24 }}>
          <ActionButton
            label={service.flexible ? 'Chat with provider' : 'Book service'}
            icon={service.flexible ? 'message-circle' : 'calendar'}
            disabled={paused || isOwner}
            onPress={openBooking}
          />
          <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 10 }}>
            {service.flexible
              ? 'Tell the provider when you want it done. They will send you the final date, time and price to confirm.'
              : 'Pick an available date and time. The provider will confirm your booking and you pay after the service.'}
          </Text>
        </View>
      </ScrollView>
      {bookingMode ? (
        <RequestCheckout
          request={draftRequest}
          service={service}
          mode={bookingMode}
          onClose={() => {
            const wasSuccess = bookingMode === 'success';
            setBookingMode(null);
            if (wasSuccess) router.push({ pathname: '/(tabs)/requests', params: { tab: 'pending' } });
          }}
          onBackHome={() => { setBookingMode(null); router.push('/(tabs)/shop'); }}
          onPlace={placeDirectBooking}
          onCancel={async () => { setBookingMode(null); }}
          onRemove={async () => { setBookingMode(null); }}
        />
      ) : null}
      {chatOpen ? <StartChatSheet service={service} area={chosenArea} onClose={() => setChatOpen(false)} onStart={startChat} /> : null}
      {reviewsOpen ? (
        <ServiceReviewsModal
          serviceId={service.id}
          serviceTitle={service.title}
          rating={service.rating}
          reviews={service.reviews}
          hasReviews={Boolean(service.ownerId)}
          onClose={() => setReviewsOpen(false)}
        />
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, padding: 22, gap: 18 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  hero: { width: '100%', aspectRatio: 4 / 3, borderRadius: 22, overflow: 'hidden' },
  header: { marginTop: 16, gap: 6 },
  categoryPill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  price: { fontSize: 18, fontWeight: '800' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ownerCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12, marginTop: 14 },
  ownerButton: { minHeight: 40, paddingHorizontal: 14 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, borderRadius: 14, marginTop: 14 },
  providerCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 18, padding: 12, marginTop: 18 },
  providerIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  section: { marginTop: 22, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 7 },
});