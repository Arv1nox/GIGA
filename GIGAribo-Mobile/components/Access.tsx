import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Redirect, usePathname } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useMarketplace } from '@/context/MarketplaceContext';
import { useColors } from '@/hooks/useColors';
import { AddressScreen } from '@/components/AddressScreen';
import { ActionButton, Page } from '@/components/MarketplaceUI';

// Render the gate instead of mounting protected screens. The original route (including
// deep-link params) stays in place and resumes only after a successful save.
export function Access({ name, children }: { name: string; children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const { bookReady, bookError, retryBook, hydrated, addresses, signOut } = useMarketplace();
  const path = usePathname();
  const hadSession = React.useRef(false);
  if (session) hadSession.current = true;
  const c = useColors();
  if (name === 'welcome') return <Redirect href="/login" />;
  if (
    ['index', 'register', 'register-provider', 'login', 'signin', 'forgot-password', 'terms', 'verify'].includes(
      name,
    )
  )
    return children;
  if (loading) return null;
  if (!session)
    return <Redirect href={{ pathname: '/login', params: hadSession.current ? {} : { redirect: path } }} />;
  if (bookError)
    return (
      <Page>
        <View style={{ padding: 24, gap: 18 }}>
          <Text style={{ color: c.foreground }}>Could not load your saved addresses. Check your connection.</Text>
          <ActionButton label="Try again" onPress={retryBook} />
          <ActionButton secondary label="Log out" onPress={() => void signOut()} />
        </View>
      </Page>
    );
  if (!bookReady || !hydrated)
    return (
      <Page>
        <ActivityIndicator style={{ flex: 1 }} color={c.primary} />
      </Page>
    );
  if (!addresses.length) return <AddressScreen key={session.user.id} gate />;
  return children;
}
