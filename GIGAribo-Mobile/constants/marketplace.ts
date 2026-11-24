export type Category = {
  id: string;
  title: string;
  icon: string;
  tone: 'categoryBlue' | 'categoryGreen' | 'categoryPeach' | 'categoryPink' | 'categoryLavender' | 'categoryYellow';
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
};

export const DEFAULT_WORK_START = 8;
export const DEFAULT_WORK_END = 17;

/** 8 -> "8:00 AM", 13 -> "1:00 PM". */
export function formatHour(hour: number) {
  const h = ((hour % 24) + 24) % 24;
  return `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`;
}

/** The provider's working hours, falling back to 8:00 AM - 5:00 PM when unset or invalid. */
export function getWorkingHours(service?: Pick<Service, 'workStart' | 'workEnd'>) {
  const start = Number.isInteger(service?.workStart) ? (service!.workStart as number) : DEFAULT_WORK_START;
  const end = Number.isInteger(service?.workEnd) ? (service!.workEnd as number) : DEFAULT_WORK_END;
  return start >= 0 && end <= 24 && end > start ? { start, end } : { start: DEFAULT_WORK_START, end: DEFAULT_WORK_END };
}

/** Hourly time slots a customer can book: from opening time up to the last hour before closing. */
export function getServiceSlots(service?: Pick<Service, 'workStart' | 'workEnd'>) {
  const { start, end } = getWorkingHours(service);
  return Array.from({ length: end - start }, (_, index) => formatHour(start + index));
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

export type ServiceRequest = {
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

export type CheckoutDetails = {
  scheduledDate: string;
  timeSlot: string;
  paymentMethod: 'Pay after service';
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

/** Live services come from providers (see setCustomMarketplace). There is no built-in sample data. */
export const services: Service[] = [];

/**
 * Services that providers added from inside the app.
 * MarketplaceContext keeps this in sync (shared database + saved on the device),
 * so the lookup helpers below can find them.
 */
let customServices: Service[] = [];
let customProviders: Provider[] = [];

const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function providerSlug(name: string) {
  return slugify(name) || 'provider';
}

/** Provider profiles are built from the services each provider added. */
export function setCustomMarketplace(nextServices: Service[]) {
  customServices = nextServices;
  const byName = new Map<string, Provider>();
  for (const service of nextServices) {
    if (byName.has(service.provider)) continue;
    const category = categories.find((item) => item.id === service.category);
    byName.set(service.provider, {
      id: providerSlug(service.provider),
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
  return [...providers, ...customProviders].find((provider) => provider.id === id);
}

export function getProviderServices(providerName: string) {
  return getAllServices().filter((service) => service.provider === providerName);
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