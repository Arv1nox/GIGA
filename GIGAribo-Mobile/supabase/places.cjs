// Emit the same versioned PSGC directory as the app, without needing a network import.
const rows = require('../data/places.json');
console.log(`begin;
create table if not exists public.gibo_places(code text primary key, region text, province text, city text, barangays text[]);
revoke all on public.gibo_places from public,anon,authenticated;`);
for (const [code, region, province, city, , , names] of rows) {
  const args = [code, region, province, city, names].map((value) => `'${value.replaceAll("'", "''")}'`);
  console.log(
    `insert into public.gibo_places values (${args.slice(0, 4)}, string_to_array(${args[4]},'|')) on conflict(code) do update set region=excluded.region,province=excluded.province,city=excluded.city,barangays=excluded.barangays;`,
  );
}
console.log('commit;');
