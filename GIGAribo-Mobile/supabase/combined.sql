-- Apply after address-books.sql and the output of places.cjs. Requires the existing Gibo schema.
begin;
-- Older installations may lack optional working-hours columns.
alter table public.services add column if not exists work_start integer,
 add column if not exists work_end integer, add column if not exists work_start_min integer,
 add column if not exists work_end_min integer, add column if not exists work_days integer[],
 add column if not exists flexible boolean default false;
alter table public.bookings add column if not exists notes text not null default '',
 add column if not exists item_count integer not null default 0;
-- service_id is historical (listings can be deleted). The composite key disallows repeats.
create table if not exists public.booking_items (
 booking_id text not null references public.bookings(id) on delete cascade,
 service_id text not null, title text not null, price numeric not null check(price>=0),
 category text not null, subtitle text not null, position integer not null,
 primary key(booking_id,service_id), unique(booking_id,position)
);
create unique index if not exists gibo_slot on public.bookings(owner_id,scheduled_date,time_slot)
 where status not in ('declined','cancelled');
alter table public.bookings enable row level security;
alter table public.booking_items enable row level security;
revoke all on public.booking_items, public.bookings from public,anon,authenticated;
grant select on public.bookings,public.booking_items to authenticated;
grant update(status,provider_seen) on public.bookings to authenticated;
drop policy if exists gibo_read on public.bookings;
create policy gibo_read on public.bookings for select to authenticated using (auth.uid() in (owner_id,customer_id));
drop policy if exists gibo_only_participants on public.bookings;
create policy gibo_only_participants on public.bookings as restrictive for select to authenticated using(auth.uid() in (owner_id,customer_id));
drop policy if exists gibo_owner on public.bookings;
create policy gibo_owner on public.bookings for update to authenticated using(auth.uid()=owner_id) with check(auth.uid()=owner_id);
drop policy if exists gibo_only_owner on public.bookings;
create policy gibo_only_owner on public.bookings as restrictive for update to authenticated using(auth.uid()=owner_id) with check(auth.uid()=owner_id);
drop policy if exists gibo_read_items on public.booking_items;
create policy gibo_read_items on public.booking_items for select to authenticated using(exists(select from public.bookings b where b.id=booking_id and auth.uid() in (b.owner_id,b.customer_id)));

-- Keep single-service proposal RPCs compatible. A bundle cannot be repriced by an old chat client.
create or replace function public.gibo_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.item_count>1 and (to_jsonb(new)-array['status','provider_seen','updated_at']) is distinct from (to_jsonb(old)-array['status','provider_seen','updated_at']) then raise exception 'Bundle details are fixed'; end if;
 if old.item_count>0 and new.status is null then raise exception 'Missing status'; end if;
 if old.item_count>0 and old.status<>new.status and not (
   (old.status='new' and new.status in ('confirmed','declined','cancelled')) or
   (old.status='confirmed' and new.status in ('completed','cancelled'))
 ) then raise exception 'Status changed; refresh'; end if;
 if old.item_count>0 and new.status='confirmed' and new.time_slot like 'Flexible%' then raise exception 'Confirm the proposal first'; end if;
 return new;
end $$;
drop trigger if exists gibo_guard_update on public.bookings;
create trigger gibo_guard_update before update on public.bookings for each row execute function public.gibo_guard();

create or replace function public.gibo_key(v text) returns text language sql immutable strict set search_path='' as $$
 select regexp_replace(regexp_replace(regexp_replace(
 regexp_replace(trim(regexp_replace(lower(translate(regexp_replace(v,'\s*\([^)]*\)','','g'),'ÑñÉé','NnEe')),'[^a-z0-9]+',' ','g')),
 '^(city of |municipality of |barangay |brgy |province of )| city$','','g'),'^sta ','santa '),'^sto ','santo '),' +',' ','g')
$$;
create index if not exists gibo_city on public.gibo_places(public.gibo_key(city));
create or replace function public.gibo_city_code(v text, context_region text) returns text language sql stable set search_path='' as $$
 with matches as (select code,region from public.gibo_places where public.gibo_key(city)=public.gibo_key(split_part(v,',',1)) and
 (split_part(v,',',2)='' or public.gibo_key(coalesce(nullif(province,''),region))=public.gibo_key(split_part(v,',',2))))
 select case when count(*)=1 then min(code) when count(*) filter(where region=context_region)=1 then min(code) filter(where region=context_region)
 when context_region is null and public.gibo_key(v)='naga' then '0501724' end from matches
