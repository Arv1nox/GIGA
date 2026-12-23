export type Category = {
  id: string;
  title: string;
  icon: string;
  tone:
    'categoryBlue' | 'categoryGreen' | 'categoryPeach' | 'categoryPink' | 'categoryLavender' | 'categoryYellow';
};

export type Service = {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  price: number;
  provider: string;
  rating: number;
  reviews: number;
  image: 'cleaning' | 'repair';
  /** Main area the provider is based in, shown as "Available near …". */
  area: string;
  /** Specific barangays / towns the provider covers. */
  serviceAreas: string[];
  /** Supabase user id of the provider who added this service (only set for services added in the app). */
  ownerId?: string;
  /** False while the provider has paused the service. Paused services are hidden from customers. */
  active?: boolean;
  /** About text for the provider's profile (only set for services added in the app). */
  providerAbout?: string;
  /** True once the service is saved in the shared database, so every customer can see it. */
  synced?: boolean;
  /** Optional photo the provider added. A web URL once uploaded, or a file on this device if the upload failed. */
  imageUrl?: string;
  /** First hour the provider takes jobs (0-23). Defaults to 8 (8:00 AM). */
  workStart?: number;
  /** Hour the provider stops taking jobs (1-24). The last job starts an hour before. Defaults to 17 (5:00 PM). */
  workEnd?: number;
  /** Exact opening and closing time in minutes after midnight (e.g. 8:01 AM = 481). Overrides workStart/workEnd when set. */
  workStartMin?: number;
  workEndMin?: number;
  /** Days of the week the provider takes jobs (0 = Sunday ... 6 = Saturday). Unset means every day. */
  workDays?: number[];
  /** Flexible / commission work: no fixed hours, so customers send a request without picking a date and time. */
  flexible?: boolean;
};

export const DEFAULT_WORK_START = 8;
export const DEFAULT_WORK_END = 17;

/** Minutes after midnight -> "8:01 AM". 481 -> "8:01 AM", 780 -> "1:00 PM". */
export function formatTime(minutes: number) {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 8 -> "8:00 AM", 13 -> "1:00 PM". */
export function formatHour(hour: number) {
  return formatTime(hour * 60);
}

/**
 * The provider's working hours in minutes after midnight (e.g. 8:01 AM = 481).
 * Uses the exact minutes when saved, otherwise the older whole hours, and falls back to 8:00 AM - 5:00 PM when unset or invalid.
 */
export function getWorkingHours(service?: Pick<Service, 'workStart' | 'workEnd' | 'workStartMin' | 'workEndMin'>) {
  const toMinutes = (minutes: number | undefined, hour: number | undefined, fallbackHour: number) =>
    Number.isInteger(minutes)
      ? (minutes as number)
      : Number.isInteger(hour)
        ? (hour as number) * 60
        : fallbackHour * 60;
  const start = toMinutes(service?.workStartMin, service?.workStart, DEFAULT_WORK_START);
  const end = toMinutes(service?.workEndMin, service?.workEnd, DEFAULT_WORK_END);
  return start >= 0 && end <= 1440 && end - start >= 60
    ? { start, end }
    : { start: DEFAULT_WORK_START * 60, end: DEFAULT_WORK_END * 60 };
}

/** Requests for flexible (commission) services carry this instead of a real time, e.g. "Flexible <request id>". */
export const FLEXIBLE_SLOT = 'Flexible';
export function isFlexibleSlot(slot?: string | null) {
  return Boolean(slot) && String(slot).startsWith(FLEXIBLE_SLOT);
}

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
/** Monday-first, because that is how people read a week. `id` matches Date.getDay(). */
export const WEEKDAYS = [
  { id: 1, short: 'Mon' },
  { id: 2, short: 'Tue' },
  { id: 3, short: 'Wed' },
  { id: 4, short: 'Thu' },
  { id: 5, short: 'Fri' },
  { id: 6, short: 'Sat' },
  { id: 0, short: 'Sun' },
];

/** The days the provider is open, falling back to every day when unset or invalid. */
export function getWorkingDays(service?: Pick<Service, 'workDays'>): number[] {
  const days = Array.isArray(service?.workDays)
    ? Array.from(new Set(service!.workDays!.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)))
    : [];
  return days.length > 0 ? days.sort((a, b) => a - b) : ALL_DAYS;
}

