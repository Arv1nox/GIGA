// Local PSGC directory, no address or coordinates sent to a search API. See data/NOTICE.md.
const rows: [string, string, string, string, number, number, string][] = require('../data/places.json');
export const places = rows.map(([code, region, province, city, lat, lng, names]) => ({
  code,
  region,
  province,
  city,
  lat,
  lng,
  barangays: names.split('|'),
}));
export type Place = (typeof places)[number];
export const regions = [...new Set(places.map((p) => p.region))];
export const byCode = new Map(places.map((p) => [p.code, p]));
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const key = (s: string) =>
  normalize(s.replace(/\s*\([^)]*\)/g, ''))
    .replace(/^(?:city of |municipality of |barangay |brgy |province of )| city$/g, '')
    .replace(/^sta /, 'santa ')
    .replace(/^sto /, 'santo ');
export type Address = {
  id: string;
  code: string;
  barangay: string;
  zone: string;
  label: string;
  house: string;
  building: string;
  unit: string;
};
export const blank: Address = {
  id: '',
  code: '',
  barangay: '',
  zone: '',
  label: '',
  house: '',
  building: '',
  unit: '',
};
export function complete(a: Address) {
  return (
    !!a &&
    Object.keys(blank).every((k) => typeof a[k as keyof Address] === 'string') &&
    !!a.id &&
    !!byCode.get(a.code)?.barangays.includes(a.barangay) &&
    !!(a.house.trim() || (a.building.trim() && a.unit.trim()))
  );
}
export function addressText(a: Address) {
  const p = byCode.get(a.code)!;
  return [a.house || `Unit ${a.unit}, ${a.building}`, a.zone, a.barangay, p.city, p.province, p.region]
    .filter(Boolean)
    .join(', ');
}
export function selectAddress(book: Address[], a: Address) {
  if (!complete(a)) throw new Error('Choose your barangay and enter a house number or both building and unit.');
  return [a, ...book.filter((item) => item.id !== a.id)];
}
export function nearest(lat: number, lng: number, city?: string) {
  let best: Place | undefined;
  let min = 25;
  for (const p of places) {
    if (!p.lat || (city && key(p.city) !== key(city))) continue;
    const km = 111.2 * Math.hypot(p.lat - lat, (p.lng - lng) * Math.cos((lat * Math.PI) / 180));
    if (km < min) {
      min = km;
      best = p;
    }
  }
  if (!best && city) {
    const matches = places.filter((p) => key(p.city) === key(city));
    if (matches.length === 1 && !matches[0].lat) return matches[0];
  }
  return best;
}
export function matchBarangay(p: Place, name: string) {
  return p.barangays.find((b) => key(b) === key(name)) || '';
}
export const cityLabel = (p: Place) => `${p.city}, ${p.province || p.region}`;
const cities = new Map<string, Place[]>();
for (const p of places) cities.set(key(p.city), [...(cities.get(key(p.city)) || []), p]);
function resolveCity(name: string, context?: Place) {
  const [city, parent] = name.split(',').map(key);
  const options = cities.get(city) || [];
  if (parent) return options.find((p) => key(p.province || p.region) === parent);
  if (options.length === 1) return options[0];
  const local = options.filter((p) => p.region === context?.region);
  if (local.length === 1) return local[0];
  // Legacy Gibo listings used unqualified Naga City in Camarines Sur.
  return city === 'naga' && !context ? byCode.get('0501724') : undefined;
}
const qualifiedNames = new Set(places.map(cityLabel));
export function parseAreas(text: string) {
  const entries = text.split(';').flatMap((raw) => {
    const parts = raw.split(',').map((t) => t.trim());
    if (
      qualifiedNames.has(raw.trim()) ||
      qualifiedNames.has(parts.slice(1).join(', ')) ||
      (parts.length > 1 && resolveCity(raw))
    )
      return [raw.trim()];
    return parts;
  });
  return [...new Set(entries.filter(Boolean))];
}
type Listing = { area: string; serviceAreas: string[]; active?: boolean; synced?: boolean };
export function covers(service: Listing, address?: Address) {
  const p = address && byCode.get(address.code);
  if (!address || !p || service.active === false || service.synced === false) return false;
  const base = resolveCity(service.area) || resolveCity(service.area.split(',').slice(1).join(','));
  let areas = service.serviceAreas.length ? service.serviceAreas : [service.area];
  // Older provider forms split even a qualified city into two entries.
  if (areas.length === 2 && resolveCity(areas.join(', '))) areas = [areas.join(', ')];
  return areas.some((raw) => {
    const [first, ...rest] = raw.split(',');
    const area = key(first);
    if (!area) return false;
    if (rest.length && area === key(address.barangay) && resolveCity(rest.join(','), base) === p) return true;
    if (rest.length) return resolveCity(raw, base) === p;
    if (/^(brgy\.?|barangay) /i.test(first.trim())) return base === p && area === key(address.barangay);
    if (base?.barangays.some((b) => key(b) === area) && !/\bcity\b/i.test(first))
      return base === p && area === key(address.barangay);
    const city = resolveCity(raw, base);
    if (city) return city === p;
    if (cities.has(area)) return false;
    return (
      area === key(p.province) ||
      normalize(raw) === normalize(p.region) ||
      (area === 'metro manila' && p.code.startsWith('13'))
    );
  });
}

// Only rank eligible services; a short distance is never permission to serve an address.
// Unknown base locations sort last. Stable ties retain newest-first ordering.
export function nearbyServices<T extends Listing>(list: T[], address?: Address): T[] {
  const destination = address && byCode.get(address.code);
  if (!destination) return [];
  return list
    .filter((s) => covers(s, address))
    .map((service) => {
      const base = resolveCity(service.area);
      const distance =
        base === destination
          ? 0
          : base?.lat && destination.lat
            ? Math.hypot(
                base.lat - destination.lat,
                (base.lng - destination.lng) * Math.cos((destination.lat * Math.PI) / 180),
              )
            : Infinity;
      return { service, distance };
    })
    .sort((a, b) => a.distance - b.distance)
    .map((item) => item.service);
}
