create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table services(id text primary key, owner_id uuid, title text, price numeric, category text, subtitle text, provider text, area text, service_areas text[],active boolean default true, work_start int,work_end int,work_start_min int,work_end_min int,work_days int[],flexible boolean default false);
create table bookings(id text primary key, service_id text, service_title text,owner_id uuid,customer_id uuid,customer_name text,customer_phone text,provider_name text,service_area text,scheduled_date date,time_slot text,payment_method text,total numeric,status text,provider_seen boolean,created_at timestamptz default now());
insert into bookings(id,service_title,total,status) values('legacy','Original',99,'completed');
