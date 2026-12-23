import { addressText, covers, nearbyServices, selectAddress, type Address } from '@/lib/addresses';
import { loadBook, saveBook, type Book } from '@/lib/addressStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  getAllServices,
  getService,
  setCustomMarketplace,
  ALL_DAYS,
  DEFAULT_WORK_END,
  DEFAULT_WORK_START,
  getServiceSlots,
  getWorkingDays,
  isFlexibleSlot,
  isSlotPast,
  FLEXIBLE_SLOT,
  type CheckoutDetails,
  type Profile,
  type Service,
  type ServiceRequest,
  isPaymentMethod,
} from '@/constants/marketplace';
import { useAuth } from '@/context/AuthContext';
import { verifyCoverage, deleteRemoteService, fetchRemoteServices, insertRemoteService, updateRemoteService, uploadServiceImage } from '@/lib/remoteServices';
import {
  cancelRemoteBooking,
  fetchCustomerBookings,
  fetchProviderBookings,
  insertRemoteBooking,
  markRemoteBookingsSeen,
  setRemoteBookingStatus,
  subscribeToCustomerBookings,
  subscribeToProviderBookings,
  type Booking,
  type BookingStatus,
} from '@/lib/remoteBookings';
import { confirmProposal, fetchPendingProposals, sendMessage } from '@/lib/remoteChat';
import { fetchMyRatings, fetchRatingStats, insertRemoteRating, type RatingStat } from '@/lib/remoteRatings';
import { supabase } from '@/lib/supabase';

type MarketplaceState = {
  favorites: string[];
  requests: ServiceRequest[];
  profile: Profile;
  notificationsEnabled: boolean;
  /** Services providers added from inside the app: shared ones from the database plus any saved only on this device. */
  customServices: Service[];
  /** Bookings the customer deleted from their history, so they are not pulled back from the database on the next refresh. */
  dismissedRequestIds?: string[];
};

export type NewServiceInput = {
  title: string;
  subtitle: string;
  category: string;
  price: number;
  area: string;
  serviceAreas: string[];
  /** Optional photo: a file on this device (just picked) or an existing web URL. `null` removes it. */
  image?: string | null;
  /** Mime type of a freshly picked photo. */
  imageType?: string | null;
  /** Working hours (24-hour clock): first hour taking jobs and the hour the provider stops. */
  workStart?: number;
  workEnd?: number;
  /** Exact opening/closing time in minutes after midnight (8:01 AM = 481). */
  workStartMin?: number;
  workEndMin?: number;
  /** Days of the week the provider is open (0 = Sunday ... 6 = Saturday). */
  workDays?: number[];
  /** Flexible / commission work: customers request without picking a date and time. */
  flexible?: boolean;
};

export type ProviderOwner = {
  id: string;
  businessName: string;
  about?: string;
};

type MarketplaceContextValue = MarketplaceState & {
  hydrated: boolean;
  /** Services that providers added (paused ones are hidden). */
  allServices: Service[];
  /** `synced` is false when the service could only be saved on this device (database not set up or offline). */
  addCustomService: (input: NewServiceInput, owner: ProviderOwner) => Promise<{ service: Service; synced: boolean }>;
  updateCustomService: (serviceId: string, changes: Partial<NewServiceInput> & { active?: boolean }) => Promise<{ synced: boolean }>;
  removeCustomService: (serviceId: string) => Promise<void>;
  /** Pulls the latest shared services so customers see what providers just added. */
  refreshServices: () => Promise<void>;
  /** Bookings customers made for the signed-in provider's services, newest first (empty for customers). */
  bookings: Booking[];
  /** Bookings the provider has not opened yet. */
  unseenBookingCount: number;
  /** Bookings still waiting for the provider to accept or decline. */
  pendingBookingCount: number;
  /** Set when a booking arrives while the app is open, so a popup can announce it. */
  bookingAlert: { id: string; customerName: string; serviceTitle: string; chat: boolean } | null;
  /** Set when a provider answers one of the customer's bookings, so a popup can announce it. */
  requestAlert: { id: string; requestId: string; status: 'confirmed' | 'completed' | 'declined' | 'proposal'; serviceTitle: string; provider: string } | null;
  /** Request ids (customer side) where the provider sent a finalized request that waits for the customer to confirm. */
  awaitingConfirmation: string[];
  refreshBookings: () => Promise<Booking[]>;
  markBookingsSeen: (list?: Booking[]) => Promise<void>;
  updateBookingStatus: (bookingId: string, status: BookingStatus) => Promise<void>;
  location: string;
  addresses: Address[];
  bookReady: boolean;
  bookError: boolean;
  retryBook: () => void;
  localBook: boolean;
  saveAddress: (address: Address) => Promise<void>;
  nearby: Service[];
  toggleFavorite: (serviceId: string) => void;
  addRequest: (serviceId: string, serviceArea?: string) => Promise<string>;
  /** Books a service in one step with a chosen date & time slot (or flexible slot), syncing directly to Supabase. */
  bookServiceDirectly: (serviceId: string, serviceArea: string | undefined, details: CheckoutDetails) => Promise<ServiceRequest>;
  /** Starts (or reopens) a chat with the provider about a service. The customer's preferred date and time go in as the first message. */
  startChatRequest: (serviceId: string, serviceArea: string | undefined, firstMessage: string) => Promise<{ requestId: string; reused: boolean; messageSent: boolean }>;
  /** Customer confirms the finalized request the provider sent in the chat. */
  confirmChatRequest: (requestId: string, messageId: string) => Promise<void>;
  removeRequest: (requestId: string) => Promise<void>;
  /** Removes several requests at once (used by "Delete all" in History). */
  removeRequests: (requestIds: string[]) => Promise<void>;
  checkoutRequest: (requestId: string, details: CheckoutDetails) => Promise<void>;
  cancelRequest: (requestId: string) => Promise<void>;
  /** Stars the signed-in customer gave, keyed by request id (one rating per completed request). */
  myRatings: Record<string, number>;
  /** Rates the service of a completed request, 1 to 5 stars. Each rating belongs to that one service. */
  rateRequest: (requestId: string, stars: number, comment?: string) => Promise<void>;
  updateProfile: (profile: Profile) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  signOut: () => Promise<void>;
};

