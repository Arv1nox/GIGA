// Run with node --test tests/addresses.test.cjs; no network or real account required.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(require.resolve('../' + file), 'utf8'), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const result = {};
  new Function('exports', 'require', code)(result, (id) => dependencies[id] ?? require(id));
  return result;
}
const address = load('lib/addresses.ts');
const { places, byCode, blank, complete, nearest, addressText, covers, parseAreas, selectAddress } = address;
const home = { ...blank, id: '1', house: '12', code: '0501724', barangay: 'San Felipe' };
const office = { ...blank, id: '2', building: 'Center', unit: '1A', code: '0501728', barangay: 'Anayan' };
const listing = { area: 'Pili', serviceAreas: ['Naga City', 'Pili'], active: true };
test('Philippine directory and administrative exceptions', () => {
  assert.equal(address.regions.length, 18);
  assert.equal(places.length, byCode.size);
  assert.ok(places.reduce((sum, p) => sum + p.barangays.length, 0) > 42000);
  const bicol = places.filter((p) => p.region.includes('Bicol'));
  assert.equal(new Set(bicol.map((p) => p.province)).size, 6);
  for (const a of [home, office])
    assert.ok(
      bicol.some((p) => p.province === 'Camarines Sur' && p.code === a.code && p.barangays.includes(a.barangay)),
    );
  for (const city of ['Quezon City', 'Pateros', 'Baguio City', 'Davao City'])
    assert.ok(places.some((p) => p.city === city && !p.province && p.barangays.length));
  assert.equal(address.matchBarangay(byCode.get(home.code), 'Brgy. Concepcion Pequena'), 'Concepcion Pequeña');
});
test('required details, editing and switching leave snapshots intact', () => {
  assert.ok(!complete(blank));
  assert.ok(!complete({ ...office, unit: ' ' }));
  assert.ok(!complete({ ...home, barangay: office.barangay }));
  let book = selectAddress([], home);
  const original = addressText(book[0]);
  book = selectAddress(book, office);
  assert.match(addressText(book[0]), /Unit 1A, Center/);
  book = selectAddress(book, { ...home, house: '42' });
  assert.equal(book.length, 2);
  assert.equal(book[0].house, '42');
  assert.match(original, /^12, San Felipe, Naga City/);
});
test('provider coverage across cities, exact barangays, stale and inactive listings', () => {
  assert.ok(covers(listing, home) && covers(listing, office));
  assert.ok(!covers({ ...listing, active: false }, home));
  assert.ok(!covers({ ...listing, synced: false }, home));
  assert.ok(!covers({ ...listing, serviceAreas: ['Pili'] }, home));
  assert.ok(!covers(listing, { ...home, code: '0702234', barangay: 'Alfaco' }));
  assert.ok(covers({ area: 'Naga City', serviceAreas: ['brgy. san felipe'] }, home));
  assert.ok(!covers({ area: 'Naga City', serviceAreas: ['Abella'] }, home));
  assert.ok(!covers({ area: 'Naga City, Cebu', serviceAreas: ['Naga City'] }, home));
  assert.ok(covers({ area: 'Pili', serviceAreas: ['San Felipe, Naga City, Camarines Sur'] }, home));
  assert.deepEqual(parseAreas('Abella, Triangulo; Pili, Camarines Sur'), [
    'Abella',
    'Triangulo',
    'Pili, Camarines Sur',
  ]);
  for (const p of places) {
    const label = address.cityLabel(p);
    assert.ok(
      covers({ area: label, serviceAreas: [label] }, { ...home, code: p.code, barangay: p.barangays[0] }),
      label,
    );
  }
});
test('GPS suggests rather than completing an address, including native permission denial', async () => {
  assert.equal(nearest(13.62, 123.19).code, home.code);
  assert.equal(nearest(13.557, 123.275).code, office.code);
  assert.equal(nearest(0, 0), undefined);
  const mock = {
    requestForegroundPermissionsAsync: async () => ({ granted: false }),
    Accuracy: { High: 1 },
    getCurrentPositionAsync: async () => ({ coords: { latitude: 13.62, longitude: 123.19 } }),
    reverseGeocodeAsync: async () => [{ city: 'Naga', district: 'San Felipe' }],
  };
  const loc = () =>
    load('lib/deviceLocation.ts', {
      'expo-location': mock,
      'react-native': { Platform: { OS: 'ios' } },
      './addresses': address,
    }).locate();
  await assert.rejects(loc());
  mock.requestForegroundPermissionsAsync = async () => ({ granted: true });
  const result = await loc();
  assert.equal(result.place.code, home.code);
  assert.equal(result.barangay, home.barangay);
  assert.equal(result.house, '');
});
test('accounts stay isolated on device and after migration; denied reads do not use fallback', async () => {
  const device = new Map(),
    remote = new Map();
  let error = { code: 'PGRST205' };
  const store = load('lib/addressStore.ts', {
    './addresses': address,
    '@react-native-async-storage/async-storage': {
      getItem: (k) => device.get(k),
      setItem: (k, v) => device.set(k, v),
      removeItem: (k) => device.delete(k),
    },
    './supabase': {
      supabase: {
        from: () => ({
          select: () => ({ eq: (_, id) => ({ maybeSingle: () => ({ error, data: remote.get(id) }) }) }),
          upsert: (row) => {
            remote.set(row.owner_id, row);
            return { error };
          },
        }),
      },
    },
  });
  const a = await store.loadBook('one');
  assert.ok(a.local);
  await store.saveBook({ ...a, addresses: [home, office] });
  assert.deepEqual((await store.loadBook('two')).addresses, []);
  assert.deepEqual((await store.loadBook('one')).addresses, [home, office]);
  error = { code: '403' };
  await assert.rejects(store.loadBook('one'));
  error = null;
  assert.deepEqual((await store.loadBook('one')).addresses, [home, office]);
  assert.equal(device.size, 0);
  assert.deepEqual(remote.get('one').addresses, [home, office]);
  assert.deepEqual((await store.loadBook('two')).addresses, []);
});
test('private routes gate both roles on login, restoration, logout and Back', () => {
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  let session = null,
    addresses = [];
  const mock = {
    'react-native': {},
    'expo-router': { Redirect: ({ href }) => href.pathname || href, usePathname: () => '/service/1' },
    '@/context/AuthContext': { useAuth: () => ({ session, loading: false }) },
    '@/context/MarketplaceContext': { useMarketplace: () => ({ bookReady: true, hydrated: true, addresses }) },
    '@/hooks/useColors': { useColors: () => ({}) },
    '@/components/AddressScreen': { AddressScreen: () => 'required' },
    '@/components/MarketplaceUI': {},
  };
  const { Access } = load('components/Access.tsx', mock);
  for (const role of ['customer', 'provider'])
    for (const name of ['(tabs)', 'service/[id]', 'add-service', 'settings/details', 'bookings', 'location']) {
      const screen = () => renderToStaticMarkup(React.createElement(Access, { name }, 'private'));
      session = { user: { id: role, user_metadata: { role } } };
      addresses = [];
      assert.equal(screen(), 'required');
      addresses = [home];
      assert.equal(screen(), 'private');
      session = null;
      assert.equal(screen(), '/login');
    }
});
test('checkout verifies latest coverage, pause and connection errors before sending', async () => {
  let data = { area: 'Pili', service_areas: ['Naga City'], active: true },
    error = null;
  const { verifyCoverage } = load('lib/remoteServices.ts', {
    './addresses': address,
    '@/constants/marketplace': {},
    '@/lib/supabase': {
      supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => ({ data, error }) }) }) }) },
    },
  });
  await verifyCoverage('listing', home);
  data.service_areas = ['Pili'];
  await assert.rejects(verifyCoverage('listing', home));
  data.active = false;
  await assert.rejects(verifyCoverage('listing', office));
  error = {};
  await assert.rejects(verifyCoverage('listing', office), /connection/);
});

