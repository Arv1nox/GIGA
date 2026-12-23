insert into auth.users values ('11111111-1111-1111-1111-111111111111');
insert into address_books values ('11111111-1111-1111-1111-111111111111','[{"code":"0501724","barangay":"Abella","house":"5 Main"}]');
insert into services(id,title,price,area,provider,owner_id) select id,id,price,'Naga City','Test','22222222-2222-2222-2222-222222222222' from (values ('Extensions',500),('Care',200),('Gel',350),('Other',100),('Paused',1),('Far',5),('Flexible',3)) v(id,price);
update services set owner_id='33333333-3333-3333-3333-333333333333' where id='Other';
update services set active=false where id='Paused'; update services set area='Naga City, Cebu' where id='Far';
update services set flexible=true where id='Flexible';
create function submit(id text, slot text, items jsonb) returns jsonb language sql as $$
 select place_gibo_booking(id,'22222222-2222-2222-2222-222222222222',items,'5 Main, Abella, Naga City, Camarines Sur, Region V (Bicol Region)',current_date+2,slot,'Cash','Customer','123','Blue door') $$;
create function reject_booking(items jsonb,reason text,slot text default '2:00 PM',id text default 'reject') returns void language plpgsql as $$
begin
 perform submit(id,slot,items); raise exception 'Unexpected success';
exception when others then if strpos(sqlerrm,reason)=0 then raise; end if;
end $$;
create function force_failure() returns trigger language plpgsql as $$ begin if new.booking_id='broken' and new.position=2 then raise exception 'forced failure'; end if; return new;end $$;
create trigger fail before insert on booking_items for each row execute function force_failure();
set role authenticated; set test.uid='11111111-1111-1111-1111-111111111111';
do $$ declare
 a jsonb:='[{"id":"Extensions","title":"Extensions","price":500}]';
 b jsonb:='[{"id":"Care","title":"Care","price":200}]';
 c jsonb:='[{"id":"Gel","title":"Gel","price":350}]';
 r jsonb;
begin
 r:=submit('single','8:00 AM',a); assert r->>'total'='500';
 r:=submit('triple','9:00 AM',a||b||c); assert r->>'total'='1050' and jsonb_array_length(r->'booking_items')=3 and r->>'status'='new';
 perform submit('triple','9:00 AM',a||b||c); assert (select count(*)=1 from bookings where id='triple');
 r:=submit('remove','10:00 AM',a||c); assert r->>'total'='850' and (select count(*)=2 from booking_items where booking_id='remove');
 perform reject_booking(a||'[{"id":"Other","title":"Other","price":100}]'::jsonb,'Listing changed');
 perform reject_booking('[{"id":"missing"}]','Listing changed');
 perform reject_booking('[{"id":"Extensions","title":"Extensions","price":1}]','Listing changed');
 perform reject_booking('[{"id":"Paused","title":"Paused","price":1}]','Listing changed');
 perform reject_booking('[{"id":"Far","title":"Far","price":5}]','Outside coverage');
 perform reject_booking(a||a,'Invalid request'); perform reject_booking(a,'Invalid schedule','7:00 AM');
 perform reject_booking(a,'duplicate key','9:00 AM'); perform reject_booking(a||b,'forced failure','2:00 PM','broken');
 perform submit('flexible','Flexible flexible','[{"id":"Flexible","title":"Flexible","price":3}]');
 assert (select count(*)=4 from bookings); assert (select count(*)=7 from booking_items);
 update bookings set status='confirmed' where id='triple'; assert not found;
 begin insert into bookings(id) values ('raw'); raise exception 'raw insert'; exception when insufficient_privilege then null; end;
end $$;
reset role; update services set price=999,title='Edited' where id='Extensions';
do $$ begin assert (select total=99 from bookings where id='legacy');end $$;
set role authenticated; set test.uid='33333333-3333-3333-3333-333333333333';
do $$ begin assert not exists(table bookings); assert not exists(table booking_items);end $$;
set test.uid='22222222-2222-2222-2222-222222222222';
do $$ begin
 assert (select count(*)=3 and sum(price)=1050 from booking_items where booking_id='triple');
 assert (select title='Extensions' from booking_items where booking_id='triple' and position=1);
 assert (select notes='Blue door' and customer_phone='123' from bookings where id='triple');
 begin update bookings set total=1; raise exception 'reprice';exception when insufficient_privilege then null;end;
 update bookings set status='confirmed' where id='triple'; assert found;
 update bookings set status='completed' where id='triple'; assert found;
 update bookings set status='declined' where id='remove'; assert found;
end $$;
set test.uid='11111111-1111-1111-1111-111111111111';
do $$ begin assert (select status='completed' and total=1050 from bookings where id='triple'); end $$;
do $$ begin assert (select count(*)=2 from gibo_slots('22222222-2222-2222-2222-222222222222')); perform gibo_cancel('single'); assert (select count(*)=1 from gibo_slots('22222222-2222-2222-2222-222222222222')); end $$;
\echo Booking SQL checks passed
