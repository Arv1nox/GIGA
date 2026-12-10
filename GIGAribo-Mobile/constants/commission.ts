import type { Service } from '@/constants/marketplace';

/**
 * GIGAribo's commission: a percentage of the job total that the provider sends to GIGAribo
 * after a job is completed. The rate depends on the type of service.
 *
 * EDIT THE RATES HERE. Only art is confirmed at 12%; every other group uses the
 * placeholder rate below until the real rate is decided.
 */
export type CommissionGroup = 'art' | 'carpentry' | 'plumbing' | 'cleaning' | 'health' | 'catering' | 'landscaping' | 'other';

/** Placeholder for the groups whose rate has not been decided yet. */
const PLACEHOLDER_RATE = 0.1;

export const COMMISSION_RATES: Record<CommissionGroup, number> = {
  art: 0.12,
  carpentry: PLACEHOLDER_RATE,
  plumbing: PLACEHOLDER_RATE,
  cleaning: PLACEHOLDER_RATE,
  health: PLACEHOLDER_RATE,
  catering: PLACEHOLDER_RATE,
  landscaping: PLACEHOLDER_RATE,
  other: PLACEHOLDER_RATE,
};

export const COMMISSION_GROUP_LABELS: Record<CommissionGroup, string> = {
  art: 'Art services',
  carpentry: 'Carpentry',
  plumbing: 'Plumbing',
  cleaning: 'Cleaning',
  health: "Doctor's Visit",
  catering: 'Catering',
  landscaping: 'Landscaping',
  other: 'Other services',
};

/** Words that make a service count as "art related" (matched as whole words, so "cart" or "party" do not match). */
const ART_WORDS = /\b(art|arts|artwork|artworks|artist|painting|paintings|painter|mural|murals|portrait|portraits|illustration|illustrations|illustrator|drawing|drawings|sketch|sketches|sketching|calligraphy|handmade|crafts?|digital art|fan art|commissioned art)\b/i;

/** Which commission group a service belongs to. Art is spotted from the title and description; everything else follows the service's category. */
export function getCommissionGroup(service?: Pick<Service, 'category' | 'title' | 'subtitle'>): CommissionGroup {
  if (!service) return 'other';
  if (ART_WORDS.test(`${service.title} ${service.subtitle ?? ''}`) || service.category === 'art') return 'art';
  return service.category in COMMISSION_RATES ? (service.category as CommissionGroup) : 'other';
}

/** 0.12 for an art service, and so on. */
export function getCommissionRate(service?: Pick<Service, 'category' | 'title' | 'subtitle'>) {
  return COMMISSION_RATES[getCommissionGroup(service)];
}

/** 0.12 -> "12%", 0.125 -> "12.5%". */
export function formatRate(rate: number) {
  return `${Number((rate * 100).toFixed(2))}%`;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Splits a job total into GIGAribo's commission and what the provider keeps. */
export function splitCommission(total: number, rate: number) {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  const commission = round2(safeTotal * rate);
  return { total: safeTotal, commission, providerNet: round2(safeTotal - commission) };
}

/**
 * GIGAribo's own payment QR, where providers send the commission.
 * Set it at build time (see README): EXPO_PUBLIC_GIGA_COMMISSION_QR_URL = a public link to the QR image.
 * EXPO_PUBLIC_GIGA_COMMISSION_ACCOUNT is the name shown under it (for example "GIGAribo - GCash").
 */
export const GIGA_COMMISSION_QR_URL = (process.env.EXPO_PUBLIC_GIGA_COMMISSION_QR_URL ?? '').trim();
export const GIGA_COMMISSION_ACCOUNT = (process.env.EXPO_PUBLIC_GIGA_COMMISSION_ACCOUNT ?? '').trim() || 'GIGAribo';

/** Short receipt number made from a booking id, e.g. "GIG-7K2M9Q". The same booking always gives the same number. */
export function receiptNumber(bookingId: string) {
  const clean = bookingId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `GIG-${clean.slice(-6).padStart(6, '0')}`;
}