test('Shop and Explore reorder on address change and never widen provider coverage', () => {
  const naga = { ...listing, area: 'Naga City' };
  const active = [listing, naga, { ...listing, active: false }];
  assert.deepEqual(address.nearbyServices(active, home), [naga, listing]);
  assert.deepEqual(address.nearbyServices(active, office), [listing, naga]);
  assert.deepEqual(address.nearbyServices(active, { ...home, code: '0702234', barangay: 'Alfaco' }), []);
});
test('web GPS supports denial, approximate suggestions and low accuracy', async () => {
  const { locate } = load('lib/deviceLocation.ts', {
    'expo-location': {},
    'react-native': { Platform: { OS: 'web' } },
    './addresses': address,
  });
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const geo = { getCurrentPosition: (_, deny) => deny(new Error('Denied')) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: geo } });
  try {
    await assert.rejects(locate());
    const coords = { latitude: 13.62, longitude: 123.19, accuracy: 50 };
    geo.getCurrentPosition = (ok) => ok({ coords });
    const result = await locate();
    assert.equal(result.place.code, home.code);
    assert.equal(result.barangay, '');
    coords.accuracy = 9000;
    await assert.rejects(locate());
  } finally {
    if (old) Object.defineProperty(globalThis, 'navigator', old);
    else delete globalThis.navigator;
  }
});
