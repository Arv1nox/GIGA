import { RequestCheckout } from '@/components/RequestCheckout';
import { useAuth } from '@/context/AuthContext';
import {
  commonSchedule,
  manilaNow,
  subtotal,
  formatPrice,
  type Service,
  type ServiceRequest,
} from '@/constants/marketplace';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { useMarketplace } from '@/context/MarketplaceContext';
import {
  getProviderById,
  getProviderLocations,
  getProviderServices,
  getProviderStats,
} from '@/constants/marketplace';
import { ActionButton, IconButton, Page, ServiceRow, uiStyles } from '@/components/MarketplaceUI';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

export default function ProviderProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Profile key={id} id={id} />;
}
function Profile({ id }: { id: string }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { favorites, toggleFavorite, nearby, location, bookSelection, refreshServices } = useMarketplace();
  const [items, setItems] = React.useState<Service[]>([]);
  const [review, setReview] = React.useState(false);
  const [checkout, setCheckout] = React.useState(false);
  const [placed, setPlaced] = React.useState<ServiceRequest>();
  const [loading, setLoading] = React.useState(true);
  const scroll = React.useRef<ScrollView>(null);
  function reload() {
    setLoading(true);
    void refreshServices().finally(() => setLoading(false));
  }
  React.useEffect(() => {
    reload();
  }, [id]);
  const provider = getProviderById(id);

  // Fall back to the home tab when there is nothing to go back to (e.g. page reloaded on web).
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/shop');
  };

  if (!provider) {
    return (
      <Page>
        <View style={styles.missing}>
          <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={goBack} />
          <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: '800' }}>
            {loading ? 'Loading services…' : 'Provider unavailable'}
          </Text>
          <ActionButton label="Try again" disabled={loading} onPress={reload} />
        </View>
      </Page>
    );
  }

  const stats = getProviderStats(provider.id);
  const offered = getProviderServices(provider.id);
  const locations = getProviderLocations(provider.id);

  const hasFlexible = items.some((s) => s.flexible);
  const allowed = (s: Service) =>
    !!s.ownerId &&
    s.ownerId === provider.id &&
    s.ownerId !== session?.user.id &&
    nearby.some((n) => n.id === s.id && n.price === s.price && n.title === s.title);
  const stale = items.some((s) => !allowed(s));
  const { slots, days } = commonSchedule(items);
  const conflict = !slots.length || !days.length;
  const remove = (id: string) => {
    setItems((old) => old.filter((s) => s.id !== id));
    if (items.length === 1) setReview(false);
  };
  const reset = () => {
    setCheckout(false);
    setPlaced(undefined);
    setItems([]);
    setReview(false);
  };
  const total = subtotal(items);
  const draft: ServiceRequest = {
    id: 'draft',
    serviceId: items[0]?.id,
    serviceArea: location,
    status: 'Pending checkout',
    createdAt: new Date().toISOString(),
  };
  return (
    <Page>
      <ScrollView
        ref={scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[uiStyles.scrollContent, { paddingTop: 12, paddingBottom: 30 }]}
      >
        <IconButton
          icon="chevron-left"
          accessibilityLabel="Back"
          onPress={review ? () => setReview(false) : goBack}
        />
        {review ? (
          <View style={{ gap: 15 }}>
            <Text style={[styles.name, { color: colors.foreground }]}>Review booking</Text>
            <Text style={{ color: colors.primary, fontSize: 17, fontWeight: '800' }}>{provider.name}</Text>
            {items.map((s) => (
              <View
                key={s.id}
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  alignItems: 'center',
                  padding: 12,
                  backgroundColor: colors.card,
                  borderRadius: 16,
                }}
              >
                <Text
                  style={{
                    color: allowed(s) ? colors.foreground : colors.destructive,
                    flex: 1,
                    fontWeight: '700',
                  }}
                >
                  {s.title}
                  {!allowed(s) ? ' · Unavailable or changed' : ''}
                </Text>
                <Text style={{ color: colors.foreground }}>{formatPrice(s.price)}</Text>
                <IconButton icon="trash-2" accessibilityLabel={'Remove ' + s.title} onPress={() => remove(s.id)} />
              </View>
            ))}
            <ActionButton label="Add more services" secondary icon="plus" onPress={() => setReview(false)} />
            <Text style={[styles.body, { color: colors.mutedForeground }]}>
              One visit, one booking. The provider accepts or declines all items together. Cancel and rebook to
              change the selection.
            </Text>
            {items.length > 1 && items.some((s) => s.flexible) && (
              <Text style={{ color: colors.foreground }}>
                Flexible work in a group uses the listed price and your requested time. For a custom quote, request
                it separately.
              </Text>
            )}
          </View>
        ) : (
          <>
            <View style={styles.header}>
              <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
                <Feather name={provider.icon as FeatherName} size={36} color={colors.primary} />
              </View>
              <Text style={[styles.name, { color: colors.foreground }]}>{provider.name}</Text>
              <Text style={[styles.tagline, { color: colors.mutedForeground }]}>{provider.tagline}</Text>
              <View style={styles.pills}>
                <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Feather name="star" size={13} color="#F3A64C" />
                  <Text style={[styles.pillText, { color: colors.foreground }]}>
                    {stats.reviews > 0
                      ? `${stats.rating.toFixed(1)} (${stats.reviews} ${stats.reviews === 1 ? 'rating' : 'ratings'})`
                      : 'No ratings yet'}
                  </Text>
                </View>
                <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Feather name="map-pin" size={13} color={colors.primary} />
                  <Text style={[styles.pillText, { color: colors.foreground }]}>Based in {provider.area}</Text>
                </View>
              </View>
            </View>

            <View style={[styles.statsRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.stat}>
                <Text style={[styles.statValue, { color: colors.foreground }]}>{provider.yearsActive}</Text>
                <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Years active</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
              <View style={styles.stat}>
                <Text style={[styles.statValue, { color: colors.foreground }]}>{stats.services}</Text>
                <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
                  {stats.services === 1 ? 'Service' : 'Services'}
                </Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
              <View style={styles.stat}>
                <Text style={[styles.statValue, { color: colors.foreground }]}>
                  {provider.responseTime.replace('Within ', '')}
                </Text>
                <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Typical reply</Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>About</Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>{provider.about}</Text>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Locations</Text>
              <View style={styles.chips}>
                {locations.map((location) => (
                  <View key={location} style={[styles.chip, { backgroundColor: colors.accent }]}>
                    <Feather name="map-pin" size={11} color={colors.primary} />
                    <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: '600' }}>{location}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                {stats.services === 1 ? 'Service offered' : 'Services offered'}
              </Text>
              <Text style={{ color: colors.mutedForeground }}>
                Select services for one visit, or tap a listing for details.
              </Text>
              <Pressable accessibilityRole="button" onPress={reload}>
                <Text style={{ color: colors.primary, fontWeight: '700', paddingVertical: 8 }}>
                  {loading ? 'Checking services…' : 'Refresh services'}
                </Text>
              </Pressable>
              {!offered.length && <Text style={{ color: colors.foreground }}>No active listings right now.</Text>}
              {offered.map((service) => {
                const selected = items.some((s) => s.id === service.id);
                const disabled =
                  !selected && (!allowed(service) || (items.length > 0 && (hasFlexible || service.flexible)));
                return (
                  <View
                    key={service.id}
                    style={{
                      padding: 9,
                      gap: 8,
                      borderWidth: 1.5,
                      borderRadius: 20,
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.accent : colors.card,
                    }}
                  >
                    <ServiceRow
                      service={service}
                      favorite={favorites.includes(service.id)}
                      onPress={() => router.push({ pathname: '/service/[id]', params: { id: service.id } })}
                      onToggleFavorite={() => toggleFavorite(service.id)}
                    />
                    <Text style={[styles.body, { color: colors.foreground, paddingHorizontal: 6 }]}>
                      {service.subtitle || service.title}
                    </Text>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected, disabled }}
                      disabled={disabled}
                      accessibilityLabel={'Select ' + service.title}
                      onPress={() =>
                        selected
                          ? remove(service.id)
                          : setItems((old) => (old.some((s) => s.id === service.id) ? old : [...old, service]))
                      }
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        minHeight: 44,
                        paddingHorizontal: 8,
                      }}
                    >
                      <Feather
                        name={selected ? 'check-square' : 'square'}
                        size={21}
                        color={disabled ? colors.mutedForeground : colors.primary}
                      />
                      <Text
                        style={{
                          flex: 1,
                          fontWeight: '700',
                          color: disabled ? colors.mutedForeground : colors.primary,
                        }}
                      >
                        {selected
                          ? 'Selected'
                          : disabled
                            ? service.ownerId === session?.user.id
                              ? 'Your listing'
                              : hasFlexible || service.flexible
                                ? 'Flexible work: book separately'
                                : 'Unavailable at this address'
                            : 'Add to booking'}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/location')}
          style={{ marginTop: 14, padding: 14, backgroundColor: colors.accent, borderRadius: 16, gap: 6 }}
        >
          <Text style={{ color: colors.foreground }}>{location}</Text>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>Change address</Text>
        </Pressable>
      </ScrollView>
      <View
        style={{
          padding: 16,
          paddingBottom: insets.bottom,
          gap: 10,
          borderTopWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
        }}
      >
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.foreground, fontSize: 16, fontWeight: '800' }}
        >
          {items.length} selected · Subtotal {formatPrice(total)}
        </Text>
        {(stale || conflict) && (
          <Text accessibilityRole="alert" style={{ color: colors.destructive }}>
            {stale
              ? 'Remove changed or unavailable services in review.'
              : 'No common schedule. Remove an item or book separately.'}
          </Text>
        )}
        <ActionButton
          label={review ? 'Continue to checkout' : 'Review booking'}
          disabled={!items.length || (review && (stale || conflict))}
          onPress={() => {
            if (review) setCheckout(true);
            else {
              setReview(true);
              scroll.current?.scrollTo({ y: 0, animated: false });
            }
          }}
        />
      </View>
      {checkout && items.length > 0 && (
        <RequestCheckout
          service={items[0]}
          selection={items}
          request={placed || draft}
          mode={placed ? 'success' : 'checkout'}
          onPlace={async (details) => {
            setPlaced(await bookSelection(items, location, details));
          }}
          onClose={() => {
            if (placed) {
              reset();
              router.push({ pathname: '/(tabs)/requests', params: { tab: 'pending' } });
            } else {
              setCheckout(false);
              reload();
            }
          }}
          onBackHome={() => {
            reset();
            router.push('/(tabs)/shop');
          }}
          onCancel={async () => setCheckout(false)}
          onRemove={async () => setCheckout(false)}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, padding: 22, gap: 18 },
  header: { alignItems: 'center', gap: 6, marginTop: 4 },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  name: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  tagline: { fontSize: 13, textAlign: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pillText: { fontSize: 11, fontWeight: '700' },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 14,
    marginTop: 20,
  },
  stat: { flex: 1, alignItems: 'center', gap: 3 },
  statValue: { fontSize: 15, fontWeight: '800' },
  statLabel: { fontSize: 10 },
  statDivider: { width: 1, height: 28 },
  section: { marginTop: 22, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  body: { fontSize: 13, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  note: { fontSize: 10, textAlign: 'center', marginTop: 22 },
});