$$;
create or replace function public.gibo_covers(base text, areas text[], dest public.gibo_places, brgy text) returns boolean language plpgsql stable set search_path='' as $$
declare home public.gibo_places; raw text; k text; city_code text;
begin
 select * into home from public.gibo_places where code=coalesce(public.gibo_city_code(base,null),public.gibo_city_code(regexp_replace(base,'^[^,]*,',''),null));
 if coalesce(cardinality(areas),0)=0 then areas:=array[base];
 elsif cardinality(areas)=2 and public.gibo_city_code(array_to_string(areas,','),null) is not null then areas:=array[array_to_string(areas,',')]; end if;
 foreach raw in array areas loop
  k:=public.gibo_key(split_part(raw,',',1));
  if coalesce(k,'')='' then continue; end if;
  if strpos(raw,',')>0 then
   if k=public.gibo_key(brgy) and public.gibo_city_code(regexp_replace(raw,'^[^,]*,',''),home.region)=dest.code then return true; end if;
  elsif trim(raw) ~* '^(brgy\.?|barangay) ' or (raw !~* '\mcity\M' and exists(select from unnest(home.barangays) b where public.gibo_key(b)=k)) then
   if home.code=dest.code and k=public.gibo_key(brgy) then return true; end if;
   continue;
  end if;
  city_code:=public.gibo_city_code(raw,home.region);
  if city_code=dest.code then return true; end if;
  if city_code is null and strpos(raw,',')=0 and not exists(select from public.gibo_places where public.gibo_key(city)=k) and
   (k=public.gibo_key(dest.province) or lower(trim(raw))=lower(dest.region) or (k='metro manila' and dest.code like '13%')) then return true; end if;
 end loop;
 return false;
end $$;
revoke execute on function public.gibo_city_code(text,text), public.gibo_covers(text,text[],public.gibo_places,text) from public,anon,authenticated;

