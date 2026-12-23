import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';

export const agreementRecord = () => ({
  terms_version: '2026-12-23',
  terms_accepted_at: new Date().toISOString(),
});

export function TermsAgreement({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const colors = useColors();

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel="Agree to the Terms of Service and acknowledge the Privacy Notice"
        onPress={() => onChange(!checked)}
        style={[
          styles.check,
          {
            borderColor: checked ? colors.primary : colors.border,
            backgroundColor: checked ? colors.primary : colors.card,
          },
        ]}
      >
        {checked ? <Feather name="check" size={14} color="#FFFFFF" /> : null}
      </Pressable>
      <Text style={[styles.copy, { color: colors.mutedForeground }]}>
        I agree to the terms and acknowledge the privacy notice. Read{' '}
        <Text
          accessibilityRole="link"
          onPress={() => router.push('/terms')}
          style={{ color: colors.primary, fontWeight: '800' }}
        >
          Terms of Service and Privacy Notice
        </Text>
        . GPS is optional. I have permission to share any address or documents I provide.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  check: {
    width: 21,
    height: 21,
    borderWidth: 1.5,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  copy: { flex: 1, fontSize: 12, lineHeight: 18 },
});
