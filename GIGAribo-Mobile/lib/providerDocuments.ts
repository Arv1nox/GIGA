import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import type { PickedProviderFile } from '@/components/ProviderUploadField';

export type ProviderDocumentKind = 'government_id' | 'signed_contract' | 'profile_photo';
export type ProviderDocument = PickedProviderFile & { kind: ProviderDocumentKind };

const BUCKET = 'provider-verification';
const PENDING_KEY = 'gibo-pending-provider-documents-v1';

export async function queueProviderDocuments(userId: string, documents: ProviderDocument[]) {
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ userId, documents }));
}

/** Uploads private onboarding files after sign-up or the provider's first confirmed sign-in. */
export async function uploadPendingProviderDocuments(userId: string): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return true;
    const pending = JSON.parse(raw) as { userId?: string; documents?: ProviderDocument[] };
    if (pending.userId !== userId || !Array.isArray(pending.documents)) return true;

    const uploaded: { kind: ProviderDocumentKind; path: string; name: string; mimeType: string | null }[] = [];
    for (const document of pending.documents) {
      const safeName = document.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90) || 'upload';
      const path = `${userId}/${document.kind}-${Date.now().toString(36)}-${safeName}`;
      const response = await fetch(document.uri);
      if (!response.ok) throw new Error(`Could not read ${document.name}.`);
      const body = await response.arrayBuffer();
      const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
        contentType: document.mimeType ?? 'application/octet-stream',
        upsert: false,
      });
      if (error) throw error;
      uploaded.push({ kind: document.kind, path, name: document.name, mimeType: document.mimeType });
    }

    const { error } = await supabase.auth.updateUser({ data: { provider_documents: uploaded } });
    if (error) throw error;
    await AsyncStorage.removeItem(PENDING_KEY);
    return true;
  } catch {
    return false;
  }
}
