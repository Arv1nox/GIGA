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
const market = load('constants/marketplace.ts');
const items = ['Extensions', 'Care', 'Gel'].map((title, i) => ({
  id: title,
  title,
  price: [500, 200, 350][i],
  provider: 'Studio',
  ownerId: 'one',
  active: true,
  category: ['art', 'other', 'cleaning'][i],
  serviceAreas: ['Abella'],
  subtitle: 'Details',
  reviews: 0,
  workDays: [i, 4],
  workStart: 8 + i,
}));
const other = { ...items[0], ownerId: 'two', id: 'other' };
const deps = {
  '@/constants/marketplace': market,
  'react-native': { StyleSheet: { create: (s) => s } },
  '@/components/MarketplaceUI': { uiStyles: {} },
  '@expo/vector-icons': {},
  '@/hooks/useColors': { useColors: () => ({}) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
};
test('shared days and slots intersect, disjoint schedules cannot proceed', () => {
  assert.deepEqual(market.commonSchedule(items).days, [4]);
  assert.equal(market.commonSchedule(items).slots[0], '10:00 AM');
  assert.deepEqual(market.commonSchedule([...items, { workDays: [6] }]).days, []);
});
test('profile selection, removal, adding more, checkout and switching between same-name providers', async () => {
  market.setCustomMarketplace([...items, other, { ...other, id: 'hidden', active: false }]);
  let id = 'one',
    state = [],
    index = 0,
    submitted;
  const React = {
    ...require('react'),
    useEffect: () => {},
    useRef: () => ({}),
    useState: (init) => {
      const i = index++;
      if (!(i in state)) state[i] = init;
      return [state[i], (v) => (state[i] = typeof v === 'function' ? v(state[i]) : v)];
    },
  };
  const screen = load('app/provider/[id].tsx', {
    ...deps,
    react: React,
    'expo-router': { useLocalSearchParams: () => ({ id }) },
    '@/components/RequestCheckout': { RequestCheckout: 'Checkout' },
    '@/context/AuthContext': { useAuth: () => ({ session: { user: { id: 'customer' } } }) },
    '@/context/MarketplaceContext': {
      useMarketplace: () => ({
        favorites: [],
        nearby: [...items, other],
        location: 'Abella',
        bookSelection: async (list) => {
          submitted = list;
          return { id: 'saved' };
        },
      }),
    },
  }).default;
  let key;
  function render() {
    const route = screen();
    if (key !== route.key) state = [];
    key = route.key;
    index = 0;
    const nodes = [];
    function visit(n) {
      if (Array.isArray(n)) return n.forEach(visit);
      if (n?.props) {
        nodes.push(n.props);
        visit(n.props.children);
      }
    }
    visit(route.type(route.props));
    return nodes;
  }
  const press = (label) => {
    const p = render().find((p) => p.label === label || p.accessibilityLabel === label);
    assert.ok(p && !p.disabled, label);
    p.onPress();
  };
  const total = () =>
    render()
      .find((p) => p.accessibilityLiveRegion === 'polite')
      .children.join('');
  assert.equal(render().filter((p) => p.accessibilityRole === 'checkbox').length, 3);
  press('Select Extensions');
  assert.match(total(), /1 selected · Subtotal ₱500/);
  press('Select Extensions');
  assert.match(total(), /^0/);
  for (const s of items) press('Select ' + s.title);
  assert.match(total(), /^3 selected · Subtotal ₱1,050/);
  press('Review booking');
  press('Remove Care');
  assert.match(total(), /^2 selected · Subtotal ₱850/);
  press('Add more services');
  press('Review booking');
  press('Continue to checkout');
  await render()
    .find((p) => p.onPlace)
    .onPlace({});
  assert.deepEqual(submitted, [items[0], items[2]]);
  assert.equal(render().find((p) => p.onPlace).mode, 'success');
  id = 'two';
  assert.match(total(), /^0/);
  assert.equal(render().filter((p) => p.accessibilityRole === 'checkbox').length, 1);
});
test('server response feeds both itemized dashboards, receipts, and legacy requests after listing deletion', async () => {
  const row = {
    id: 'request',
    service_id: items[0].id,
    service_title: 'Extensions + 2 more',
    owner_id: 'one',
    provider_name: 'Studio',
    customer_name: 'Test customer',
    customer_phone: '123',
    notes: 'Gate',
    scheduled_date: '2027-01-01',
    status: 'new',
    total: 1050,
    booking_items: items.map((s, i) => ({ ...s, service_id: s.id, position: i + 1 })).reverse(),
  };
  const supabase = {
    rpc: async (name, args) => {
      assert.equal(name, 'place_gibo_booking');
      assert.equal(args.p_items.length, 3);
      assert.equal(args.total, undefined);
      return { data: row };
    },
  };
  const api = load('lib/remoteBookings.ts', { ...deps, '@/lib/supabase': { supabase } });
  const request = await api.insertRemoteBooking({ id: 'request', ownerId: 'one' }, items);
  assert.equal(request.checkout.total, 1050);
  market.setCustomMarketplace([]);
  const service = market.requestService(request);
  assert.equal(service.title, row.service_title);
  const receipts = load('components/ReceiptModal.tsx', {
    ...deps,
    '@/constants/commission': load('constants/commission.ts'),
  });
  const provider = {
    ...request,
    total: request.checkout.total,
    scheduledDate: row.scheduled_date,
    serviceArea: '',
    paymentMethod: 'Cash',
  };
  const a = receipts.receiptFromRequest(request, service, 'changed'),
    b = receipts.receiptFromBooking(provider);
  assert.deepEqual(a.items, b.items);
  assert.equal(a.commissionRate, b.commissionRate);
  assert.equal(a.total, b.total);
  assert.equal(a.customerName, 'Test customer');
  const { BookingLines } = load('components/BookingLines.tsx', {
    ...deps,
    'react-native': {
      View: 'div',
      Text: ({ children }) => require('react').createElement('span', null, children),
    },
  });
  for (const record of [provider, request]) {
    const html = require('react-dom/server').renderToStaticMarkup(BookingLines({ record }));
    for (const text of ['Test customer', '123', 'Gate', 'Extensions', 'Care', 'Gel', '₱500', '₱350', '₱200'])
      assert.ok(html.includes(text));
  }
  assert.equal(market.requestService({ ...request, items: [], serviceTitle: 'Legacy' }).title, 'Legacy');
  supabase.rpc = async () => ({ error: { message: 'Listing changed' } });
  await assert.rejects(api.insertRemoteBooking({}, items), /changed/);
});
