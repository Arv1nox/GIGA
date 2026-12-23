import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';

export type PickedProviderFile = {
  uri: string;
  name: string;
  mimeType: string | null;
};

export function ProviderUploadField({
  title,
  detail,
  value,
  image = false,
  onPick,
  onRemove,
}: {
  title: string;
  detail: string;
  value: PickedProviderFile | null;
  image?: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
      {image && value ? (
        <Image source={{ uri: value.uri }} style={styles.photo} accessibilityLabel={title} />
      ) : (
        <View style={[styles.icon, { backgroundColor: colors.accent }]}>
          <Feather name={value ? 'check-circle' : image ? 'user' : 'file-text'} size={20} color={colors.primary} />
        </View>
      )}
      <View style={styles.copy}>
        <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '800' }}>{title}</Text>
        <Text numberOfLines={2} style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16, marginTop: 3 }}>
          {value?.name ?? detail}
        </Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={onPick} style={[styles.button, { backgroundColor: colors.accent }]}>
            <Feather name="upload" size={13} color={colors.primary} />
            <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>{value ? 'Replace file' : 'Choose file'}</Text>
          </Pressable>
          {value ? (
            <Pressable accessibilityRole="button" onPress={onRemove} hitSlop={8}>
              <Text style={{ color: colors.destructive, fontSize: 11, fontWeight: '700' }}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12 },
  icon: { width: 52, height: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  photo: { width: 52, height: 52, borderRadius: 15, backgroundColor: '#E6EAF2' },
  copy: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 7 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 7 },
});
