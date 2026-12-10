import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/context/AuthContext';
import { ActionButton, IconButton, Page } from '@/components/MarketplaceUI';
import { ChatView } from '@/components/ChatView';

/** Chat for one request. Customers and providers both open it here. */
export default function ChatScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading } = useAuth();

  // Fall back to the requests tab when there is nothing to go back to (e.g. page reloaded on web).
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/requests');
  };

  if (!loading && !session) {
    return (
      <Page>
        <View style={styles.gate}>
          <IconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.replace('/(tabs)/shop')} />
          <Text style={{ color: colors.foreground, fontSize: 22, fontWeight: '800' }}>Sign in to chat</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Chats are only open to the customer and provider of a request.</Text>
          <ActionButton label="Sign in" onPress={() => router.push({ pathname: '/login', params: { redirect: `/chat/${id}` } })} />
        </View>
      </Page>
    );
  }

  return (
    <Page>
      {session && id ? <ChatView bookingId={String(id)} myId={session.user.id} onClose={goBack} /> : <View />}
    </Page>
  );
}

const styles = StyleSheet.create({
  gate: { flex: 1, paddingHorizontal: 23, paddingTop: 9, gap: 16 },
});