import { covers, type Address } from './addresses';
import { supabase } from '@/lib/supabase';
import { ALL_DAYS, getWorkingHours, type Service } from '@/constants/marketplace';

/** Shape of a row in the Supabase `services` table (see supabase/services.sql). */
type ServiceRow = {
  id: string;
  owner_id: string;
  title: string;
  subtitle: string;
  category: string;
  price: number;
  provider: string;
  provider_about: string;
  area: string;
  service_areas: string[];
  active: boolean;
  /** Needs the `image_url` column and `service-images` bucket (see supabase/service-images.sql). */
  image_url?: string | null;
  /** Working hours: need the columns from supabase/working-hours.sql. */
  work_start?: number | null;
  work_end?: number | null;
  /** Exact opening/closing time in minutes after midnight. Needs the `work_start_min` / `work_end_min` columns (integer). */
  work_start_min?: number | null;
  work_end_min?: number | null;
  /** Days open (0 = Sunday ... 6 = Saturday). Needs the `work_days` column (integer[]). */
  work_days?: number[] | null;
  /** Flexible / commission service with no fixed schedule. Needs the `flexible` column (boolean). */
  flexible?: boolean | null;
};

function rowToService(row: ServiceRow): Service {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    category: row.category,
    price: row.price,
    provider: row.provider,
    providerAbout: row.provider_about,
    rating: 0,
    reviews: 0,
    image: row.category === 'cleaning' ? 'cleaning' : 'repair',
    area: row.area,
    serviceAreas: row.service_areas ?? [],
    ownerId: row.owner_id,
    active: row.active,
    synced: true,
    imageUrl: row.image_url || undefined,
    workStart: row.work_start ?? undefined,
    workEnd: row.work_end ?? undefined,
    workStartMin: row.work_start_min ?? undefined,
    workEndMin: row.work_end_min ?? undefined,
    workDays: row.work_days ?? undefined,
    flexible: row.flexible ?? undefined,
  };
}

function serviceToRow(service: Service): ServiceRow {
  const hours = getWorkingHours(service);
  return {
    id: service.id,
    owner_id: service.ownerId ?? '',
    title: service.title,
    subtitle: service.subtitle,
    category: service.category,
    price: service.price,
    provider: service.provider,
    provider_about: service.providerAbout ?? '',
    area: service.area,
    service_areas: service.serviceAreas,
    active: service.active !== false,
    // Only a web URL can be shared; a file on this phone means the upload did not work.
    image_url: service.imageUrl && /^https?:\/\//.test(service.imageUrl) ? service.imageUrl : null,
    // Whole hours stay filled in for older setups; the exact minutes go in their own columns.
    work_start: Math.floor(hours.start / 60),
    work_end: Math.ceil(hours.end / 60),
    work_start_min: hours.start,
    work_end_min: hours.end,
    work_days: service.workDays ?? ALL_DAYS,
    flexible: service.flexible === true,
  };
}

// Longer names come first so "work_start_min" is never mistaken for "work_start" when matching an error message.
// Columns added later by optional SQL files. If one is missing in the database, save without it instead of failing.
const OPTIONAL_COLUMNS = ['image_url', 'work_start_min', 'work_end_min', 'work_start', 'work_end', 'work_days', 'flexible'] as const;

async function saveWithoutMissingColumns(
  row: Record<string, unknown>,
  run: (row: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>,
) {
  const current = { ...row };
  for (let attempt = 0; attempt <= OPTIONAL_COLUMNS.length; attempt += 1) {
    const { error } = await run(current);
    if (!error) return;
    const missing = OPTIONAL_COLUMNS.find((column) => column in current && error.message?.includes(column));
    if (!missing) throw error;
    delete current[missing];
  }
}

/** Uploads a picked photo to the public `service-images` bucket and returns its web URL. */
export async function uploadServiceImage(uri: string, ownerId: string, mimeType?: string | null): Promise<string> {
  const type = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const response = await fetch(uri);
  const body = await response.arrayBuffer();
  const path = `${ownerId}/${Date.now().toString(36)}.${ext}`;
  const { error } = await supabase.storage.from('service-images').upload(path, body, { contentType: type, upsert: false });
  if (error) throw error;
  return supabase.storage.from('service-images').getPublicUrl(path).data.publicUrl;
}

/** Every live service (plus the signed-in provider's own paused ones). Works for guests too. */
export async function fetchRemoteServices(): Promise<Service[]> {
  const { data, error } = await supabase.from('services').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as ServiceRow[]).map(rowToService);
}

export async function insertRemoteService(service: Service) {
  // A missing optional column (photo, working hours) just means that part is not saved yet.
  await saveWithoutMissingColumns(serviceToRow(service), (row) => supabase.from('services').insert(row));
}

export async function updateRemoteService(service: Service) {
  const { id, owner_id, ...fields } = serviceToRow(service);
  void owner_id;
  await saveWithoutMissingColumns(fields, (row) => supabase.from('services').update(row).eq('id', id));
}

export async function deleteRemoteService(id: string) {
  const { error } = await supabase.from('services').delete().eq('id', id);
  if (error) throw error;
}

/** Check fresh coverage before sending a request instead of trusting the cached listing. */
export async function verifyCoverage(id: string, destination: Address) {
  const { data, error } = await supabase.from('services').select('area, service_areas, active').eq('id', id).maybeSingle();
  if (error) throw new Error('Could not check coverage. Check your connection and try again.');
  if (!data?.active || !covers({ area: data.area, serviceAreas: data.service_areas ?? [] }, destination)) {
    throw new Error('This provider no longer serves your address.');
  }
}