create or replace function public.place_gibo_booking(p_id text,p_owner uuid,p_items jsonb,p_address text,p_date date,p_slot text,p_method text,p_name text,p_phone text,p_notes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 customer uuid:=auth.uid(); n int; a jsonb; dest public.gibo_places; addr text; building text;
 s public.services; parent public.bookings; line jsonb; lines jsonb:='[]'; amount numeric:=0; label text; business text;
 start_min int; end_min int; mins int; local_now timestamp:=now() at time zone 'Asia/Manila';
 fixed_count integer:=0; flex boolean; methods jsonb; i int:=0;
begin
 if customer is null or customer=p_owner or p_owner is null then raise exception 'Invalid account'; end if;
 n:=jsonb_array_length(p_items);
 if n is null or n<1 or n>20 or n<>(select count(distinct value->>'id') from jsonb_array_elements(p_items)) or
 coalesce(p_id,'') !~ '^[a-zA-Z0-9_-]{6,100}$' or length(p_notes)>1000 or coalesce(trim(p_name),'')='' or length(p_name)>200 or length(p_phone)>50 then raise exception 'Invalid request'; end if;
 -- Serialize retries. The same ID is a receipt only for the original customer and payload.
 perform pg_advisory_xact_lock(hashtextextended(p_id,0));
 select * into parent from public.bookings where id=p_id;
 if found then
  select jsonb_agg(to_jsonb(t) order by position) into lines from public.booking_items t where booking_id=p_id;
  if parent.customer_id=customer and parent.owner_id=p_owner and parent.service_area=p_address and parent.scheduled_date::date=p_date and parent.time_slot=p_slot and parent.payment_method=p_method and parent.notes=coalesce(p_notes,'') and
    p_items=(select jsonb_agg(jsonb_build_object('id',service_id,'title',title,'price',price) order by position) from public.booking_items where booking_id=p_id) then
    return to_jsonb(parent)||jsonb_build_object('booking_items',lines);
  end if;
  raise exception 'Request already used';
 end if;
 select addresses->0 into a from public.address_books where owner_id=customer for share;
 select * into dest from public.gibo_places where code=a->>'code';
 building:=case when trim(a->>'building')<>'' and trim(a->>'unit')<>'' then 'Unit '||(a->>'unit')||', '||(a->>'building') end;
 addr:=concat_ws(', ',coalesce(nullif(a->>'house',''),building),nullif(a->>'zone',''),a->>'barangay',dest.city,nullif(dest.province,''),dest.region);
 if dest.code is null or not coalesce(a->>'barangay'=any(dest.barangays),false) or coalesce(nullif(trim(a->>'house'),''),building) is null or addr is distinct from p_address then raise exception 'Address changed'; end if;
 if p_slot is null or p_date is null or p_date not between local_now::date and local_now::date+90 then raise exception 'Invalid schedule'; end if;
 flex:=p_slot='Flexible '||p_id;
 if not flex then
  if p_slot !~ '^([1-9]|1[0-2]):[0-5][0-9] (AM|PM)$' then raise exception 'Invalid schedule'; end if;
  mins:=extract(epoch from p_slot::time)/60;
  if p_date+p_slot::time<=local_now+interval '30 minutes' then raise exception 'Invalid schedule'; end if;
 end if;
 if to_regclass('public.provider_payment_methods') is not null then
  execute 'select to_jsonb(methods) from public.provider_payment_methods where owner_id=$1' into methods using p_owner;
 end if;
 if p_method is null or p_method not in ('Cash','GCash','Maya','Card') or not(coalesce(nullif(methods,'[]'),'["Cash"]') ? p_method) then raise exception 'Payment method changed'; end if;
 for line in select value from jsonb_array_elements(p_items) loop
  select * into s from public.services where id=line->>'id' for share;
  if not found or s.owner_id is distinct from p_owner or s.active is not true or s.price is null or s.price<0 or s.price is distinct from (line->>'price')::numeric or s.title is distinct from line->>'title' then raise exception 'Listing changed'; end if;
  if not public.gibo_covers(s.area,s.service_areas,dest,a->>'barangay') then raise exception 'Outside coverage'; end if;
  if n=1 and coalesce(s.flexible,false) and not flex then raise exception 'Listing changed'; end if;
  if flex and (n<>1 or not coalesce(s.flexible,false)) then raise exception 'Invalid schedule'; end if;
  if not coalesce(s.flexible,false) then
   fixed_count:=fixed_count+1;
   start_min:=coalesce(s.work_start_min,s.work_start*60,480); end_min:=coalesce(s.work_end_min,s.work_end*60,1020);
   if mins<start_min or mins+60>end_min or (mins-start_min)%60<>0 or (cardinality(s.work_days)>0 and not (extract(dow from p_date)::int=any(s.work_days))) then raise exception 'Invalid schedule'; end if;
  end if;
  if i=0 then business:=s.provider; label:=s.title; end if;
  i:=i+1; amount:=amount+s.price;
  lines:=lines||jsonb_build_object('service_id',s.id,'title',s.title,'price',s.price,'category',coalesce(s.category,''),'subtitle',coalesce(s.subtitle,''),'position',i);
 end loop;
 if not flex and fixed_count=0 and (mins<480 or mins>960 or mins%60<>0) then raise exception 'Invalid schedule'; end if;
 if flex then
  perform pg_advisory_xact_lock(hashtextextended(customer::text||s.id,1));
  if exists(select from public.bookings where customer_id=customer and service_id=s.id and service_area=addr and status='new' and time_slot like 'Flexible%') then raise exception 'Open chat exists'; end if;
 end if;
 insert into public.bookings(id,customer_id,owner_id,service_id,service_title,provider_name,customer_name,customer_phone,service_area,scheduled_date,time_slot,payment_method,total,status,provider_seen,notes,item_count)
 values(p_id,customer,p_owner,lines->0->>'service_id',label||case when n>1 then ' + '||(n-1)||' more' else '' end,business,p_name,coalesce(p_phone,''),addr,p_date,p_slot,p_method,amount,'new',false,coalesce(p_notes,''),n) returning * into parent;
 insert into public.booking_items(booking_id,service_id,title,price,category,subtitle,position)
 select p_id,t.* from jsonb_to_recordset(lines) as t(service_id text,title text,price numeric,category text,subtitle text,position integer);
 return to_jsonb(parent)||jsonb_build_object('booking_items',lines);
end $$;
revoke all on function public.place_gibo_booking(text,uuid,jsonb,text,date,text,text,text,text,text) from public,anon;
grant execute on function public.place_gibo_booking(text,uuid,jsonb,text,date,text,text,text,text,text) to authenticated;
-- Expose availability without customer details, and authorize cancellations independently
-- of the provider's column-level update permission.
create or replace function public.gibo_slots(p_owner uuid) returns table(scheduled_date date,time_slot text)
language sql stable security definer set search_path='' as $$
 select b.scheduled_date::date,b.time_slot::text from public.bookings b
 where auth.uid() is not null and b.owner_id=p_owner and b.status not in ('declined','cancelled')
 and b.time_slot not like 'Flexible%' and b.scheduled_date::date >= (now() at time zone 'Asia/Manila')::date
$$;
create or replace function public.gibo_cancel(booking_id text) returns void
language plpgsql security definer set search_path='' as $$
begin
 update public.bookings set status='cancelled' where id=booking_id and customer_id=auth.uid() and status in ('new','confirmed');
 if not found then raise exception 'Cannot cancel this booking'; end if;
end $$;
revoke all on function public.gibo_slots(uuid),public.gibo_cancel(text) from public,anon;
grant execute on function public.gibo_slots(uuid),public.gibo_cancel(text) to authenticated;
notify pgrst,'reload schema';
commit;
