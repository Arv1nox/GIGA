import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { useMarketplace } from '@/context/MarketplaceContext';
import { categories } from '@/constants/marketplace';

import { CategoryTile, EmptyState, IconButton, Page, SearchField, ServiceCard, SectionHeading, uiStyles } from '@/components/MarketplaceUI';

export default function ExploreScreen() {
  const colors = useColors();
  const params = useLocalSearchParams<{ category?: string }>();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(params.category ?? '');
  const { favorites, toggleFavorite, location, nearby: allServices, refreshServices } = useMarketplace();

  // Tabs stay mounted, so follow the category from Shop each time it changes (and clear it when none is passed).
  useEffect(() => {
    setSelected(params.category ?? '');
  }, [params.category]);

  // Pull the latest provider services whenever this tab comes into view.
  // (refreshServices changes whenever the marketplace state does, so keep it in a ref to avoid a refresh loop.)
  const refreshRef = useRef(refreshServices);
  refreshRef.current = refreshServices;
  useFocusEffect(useCallback(() => {
    void refreshRef.current();
  }, []));
  const visible = useMemo(() => allServices.filter((service) => {
    const matchesQuery = `${service.title} ${service.subtitle} ${service.provider}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (!selected || service.category === selected);
  }), [allServices, query, selected]);

  return (
    <Page tabbed>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[uiStyles.scrollContent, { paddingTop: 10, paddingBottom: 104 }]}>
        <View style={styles.heading}>
          <View>
            <Text style={[styles.eyebrow, { color: colors.primary }]}>YOUR LOCAL DIRECTORY</Text>
            <Text style={[styles.title, { color: colors.foreground }]}>Find services</Text>
          </View>
          <IconButton icon="sliders" accessibilityLabel="Clear filters" onPress={() => { setQuery(''); setSelected(''); }} />
        </View>
        <SearchField value={query} onChangeText={setQuery} onClear={() => setQuery('')} placeholder="What does your home need?" />
        <View style={styles.section}>
          <SectionHeading title="Categories" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 18 }}>
            {categories.map((category) => (
              <CategoryTile
                key={category.id}
                category={category}
                selected={selected === category.id}
                onPress={() => setSelected(selected === category.id ? '' : category.id)}
              />
            ))}
          </ScrollView>
        </View>
        <View style={styles.listHeading}>
          <SectionHeading title={selected ? `${categories.find((item) => item.id === selected)?.title ?? 'Services'}` : 'All services'} />
          <Text style={[styles.resultCount, { color: colors.mutedForeground }]}>{visible.length} services</Text>
        </View>
        {visible.length > 0 ? (
          <View style={styles.grid}>
            {visible.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                width="48%"
                favorite={favorites.includes(service.id)}
                onPress={() => router.push({ pathname: '/service/[id]', params: { id: service.id } })}
                onToggleFavorite={() => toggleFavorite(service.id)}
              />
            ))}
          </View>
        ) : (
          allServices.length === 0
            ? <EmptyState icon="search" title="No services at this address" message="Try a different address or check back later." action="Change address" onAction={() => router.push('/location')} />
            : <EmptyState icon="search" title="No matching services" message="Try another search or clear the category filter." action="Clear filters" onAction={() => { setQuery(''); setSelected(''); }} />
        )}
        <View style={[styles.hint, { backgroundColor: colors.accent }]}>
          <Feather name="map-pin" size={14} color={colors.primary} />
          <Text style={[styles.hintText, { color: colors.foreground }]}>Serving {location}</Text>
        </View>
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 17 },
  eyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  title: { fontSize: 25, fontWeight: '800', letterSpacing: -0.7 },
  section: { marginTop: 24, marginBottom: 22 },
  newSection: { marginBottom: 22 },
  listHeading: { marginBottom: 2 },
  resultCount: { fontSize: 11, marginTop: -8, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 15, marginTop: 19 },
  hintText: { fontSize: 11, fontWeight: '600' },
});