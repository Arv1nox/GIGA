import React, { useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { normalize } from '@/lib/addresses';
import { IconButton } from './MarketplaceUI';

export function PlacePicker({
  label,
  value,
  options,
  onPick,
  disabled = false,
}: {
  label: string;
  value: string;
  options: string[];
  onPick: (value: string) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const matches = options.filter((item) => normalize(item).includes(normalize(query)));
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  function pick(item: string) {
    onPick(item);
    close();
  }
  return (
    <View style={{ gap: 7 }}>
      <Text style={{ color: c.mutedForeground, fontSize: 12, fontWeight: '700' }}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || 'Choose'}`}
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={{
          minHeight: 50,
          paddingHorizontal: 15,
          gap: 10,
          borderWidth: 1,
          borderColor: open ? c.primary : c.border,
          borderRadius: 14,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: disabled ? c.muted : c.card,
        }}
      >
        <Text style={{ flex: 1, fontSize: 14, color: value ? c.foreground : c.mutedForeground }}>
          {value || `Select ${label.toLowerCase()}`}
        </Text>
        <Feather name="chevron-down" color={disabled ? c.mutedForeground : c.primary} size={17} />
      </Pressable>
      {open && (
        <Modal transparent animationType="fade" onRequestClose={close}>
          <View style={{ flex: 1, justifyContent: 'center', padding: 18, backgroundColor: c.modalScrim }}>
            <Pressable
              accessibilityLabel="Close choices"
              onPress={close}
              style={{ position: 'absolute', inset: 0 }}
            />
            <View
              style={{
                borderRadius: 22,
                padding: 18,
                alignSelf: 'center',
                width: '100%',
                maxWidth: 500,
                height: '72%',
                backgroundColor: c.card,
                gap: 14,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: c.foreground, fontSize: 19, fontWeight: '800' }}>{label}</Text>
                <IconButton icon="x" accessibilityLabel="Close" onPress={close} />
              </View>
              <TextInput
                autoFocus
                accessibilityLabel={`Search ${label}`}
                placeholder="Search by name"
                placeholderTextColor={c.mutedForeground}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => {
                  if (matches.length === 1) pick(matches[0]);
                }}
                style={{
                  backgroundColor: c.muted,
                  color: c.foreground,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  height: 48,
                  fontSize: 16,
                }}
              />
              <FlatList
                data={matches}
                keyboardShouldPersistTaps="handled"
                keyExtractor={(item, index) => item + index}
                ListEmptyComponent={
                  <Text style={{ color: c.mutedForeground }}>No matches. Try another spelling.</Text>
                }
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: value === item }}
                    onPress={() => pick(item)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingVertical: 15,
                      borderBottomColor: c.border,
                      borderBottomWidth: 1,
                    }}
                  >
                    <Text style={{ flex: 1, color: item === value ? c.primary : c.foreground, fontWeight: '600' }}>
                      {item}
                    </Text>
                    {item === value && <Feather name="check" size={17} color={c.primary} />}
                  </Pressable>
                )}
              />
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
