import React from 'react';
import { View, Text } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { formatPrice, type BookingItem } from '@/constants/marketplace';

export function BookingLines({
  record,
}: {
  record: { id: string; items?: BookingItem[]; notes?: string; customerName?: string; customerPhone?: string };
}) {
  const c = useColors();
  const { items, notes } = record;
  if (!items?.length) return null;
  return (
    <View style={{ backgroundColor: c.accent, padding: 12, gap: 7, borderRadius: 14 }}>
      <Text selectable style={{ fontSize: 11, color: c.mutedForeground }}>
        Booking ID · {record.id}
      </Text>
      <Text style={{ fontSize: 13, color: c.foreground, fontWeight: '700' }}>
        {[record.customerName, record.customerPhone].filter(Boolean).join(' · ')}
      </Text>
      <Text style={{ color: c.primary, fontWeight: '800', fontSize: 12 }}>
        {items.length} {items.length === 1 ? 'service · listed price' : 'services'}
      </Text>
      {items.map((item) => (
        <View key={item.service_id} style={{ flexDirection: 'row', gap: 8 }}>
          <Text style={{ color: c.foreground, flex: 1, fontSize: 13 }}>{item.title}</Text>
          <Text style={{ color: c.foreground, fontWeight: '700', fontSize: 13 }}>{formatPrice(item.price)}</Text>
        </View>
      ))}
      {!!notes && <Text style={{ color: c.foreground, fontSize: 13 }}>Instructions: {notes}</Text>}
    </View>
  );
}