const legacyKey = 'gigaribo-prototype-v1';
const emptyProfile: Profile = { name: 'Guest', email: '', phone: '' };
const initialState: MarketplaceState = {
  favorites: [],
  requests: [],
  profile: emptyProfile,
  notificationsEnabled: true,
  customServices: [],
};

/** Turns a freshly picked photo into a shared web URL. If the upload fails the local file is kept so the provider still sees it. */
async function resolveImage(image: string | null | undefined, ownerId: string, mimeType?: string | null): Promise<string | undefined> {
  if (!image) return undefined;
  if (/^https?:\/\//.test(image)) return image;
  try {
    return await uploadServiceImage(image, ownerId, mimeType);
  } catch {
    return image;
  }
}

/** Validates a customer's selected date and time against the service's working schedule and current time. */
function validateSchedule(service: Service, details: CheckoutDetails) {
  const flexibleRequest = service.flexible === true && isFlexibleSlot(details.timeSlot);
  const selected = new Date(`${details.scheduledDate}T12:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const latest = new Date(today);
  latest.setDate(latest.getDate() + 90);
  latest.setHours(23, 59, 59, 999);
  if (flexibleRequest) {
    if (Number.isNaN(selected.getTime()) || !isPaymentMethod(details.paymentMethod)) {
      throw new Error('Could not place this request. Please try again.');
    }
    return;
  }
  if (
    Number.isNaN(selected.getTime()) ||
    selected < today ||
    selected > latest ||
    !getWorkingDays(service).includes(selected.getDay()) ||
    !getServiceSlots(service).includes(details.timeSlot) ||
    !isPaymentMethod(details.paymentMethod)
  ) {
    throw new Error('Choose a valid date and time.');
  }
  if (isSlotPast(details.scheduledDate, details.timeSlot)) {
    throw new Error('That time has already passed. Please pick an upcoming time.');
  }
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<MarketplaceState>(initialState);
  const { session, isProvider } = useAuth();
  const sessionUser = session?.user.id ?? null;
  const STORAGE_KEY = `${legacyKey}:${sessionUser ?? 'guest'}`;
  const currentOwner = useRef(sessionUser);
  currentOwner.current = sessionUser;
  const [loadedKey, setLoadedKey] = useState('');
  const hydrated = loadedKey === STORAGE_KEY;
  const [storedBook, setBook] = useState<Book>();
  const [failedOwner, setFailedOwner] = useState('');
  const [attempt, retry] = useState(0);
  const book = storedBook?.owner === sessionUser ? storedBook : undefined;
  const selected = book?.addresses[0];
  const location = selected ? addressText(selected) : '';
  useEffect(() => {
    let active = true;
    setBook(undefined);
    setFailedOwner('');
    if (sessionUser)
      loadBook(sessionUser)
        .then((value) => {
          if (active) setBook(value);
        })
        .catch(() => {
          if (active) setFailedOwner(sessionUser);
        });
    return () => {
      active = false;
    };
  }, [sessionUser, attempt]);

  useEffect(() => {
    let active = true;
    setState(initialState);
    setBookings([]);
    setBookingAlert(null);
    setRequestAlert(null);
    setAwaitingConfirmation([]);
    const user = session?.user;
    async function readScoped() {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw || !user?.email) return raw;
      const legacy = await AsyncStorage.getItem(legacyKey);
      // Never assign anonymous history to the next person on a shared phone.
      if (legacy && JSON.parse(legacy)?.profile?.email?.toLowerCase() === user.email.toLowerCase()) return legacy;
      return null;
    }
    readScoped()
      .then((raw) => {
        if (!active) return;
        const saved = JSON.parse(raw || '{}') as Partial<MarketplaceState> & { location?: string };
        delete saved.location;
        if (user && (!saved.profile || saved.profile.name === 'Guest'))
          saved.profile = {
            name: String(user.user_metadata?.name || user.email?.split('@')[0] || 'Guest'),
            email: user.email || '',
            phone: String(user.user_metadata?.phone || ''),
          };
        const requests = Array.isArray(saved.requests)
          ? saved.requests.map((request) => {
              // Older saved requests used "(demo)" in their status; keep them under the new names.
              const old = String(request.status);
              return {
                ...request,
                status:
                  (old === 'Placed' || old === 'Placed (demo)') && request.checkout
                    ? ('Placed' as const)
                    : old === 'Cancelled' || old === 'Cancelled (demo)'
                      ? ('Cancelled' as const)
                      : ('Pending checkout' as const),
              };
            })
          : [];
        setState({
          ...initialState,
          ...saved,
          requests,
          customServices: Array.isArray(saved.customServices) ? saved.customServices : [],
        });
      })
      .catch(() => {
        if (active) setState(initialState);
      })
      .finally(() => {
        if (active) setLoadedKey(STORAGE_KEY);
      });
    return () => {
      active = false;
    };
  }, [STORAGE_KEY]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const bookingsRef = useRef<Booking[]>(bookings);
  bookingsRef.current = bookings;
  const [bookingAlert, setBookingAlert] = useState<MarketplaceContextValue['bookingAlert']>(null);
  const knownBookingIds = useRef<Set<string> | null>(null);
  const [requestAlert, setRequestAlert] = useState<MarketplaceContextValue['requestAlert']>(null);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState<string[]>([]);
  // Proposal messages the customer already heard about, and bookings they just confirmed themselves (no "accepted" pop-up for those).
  const knownProposals = useRef<Set<string>>(new Set());
  const selfConfirmed = useRef<Set<string>>(new Set());
  const checkNow = useRef<() => void>(() => {});
  // Always the latest saved data, so background checks compare against what the screen shows.
  const stateRef = useRef(state);
  stateRef.current = state;
  // Ratings customers gave, worked out per service. Each service has its own rating.
  const [ratingStats, setRatingStats] = useState<Record<string, RatingStat>>({});
  const [myRatings, setMyRatings] = useState<Record<string, number>>({});
  const loadRatings = () => {
    fetchRatingStats().then(setRatingStats).catch(() => {});
  };

  // Load shared services once the saved data is in, again when someone signs in or out, and when the app comes back to the foreground.
  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    const refresh = () => {
      fetchRemoteServices()
        .then((remote) => {
          if (!active) return;
          setState((previous) => {
            const remoteIds = new Set(remote.map((item) => item.id));
            const deviceOnly = previous.customServices.filter((item) => !item.synced && !remoteIds.has(item.id));
            const next = { ...previous, customServices: [...remote, ...deviceOnly] };
            void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            return next;
          });
        })
        .catch(() => {});
    };
    refresh();
    loadRatings();
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        refresh();
        loadRatings();
      }
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [hydrated, sessionUser]);

  // Customers: remember which completed bookings they already rated.
  useEffect(() => {
    if (!sessionUser) {
      setMyRatings({});
      return;
    }
    let active = true;
    fetchMyRatings(sessionUser)
      .then((mine) => {
        if (active) setMyRatings(mine);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sessionUser]);

  // Providers: load bookings, then keep them fresh (live updates, every 30 seconds, and when the app comes back to the foreground).
  useEffect(() => {
    knownBookingIds.current = null;
    if (!isProvider || !sessionUser) {
      setBookings([]);
      return;
    }
    let active = true;
    const load = () => {
      fetchProviderBookings(sessionUser)
        .then((list) => {
          if (!active) return;
          const known = knownBookingIds.current;
          if (known) {
            const fresh = list.find((item) => !known.has(item.id) && item.status === 'new');
            if (fresh) setBookingAlert({ id: fresh.id, customerName: fresh.customerName, serviceTitle: fresh.serviceTitle, chat: isFlexibleSlot(fresh.timeSlot) });
          }
          knownBookingIds.current = new Set(list.map((item) => item.id));
          setBookings(list);
        })
        .catch(() => {});
    };
    load();
    let stopListening = () => {};
    try {
      stopListening = subscribeToProviderBookings(sessionUser, load);
    } catch {
      // live updates are optional; the timer below still picks up new bookings
    }
    const timer = setInterval(load, 30000);
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active') load();
    });
    return () => {
      active = false;
      stopListening();
      clearInterval(timer);
      sub.remove();
    };
  }, [isProvider, sessionUser]);

  // Customers: hydrate bookings from Supabase across devices and announce provider answers.
  useEffect(() => {
    if (!hydrated || !sessionUser) return;
    let active = true;
    const check = () => {
      fetchCustomerBookings(sessionUser)
        .then((remote) => {
          if (!active) return;
          const current = stateRef.current;
          const remoteById = new Map(remote.map((item) => [item.id, item]));
          const localIds = new Set(current.requests.map((item) => item.id));
          const dismissed = new Set(current.dismissedRequestIds ?? []);
          let announce = null as MarketplaceContextValue['requestAlert'];
          let changed = false as boolean;
          const updatedLocal = current.requests.map((request) => {
            const booking = remoteById.get(request.id);
            if (!request.providerNotified || !booking) return request;
            let updated = request;
            // Keep this device's copy in step with the shared booking (agreed date, time, area and price).
            const details = request.checkout;
            if (details && (details.scheduledDate !== booking.scheduledDate || details.timeSlot !== booking.timeSlot || details.total !== booking.total || (booking.serviceArea && request.serviceArea !== booking.serviceArea))) {
              changed = true;
              updated = {
                ...updated,
                serviceArea: booking.serviceArea || updated.serviceArea,
                checkout: { ...details, scheduledDate: booking.scheduledDate, timeSlot: booking.timeSlot, total: booking.total },
              };
            }
            const answer = booking.status;
            const nextStatus = answer === 'cancelled' ? 'Cancelled' as const : updated.status;
            if (answer === (request.providerStatus ?? 'new') && nextStatus === updated.status) return updated;
            changed = true;
            if (answer === 'confirmed' || answer === 'completed' || answer === 'declined') {
              const service = getService(request.serviceId);
              const mine = answer === 'confirmed' && selfConfirmed.current.has(request.id);
              // Tell them about the most important change: a fresh accept or decline beats a later "completed".
              // Confirming a request in the chat is their own action, so it gets no pop-up.
              if (!mine && (!announce || answer !== 'completed')) {
                announce = { id: `${request.id}-${answer}`, requestId: request.id, status: answer, serviceTitle: service?.title ?? booking.serviceTitle ?? 'your service', provider: service?.provider ?? booking.providerName ?? 'The provider' };
              }
            }
            return { ...updated, status: nextStatus, providerStatus: answer };
          });
          // Hydrate any remote bookings that don't exist in local storage yet (e.g. booked from another device or after clearing cache).
          const missingFromLocal: ServiceRequest[] = [];
          for (const booking of remote) {
            if (localIds.has(booking.id) || dismissed.has(booking.id)) continue;
            changed = true;
            missingFromLocal.push({
              id: booking.id,
              serviceId: booking.serviceId,
              serviceArea: booking.serviceArea || undefined,
              createdAt: booking.createdAt,
              status: booking.status === 'cancelled' ? 'Cancelled' : 'Placed',
              checkout: {
                scheduledDate: booking.scheduledDate,
                timeSlot: booking.timeSlot,
                paymentMethod: isPaymentMethod(booking.paymentMethod) ? booking.paymentMethod : 'Pay after service',
                total: booking.total,
              },
              providerNotified: true,
              providerStatus: booking.status,
            });
          }
          if (!changed) return;
          const requests = [...missingFromLocal, ...updatedLocal].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          const next = { ...current, requests };
          stateRef.current = next;
          setState(next);
          void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          if (announce) setRequestAlert(announce);
        })
        .catch(() => {});
      // Finalized requests from providers that wait for this customer's confirmation.
      const open = stateRef.current.requests.filter((request) => request.status === 'Placed' && request.providerNotified && !['completed', 'declined', 'cancelled'].includes(request.providerStatus ?? '')).map((request) => request.id);
      fetchPendingProposals(open)
        .then((pending) => {
          if (!active) return;
          setAwaitingConfirmation(Object.keys(pending));
          for (const [bookingId, messageId] of Object.entries(pending)) {
            if (knownProposals.current.has(messageId)) continue;
            knownProposals.current.add(messageId);
            const request = stateRef.current.requests.find((item) => item.id === bookingId);
            const service = getService(request?.serviceId);
            setRequestAlert({ id: `${messageId}-proposal`, requestId: bookingId, status: 'proposal', serviceTitle: service?.title ?? 'your service', provider: service?.provider ?? 'The provider' });
          }
        })
        .catch(() => {});
    };
    checkNow.current = check;
    check();
    let stopListening = () => {};
    try {
      stopListening = subscribeToCustomerBookings(sessionUser, check);
    } catch {
      // live updates are optional; the timer below still picks up answers
    }
    const timer = setInterval(check, 30000);
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active') check();
    });
    return () => {
      active = false;
      stopListening();
      clearInterval(timer);
      sub.remove();
    };
  }, [hydrated, sessionUser]);

  const save = (next: MarketplaceState) => {
    setState(next);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  // Each provider-added service carries its own rating from the ratings table (0 reviews until someone rates it).
  const ratedCustomServices = useMemo(
    () => state.customServices.map((service) => {
      const stat = ratingStats[service.id];
      return stat ? { ...service, rating: stat.rating, reviews: stat.reviews } : { ...service, rating: 0, reviews: 0 };
    }),
    [state.customServices, ratingStats],
  );

  // Keep the lookup helpers in constants/marketplace.ts aware of services providers added.
  setCustomMarketplace(ratedCustomServices);

  async function checkDestination(service: Service | undefined, area?: string) {
    if (!service || !selected || !sessionUser || !covers(service, selected) || (area && area !== location)) {
      throw new Error('This service is unavailable for that address. Choose a covered address and start a new request.');
    }
    await verifyCoverage(service.id, selected);
    if (currentOwner.current !== sessionUser) throw new Error('Account changed.');
    return location;
  }

  const value = useMemo<MarketplaceContextValue>(() => ({
    ...state,
    customServices: ratedCustomServices,
    hydrated,
    allServices: getAllServices(),
    addCustomService: async (input, owner) => {
      const businessName = owner.businessName.trim();
      if (!businessName) throw new Error('Your provider profile needs a business name.');
      const slug = input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'service';
      const imageUrl = await resolveImage(input.image, owner.id, input.imageType);
      const service: Service = {
        id: `custom-${slug}-${Date.now().toString(36)}`,
        title: input.title,
        subtitle: input.subtitle,
        category: input.category,
        price: input.price,
        provider: businessName,
        providerAbout: owner.about?.trim() ?? '',
        rating: 0,
        reviews: 0,
        image: input.category === 'cleaning' ? 'cleaning' : 'repair',
        area: input.area,
        serviceAreas: input.serviceAreas,
        ownerId: owner.id,
        active: true,
        synced: false,
        imageUrl,
        workStart: input.workStart ?? DEFAULT_WORK_START,
        workEnd: input.workEnd ?? DEFAULT_WORK_END,
        workStartMin: input.workStartMin ?? (input.workStart ?? DEFAULT_WORK_START) * 60,
        workEndMin: input.workEndMin ?? (input.workEnd ?? DEFAULT_WORK_END) * 60,
        workDays: input.workDays ?? ALL_DAYS,
        flexible: input.flexible === true,
      };
      // Try the shared database first so every customer can see it; fall back to this device only.
      let synced = false;
      try {
        await insertRemoteService(service);
        synced = true;
      } catch {
        synced = false;
      }
      const saved: Service = { ...service, synced };
      const next: MarketplaceState = { ...state, customServices: [saved, ...state.customServices] };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
      return { service: saved, synced };
    },
    updateCustomService: async (serviceId, changes) => {
      const current = state.customServices.find((item) => item.id === serviceId);
      if (!current) throw new Error('Service not found.');
      const { image, imageType, ...fields } = changes;
      // Upload a newly picked photo; keep the current one unless the provider changed or removed it.
      const imageSource = 'image' in changes ? image : current.imageUrl;
      const imageUrl = await resolveImage(imageSource, current.ownerId ?? '', imageType);
      const updated: Service = { ...current, ...fields, imageUrl };
      let synced = Boolean(current.synced);
      if (current.synced) {
        try {
          await updateRemoteService(updated);
        } catch {
          throw new Error('Could not save your changes. Check your connection and try again.');
        }
      } else {
        // A service that only lives on this device may now be able to reach the database.
        try {
          await insertRemoteService(updated);
          synced = true;
        } catch {
          synced = false;
        }
      }
      const next: MarketplaceState = {
        ...state,
        customServices: state.customServices.map((item) => (item.id === serviceId ? { ...updated, synced } : item)),
      };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
      return { synced };
    },
    removeCustomService: async (serviceId) => {
      const current = state.customServices.find((item) => item.id === serviceId);
      if (!current) throw new Error('Service not found.');
      if (current.synced) {
        try {
          await deleteRemoteService(serviceId);
        } catch {
          throw new Error('Could not remove this service. Check your connection and try again.');
        }
      }
      const next: MarketplaceState = {
        ...state,
        customServices: state.customServices.filter((item) => item.id !== serviceId),
        favorites: state.favorites.filter((id) => id !== serviceId),
        requests: state.requests.filter((request) => request.serviceId !== serviceId),
      };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
    },
    refreshServices: async () => {
      let remote: Service[];
      try {
        remote = await fetchRemoteServices();
      } catch {
        return; // database not set up yet or offline: keep what we have
      }
      if (currentOwner.current !== sessionUser) return;
      setState((previous) => {
        const remoteIds = new Set(remote.map((item) => item.id));
        // Keep services that only live on this device; everything else comes from the database.
        const deviceOnly = previous.customServices.filter((item) => !item.synced && !remoteIds.has(item.id));
        const next = { ...previous, customServices: [...remote, ...deviceOnly] };
        void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    },
    bookings,
    unseenBookingCount: bookings.filter((item) => !item.seen).length,
    pendingBookingCount: bookings.filter((item) => item.status === 'new').length,
    bookingAlert,
    requestAlert,
    awaitingConfirmation,
    refreshBookings: async () => {
      if (!sessionUser) return [];
      try {
        const list = await fetchProviderBookings(sessionUser);
        knownBookingIds.current = new Set(list.map((item) => item.id));
        bookingsRef.current = list;
        setBookings(list);
        return list;
      } catch {
        // table not set up yet or offline: keep what we have
        return bookingsRef.current;
      }
    },
    markBookingsSeen: async (list) => {
      const source = list ?? bookingsRef.current;
      const ids = source.filter((item) => !item.seen).map((item) => item.id);
      if (ids.length === 0) return;
      setBookings((previous) => {
        const updated = previous.map((item) => (ids.includes(item.id) ? { ...item, seen: true } : item));
        bookingsRef.current = updated;
        return updated;
      });
      try {
        await markRemoteBookingsSeen(ids);
      } catch {
        // harmless: they will show as new again next time
      }
    },
    updateBookingStatus: async (bookingId, status) => {
      const before = bookingsRef.current;
      const target = before.find((item) => item.id === bookingId);
      if (status === 'confirmed' && target && !isFlexibleSlot(target.timeSlot)) {
        const conflict = before.find(
          (item) =>
            item.id !== bookingId &&
            item.status === 'confirmed' &&
            !isFlexibleSlot(item.timeSlot) &&
            item.scheduledDate === target.scheduledDate &&
            item.timeSlot === target.timeSlot,
        );
        if (conflict) {
          throw new Error(`You already accepted "${conflict.serviceTitle}" for ${conflict.customerName} at that date and time.`);
        }
      }
      setBookings((previous) => {
        const updated = previous.map((item) => (item.id === bookingId ? { ...item, status } : item));
        bookingsRef.current = updated;
        return updated;
      });
      try {
        await setRemoteBookingStatus(bookingId, status);
      } catch (err) {
        bookingsRef.current = before;
        setBookings(before);
        if (err instanceof Error && err.message === 'SLOT_TAKEN') {
          throw new Error('That date and time is already reserved by another confirmed booking.');
        }
        throw new Error('Could not update this booking. Check your connection and try again.');
      }
    },
    location,
    addresses: book?.addresses ?? [],
    bookReady: !!book,
    bookError: failedOwner === sessionUser,
    retryBook: () => retry((n) => n + 1),
    localBook: !!book?.local,
    saveAddress: async (address) => {
      if (!book) throw new Error('Wait for your addresses to load.');
      const updated = { ...book, addresses: selectAddress(book.addresses, address) };
      await saveBook(updated);
      if (currentOwner.current !== book.owner) throw new Error('Account changed.');
      setBook(updated);
    },
    nearby: nearbyServices(getAllServices(), selected),
    toggleFavorite: (serviceId) => {
      const favorites = state.favorites.includes(serviceId)
        ? state.favorites.filter((id) => id !== serviceId)
        : [...state.favorites, serviceId];
      save({ ...state, favorites });
    },
    addRequest: async (serviceId, serviceArea) => {
      if (!getService(serviceId)) throw new Error('Service not found.');
      serviceArea = await checkDestination(getService(serviceId), serviceArea);
      const request: ServiceRequest = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        serviceId,
        serviceArea,
        createdAt: new Date().toISOString(),
        status: 'Pending checkout',
      };
      const next = { ...state, requests: [request, ...state.requests] };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
      return request.id;
    },
    bookServiceDirectly: async (serviceId, serviceArea, details) => {
      const service = getService(serviceId);
      if (!service) throw new Error('Service not found.');
      if (!session) throw new Error('Sign in to book this service.');
      if (service.ownerId && service.ownerId === session.user.id) {
        throw new Error('You cannot book your own service.');
      }
      validateSchedule(service, details);
      const total = service.price;
      const isFlexible = isFlexibleSlot(details.timeSlot);
      if (!isFlexible) {
        const slotTaken = stateRef.current.requests.some(
          (item) =>
            item.serviceId === service.id &&
            item.status === 'Placed' &&
            item.checkout?.scheduledDate === details.scheduledDate &&
            item.checkout?.timeSlot === details.timeSlot &&
            item.providerStatus !== 'declined' &&
            item.providerStatus !== 'cancelled',
        );
        if (slotTaken) throw new Error('That time is already reserved. Please pick another time.');
      }
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const finalSlot = isFlexible ? `${FLEXIBLE_SLOT} ${id}` : details.timeSlot;
      const resolvedArea = await checkDestination(service, serviceArea);
      let providerNotified = false;
      if (service.ownerId) {
        const meta = session.user.user_metadata ?? {};
        const savedName = stateRef.current.profile.name && stateRef.current.profile.name !== 'Guest' ? stateRef.current.profile.name : '';
        try {
          await insertRemoteBooking({
            id,
            serviceId: service.id,
            serviceTitle: service.title,
            providerName: service.provider,
            ownerId: service.ownerId,
            customerName: savedName || String(meta.full_name ?? meta.name ?? '').trim() || session.user.email || 'Customer',
            customerPhone: stateRef.current.profile.phone || String(meta.phone ?? meta.phone_number ?? ''),
            serviceArea: resolvedArea,
            scheduledDate: details.scheduledDate,
            timeSlot: finalSlot,
            paymentMethod: details.paymentMethod,
            total,
          });
          providerNotified = true;
        } catch (error) {
          if (error instanceof Error && error.message === 'SLOT_TAKEN') {
            throw new Error('That time was just reserved by someone else. Please pick another time.');
          }
          throw new Error('Could not send your booking to the provider. Check your connection and try again.');
        }
      }
      const request: ServiceRequest = {
        id,
        serviceId: service.id,
        serviceArea: resolvedArea,
        createdAt: new Date().toISOString(),
        status: 'Placed',
        checkout: { ...details, timeSlot: finalSlot, total },
        providerNotified,
        providerStatus: providerNotified ? 'new' : undefined,
      };
      const next: MarketplaceState = { ...stateRef.current, requests: [request, ...stateRef.current.requests] };
      stateRef.current = next;
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
      return request;
    },
    startChatRequest: async (serviceId, serviceArea, firstMessage) => {
      const service = getService(serviceId);
      if (!service) throw new Error('Service not found.');
      if (!session || !service.ownerId) throw new Error('This provider cannot be reached in chat yet.');
      if (service.ownerId === session.user.id) throw new Error('You cannot book your own service.');
      serviceArea = await checkDestination(service, serviceArea);
      const text = firstMessage.trim();
      // One open chat per service and address: pick up where the customer left off instead of starting another.
      const existing = state.requests.find((item) => item.serviceId === serviceId && item.serviceArea === serviceArea && item.status === 'Placed' && item.providerNotified &&
        !['completed', 'declined', 'cancelled'].includes(item.providerStatus ?? ''));
      if (existing) {
        let messageSent = false;
        if (text) {
          try {
            await sendMessage(existing.id, text);
            messageSent = true;
          } catch {
            messageSent = false;
          }
        }
        return { requestId: existing.id, reused: true, messageSent };
      }
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const meta = session.user.user_metadata ?? {};
      const savedName = state.profile.name && state.profile.name !== 'Guest' ? state.profile.name : '';
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      // No date and time yet: the booking carries a unique "Flexible" placeholder until the customer confirms what the provider finalizes.
      const details = { scheduledDate: today, timeSlot: `${FLEXIBLE_SLOT} ${id}`, paymentMethod: 'Cash' as const };
      try {
        await insertRemoteBooking({
          id,
          serviceId: service.id,
          serviceTitle: service.title,
          providerName: service.provider,
          ownerId: service.ownerId,
          customerName: savedName || String(meta.full_name ?? meta.name ?? '').trim() || session.user.email || 'Customer',
          customerPhone: state.profile.phone || String(meta.phone ?? meta.phone_number ?? ''),
          serviceArea: serviceArea ?? service.area,
          ...details,
          total: service.price,
        });
      } catch {
        throw new Error('Could not reach the provider. Check your connection and try again.');
      }
      const request: ServiceRequest = {
        id,
        serviceId,
        serviceArea,
        createdAt: now.toISOString(),
        status: 'Placed',
        checkout: { ...details, total: service.price },
        providerNotified: true,
        providerStatus: 'new',
      };
      const next = { ...state, requests: [request, ...state.requests] };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
      let messageSent = false;
      if (text) {
        try {
          await sendMessage(id, text);
          messageSent = true;
        } catch {
          messageSent = false;
        }
      }
      return { requestId: id, reused: false, messageSent };
    },
    confirmChatRequest: async (requestId, messageId) => {
      await confirmProposal(messageId);
      selfConfirmed.current.add(requestId);
      setAwaitingConfirmation((previous) => previous.filter((item) => item !== requestId));
      checkNow.current(); // pull in the agreed date, time and price right away
    },
    removeRequests: async (requestIds) => {
      const ids = new Set(requestIds);
      const next = { ...state, requests: state.requests.filter((request) => !ids.has(request.id)), dismissedRequestIds: [...new Set([...(state.dismissedRequestIds ?? []), ...requestIds])] };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
    },
    removeRequest: async (requestId) => {
      if (!state.requests.some((request) => request.id === requestId)) throw new Error('Request not found.');
      const next = { ...state, requests: state.requests.filter((request) => request.id !== requestId), dismissedRequestIds: [...new Set([...(state.dismissedRequestIds ?? []), requestId])] };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
    },
    checkoutRequest: async (requestId, details) => {
      const request = stateRef.current.requests.find((item) => item.id === requestId);
      const service = getService(request?.serviceId);
      if (!request || request.status !== 'Pending checkout' || !service) {
        throw new Error('This request is no longer available for checkout.');
      }
      if (session && service.ownerId && service.ownerId === session.user.id) {
        throw new Error('You cannot book your own service.');
      }
      validateSchedule(service, details);
      const total = service.price;
      const destination = await checkDestination(service, request.serviceArea);
      // A date and time that someone already booked is reserved for them (until the provider declines or cancels it).
      if (!isFlexibleSlot(details.timeSlot)) {
        const slotTaken = stateRef.current.requests.some((item) => item.id !== requestId && item.serviceId === service.id && item.status === 'Placed' &&
          item.checkout?.scheduledDate === details.scheduledDate && item.checkout?.timeSlot === details.timeSlot &&
          item.providerStatus !== 'declined' && item.providerStatus !== 'cancelled');
        if (slotTaken) throw new Error('That time is already reserved. Please pick another time.');
      }
      // Tell the provider: send the booking to the shared database (only for services providers added in the app).
      let providerNotified = false;
      if (service.ownerId && session) {
        const meta = session.user.user_metadata ?? {};
        const savedName = stateRef.current.profile.name && stateRef.current.profile.name !== 'Guest' ? stateRef.current.profile.name : '';
        try {
          await insertRemoteBooking({
            id: request.id,
            serviceId: service.id,
            serviceTitle: service.title,
            providerName: service.provider,
            ownerId: service.ownerId,
            customerName: savedName || String(meta.full_name ?? meta.name ?? '').trim() || session.user.email || 'Customer',
            customerPhone: stateRef.current.profile.phone || String(meta.phone ?? meta.phone_number ?? ''),
            serviceArea: destination,
            scheduledDate: details.scheduledDate,
            timeSlot: details.timeSlot,
            paymentMethod: details.paymentMethod,
            total,
          });
          providerNotified = true;
        } catch (error) {
          if (error instanceof Error && error.message === 'SLOT_TAKEN') throw new Error('That time was just reserved by someone else. Please pick another time.');
          throw new Error('Could not send your booking to the provider. Check your connection and try again.');
        }
      }
      const next: MarketplaceState = {
        ...stateRef.current,
        requests: stateRef.current.requests.map((item) => item.id === requestId
          ? { ...item, serviceArea: destination, status: 'Placed', checkout: { ...details, total }, providerNotified, providerStatus: providerNotified ? 'new' as const : undefined }
          : item),
      };
      stateRef.current = next;
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
    },
    cancelRequest: async (requestId) => {
      const request = stateRef.current.requests.find((item) => item.id === requestId);
      if (!request || request.status !== 'Placed') {
        throw new Error('Only placed requests can be cancelled.');
      }
      if (request.providerNotified) {
        try {
          await cancelRemoteBooking(requestId);
        } catch {
          throw new Error('Could not cancel with the provider. Check your connection and try again.');
        }
      }
      const next: MarketplaceState = {
        ...stateRef.current,
        requests: stateRef.current.requests.map((item) => item.id === requestId
          ? { ...item, status: 'Cancelled', providerStatus: item.providerNotified ? 'cancelled' : item.providerStatus }
          : item),
      };
      stateRef.current = next;
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setState(next);
    },
    myRatings,
    rateRequest: async (requestId, stars, comment = '') => {
      const request = state.requests.find((item) => item.id === requestId);
      if (!request || !sessionUser) throw new Error('Sign in to rate this service.');
      if (request.providerStatus !== 'completed') throw new Error('You can rate a service once the provider marks it as done.');
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error('Choose 1 to 5 stars.');
      const meta = session?.user.user_metadata ?? {};
      const savedName = state.profile.name && state.profile.name !== 'Guest' ? state.profile.name : '';
      const customerName = savedName || String(meta.name ?? '').trim() || 'Customer';
      await insertRemoteRating(requestId, request.serviceId, stars, comment.slice(0, 500), customerName);
      setMyRatings((previous) => ({ ...previous, [requestId]: stars }));
      loadRatings();
    },
    updateProfile: (profile) => save({ ...state, profile }),
    setNotificationsEnabled: (notificationsEnabled) => save({ ...state, notificationsEnabled }),
    signOut: async () => {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    },
  }), [book, failedOwner, state, ratedCustomServices, myRatings, hydrated, bookings, bookingAlert, requestAlert, awaitingConfirmation, sessionUser, session]);

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
}

export function useMarketplace() {
  const value = useContext(MarketplaceContext);
  if (!value) throw new Error('useMarketplace must be used inside MarketplaceProvider');
  return value;
}