/** [1,2,3,4,5] -> "Mon to Fri", all seven -> "Every day", otherwise "Mon, Wed, Sat". */
export function formatWorkingDays(days: number[]) {
  const ordered = WEEKDAYS.filter((day) => days.includes(day.id));
  if (ordered.length === 7) return 'Every day';
  if (ordered.length === 0) return 'No days selected';
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const consecutive =
    ordered.length > 2 && WEEKDAYS.indexOf(last) - WEEKDAYS.indexOf(first) === ordered.length - 1;
  return consecutive ? `${first.short} to ${last.short}` : ordered.map((day) => day.short).join(', ');
}

/** Hourly time slots a customer can book, counted from the opening time (8:01 AM, 9:01 AM...). The last one starts an hour before closing. */
export function getServiceSlots(service?: Pick<Service, 'workStart' | 'workEnd' | 'workStartMin' | 'workEndMin'>) {
  const { start, end } = getWorkingHours(service);
  const slots: string[] = [];
  for (let time = start; time + 60 <= end; time += 60) slots.push(formatTime(time));
  return slots;
}

/** Parses a formatted time like "8:00 AM" or "3:30 PM" into minutes after midnight, or null if not recognized. */
export function parseSlotMinutes(slot?: string | null): number | null {
  if (!slot || isFlexibleSlot(slot)) return null;
  const match = String(slot)
    .trim()
    .match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  const rawHour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3].toUpperCase();
  if (rawHour < 1 || rawHour > 12 || minute < 0 || minute > 59) return null;
  const hour24 = (rawHour % 12) + (period === 'PM' ? 12 : 0);
  return hour24 * 60 + minute;
}

// Work in Philippine wall-clock time even when booking from overseas.
export function manilaNow() {
  const date = new Date(Date.now() + 8 * 3600000);
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
  );
}

/** True when a YYYY-MM-DD date + time slot is in the past (or starts within `minLeadMinutes` from now). */
export function isSlotPast(date: string, slot: string, minLeadMinutes = 30, now = manilaNow()): boolean {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return true;
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (parsed < todayStart) return true;
  if (parsed > todayStart) return false;
  const slotMin = parseSlotMinutes(slot);
  if (slotMin === null) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return slotMin <= nowMin + minLeadMinutes;
}

/** Sort key (epoch ms) for ordering upcoming bookings by soonest scheduled date & time first. */
export function bookingSortTime(date: string, slot: string, fallbackIso?: string): number {
  const base = new Date(`${String(date).slice(0, 10)}T00:00:00`).getTime();
  if (!Number.isNaN(base)) {
    const mins = parseSlotMinutes(slot);
    return base + (mins ?? 0) * 60000;
  }
  const fallback = fallbackIso ? new Date(fallbackIso).getTime() : NaN;
  return Number.isNaN(fallback) ? Number.MAX_SAFE_INTEGER : fallback;
}

export type Provider = {
  id: string;
  name: string;
  /** Feather icon name shown on the profile. */
  icon: string;
  tagline: string;
  about: string;
  /** Main place the provider is based. */
  area: string;
  yearsActive: number;
  responseTime: string;
};

export type BookingItem = Pick<Service, 'title' | 'price' | 'category' | 'subtitle'> & {
  service_id: string;
  position: number;
};
export type ServiceRequest = {
  items?: BookingItem[];
  customerName?: string;
  customerPhone?: string;
  providerName?: string;
  ownerId?: string;
  serviceTitle?: string;
  notes?: string;
  id: string;
  serviceId: string;
  /** The service area (barangay / town) the customer picked for this request. */
  serviceArea?: string;
  createdAt: string;
  status: 'Pending checkout' | 'Placed' | 'Cancelled';
  checkout?: CheckoutDetails & { total: number };
  /** True when the provider was sent this booking (only for services added by providers in the app). */
  providerNotified?: boolean;
  /** The provider's answer to this booking, kept in step with the shared database. Missing or 'new' means not answered yet. */
  providerStatus?: 'new' | 'confirmed' | 'completed' | 'declined' | 'cancelled';
};

/**
 * How a customer can pay the provider. GIGAribo has no payment gateway: every method is settled directly between
 * customer and provider, and the app only records which one was chosen. No card numbers are ever collected or stored.
 */
export const PAYMENT_METHODS = ['Cash', 'GCash', 'Maya', 'Card'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/** 'Pay after service' is what older requests were saved with, so it stays valid. */
export type StoredPaymentMethod = PaymentMethod | 'Pay after service';

export const PAYMENT_METHOD_INFO: Record<
  PaymentMethod,
  { label: string; hint: string; icon: 'dollar-sign' | 'smartphone' | 'credit-card'; usesQr: boolean }
> = {
  Cash: {
    label: 'Cash',
    hint: 'Hand the payment to the provider after the service.',
    icon: 'dollar-sign',
    usesQr: false,
  },
  GCash: {
    label: 'GCash',
    hint: "Scan the provider's GCash QR once the request is accepted.",
    icon: 'smartphone',
    usesQr: true,
  },
  Maya: {
    label: 'Maya',
    hint: "Scan the provider's Maya QR once the request is accepted.",
    icon: 'smartphone',
    usesQr: true,
  },
  Card: {
    label: 'Card (Visa / debit)',
    hint: "Pay with your card on the provider's own card terminal or payment link.",
    icon: 'credit-card',
    usesQr: false,
  },
};

/** Used when a provider has not chosen what they accept yet. */
export const DEFAULT_ACCEPTED_METHODS: PaymentMethod[] = ['Cash'];

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value);
}

/** Text for receipts and lists: 'Card' reads as 'Card (Visa / debit)'. */
export function paymentMethodLabel(method: string) {
  return isPaymentMethod(method) ? PAYMENT_METHOD_INFO[method].label : method;
}

/** True for methods paid by scanning a QR, so only those show the "Pay with QR" button. Old requests keep the button. */
export function methodUsesQr(method?: string | null) {
  if (!method || method === 'Pay after service') return true;
  return isPaymentMethod(method) && PAYMENT_METHOD_INFO[method].usesQr;
}

export type CheckoutDetails = {
  notes?: string;
  requestKey?: string;
  scheduledDate: string;
  timeSlot: string;
  paymentMethod: StoredPaymentMethod;
};

export type Profile = {
  name: string;
  email: string;
  phone: string;
};

export const categories: Category[] = [
  { id: 'carpentry', title: 'Carpentry', icon: 'tool', tone: 'categoryBlue' },
  { id: 'plumbing', title: 'Plumbing', icon: 'droplet', tone: 'categoryPeach' },
  { id: 'cleaning', title: 'Cleaning', icon: 'wind', tone: 'categoryPink' },
  { id: 'health', title: "Doctor's Visit", icon: 'heart', tone: 'categoryLavender' },
  { id: 'catering', title: 'Catering', icon: 'coffee', tone: 'categoryYellow' },
  { id: 'landscaping', title: 'Landscaping', icon: 'sun', tone: 'categoryGreen' },
];

/** Category used when a provider's own service doesn't match one of the home-page tiles. */
export const OTHER_CATEGORY = 'other';

const categoryKeywords: [string, string[]][] = [
  ['plumbing', ['plumb', 'pipe', 'faucet', 'leak', 'drain', 'toilet', 'water heater', 'clog', 'sink']],
  ['cleaning', ['clean', 'laundry', 'sanitiz', 'disinfect', 'housekeep', 'maid', 'janitor']],
  ['catering', ['cater', 'food', 'meal', 'snack', 'cook', 'bake', 'cake', 'chef', 'buffet']],
  ['health', ['doctor', 'medical', 'health', 'nurse', 'checkup', 'check-up', 'clinic', 'dental']],
  ['landscaping', ['landscap', 'garden', 'lawn', 'tree', 'grass']],
  ['carpentry', ['carpent', 'wood', 'cabinet', 'furniture', 'shelf', 'shelves']],
];

/** Providers type their own service now, so work out which home-page category (if any) it belongs to. */
export function guessCategory(...texts: string[]) {
  const haystack = texts.join(' ').toLowerCase();
  for (const [id, words] of categoryKeywords) {
    if (words.some((word) => haystack.includes(word))) return id;
  }
  return OTHER_CATEGORY;
}

/** Live services come from providers (see setCustomMarketplace). There is no built-in sample data. */
export const services: Service[] = [];

/**
 * Services that providers added from inside the app.
 * MarketplaceContext keeps this in sync (shared database + saved on the device),
 * so the lookup helpers below can find them.
 */
let customServices: Service[] = [];
let customProviders: Provider[] = [];

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function providerSlug(name: string) {
  return slugify(name) || 'provider';
}

/** Provider profiles are built from the services each provider added. */
export function setCustomMarketplace(nextServices: Service[]) {
  customServices = nextServices;
  const byName = new Map<string, Provider>();
  for (const service of nextServices) {
    const key = service.ownerId || providerSlug(service.provider);
    if (byName.has(key)) continue;
    const category = categories.find((item) => item.id === service.category);
    byName.set(key, {
      id: key,
      name: service.provider,
      icon: category?.icon ?? 'briefcase',
      tagline: service.subtitle || service.title,
      about: service.providerAbout?.trim() || `${service.provider} offers home services in ${service.area}.`,
      area: service.area,
      yearsActive: 0,
      responseTime: 'Within a day',
    });
  }
  customProviders = [...byName.values()];
}

/** Live services providers added (paused ones are hidden). */
export function getAllServices() {
  return [...services, ...customServices.filter((service) => service.active !== false)];
}

export function getService(id: string | undefined) {
  // Search every custom service (even paused ones) so a provider can still open their own listing.
  return [...services, ...customServices].find((service) => service.id === id);
}

export const providers: Provider[] = [];

export function getProvider(name: string | undefined) {
  return [...providers, ...customProviders].find((provider) => provider.name === name);
}

export function getProviderById(id: string | undefined) {
  const list = [...providers, ...customProviders];
  const legacy = list.filter((p) => providerSlug(p.name) === id);
  return list.find((p) => p.id === id) ?? (legacy.length === 1 ? legacy[0] : undefined);
}

export function getProviderServices(providerName: string) {
  return getAllServices().filter(
    (service) => (service.ownerId || providerSlug(service.provider)) === providerName,
  );
}

export function getCustomServices() {
  return customServices;
}

/** Overall rating and review count, worked out from the provider's services. */
export function getProviderStats(providerName: string) {
  const list = getProviderServices(providerName);
  const reviews = list.reduce((sum, service) => sum + service.reviews, 0);
  const rating = reviews ? list.reduce((sum, service) => sum + service.rating * service.reviews, 0) / reviews : 0;
  return { rating, reviews, services: list.length };
}

/** Every location where the provider's services are offered. */
export function getProviderLocations(providerName: string) {
  const all = getProviderServices(providerName).flatMap((service) => service.serviceAreas);
  return all.filter((area, index) => all.indexOf(area) === index);
}

export function formatPrice(amount: number) {
  return `₱${amount.toLocaleString('en-PH')}`;
}

export function formatCheckoutPrice(amount: number) {
  return `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
// Keep bookings visible even after listings are edited or deleted.
export function requestService(request?: ServiceRequest): Service | undefined {
  const current = getService(request?.serviceId);
  if (!request?.serviceTitle) return current;
  return {
    area: request.serviceArea || '',
    serviceAreas: [],
    rating: 0,
    reviews: 0,
    image: 'repair',
    ...current,
    id: request.serviceId,
    title: request.serviceTitle,
    price: request.checkout?.total ?? current?.price ?? 0,
    category: request.items?.[0]?.category ?? current?.category ?? '',
    subtitle: request.items?.[0]?.subtitle ?? current?.subtitle ?? '',
    ownerId: request.ownerId,
    provider: request.providerName || current?.provider || 'Provider',
  };
}

export function commonSchedule(items: Service[]) {
  const fixed = items.filter((s) => !s.flexible);
  const slots = getServiceSlots(fixed[0]).filter((t) => fixed.every((s) => getServiceSlots(s).includes(t)));
  const days = ALL_DAYS.filter((d) => fixed.every((s) => getWorkingDays(s).includes(d)));
  return { slots, days };
}
export const subtotal = (items: Service[]) => items.reduce((sum, s) => sum + Math.round(s.price * 100), 0) / 100;
