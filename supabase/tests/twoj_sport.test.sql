begin;
select plan(5);

-- „Twój sport”: kolumna tracked_sports w profilu, domyślnie pusty obiekt, tylko własny wiersz.
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000000a1', 'a1@test.pl', '{"display_name":"A1"}'),
       ('00000000-0000-0000-0000-0000000000a2', 'a2@test.pl', '{"display_name":"A2"}');

select is(
  (select p.tracked_sports::text from public.profiles as p where p.user_id = '00000000-0000-0000-0000-0000000000a1'),
  '{}',
  'nowy profil: pusty obiekt (domyślnie bieg i siłownia)'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select lives_ok(
  $$update public.profiles set tracked_sports = '{"pole dance":{"on":true,"goal":2}}' where user_id = '00000000-0000-0000-0000-0000000000a1'$$,
  'A1 zapisuje własne sporty'
);
select throws_ok(
  $$update public.profiles set tracked_sports = '[1]' where user_id = '00000000-0000-0000-0000-0000000000a1'$$,
  '23514',
  null,
  'tablica zamiast obiektu jest odrzucana'
);
select throws_ok(
  $$update public.profiles set tracked_sports = null where user_id = '00000000-0000-0000-0000-0000000000a1'$$,
  '23502',
  null,
  'null jest odrzucany'
);

-- A1 próbuje zmienić profil A2: RLS ukrywa wiersz, więc nic się nie zmienia
update public.profiles set tracked_sports = '{"tenis":{"on":true,"goal":null}}' where user_id = '00000000-0000-0000-0000-0000000000a2';
reset role;
select is(
  (select p.tracked_sports::text from public.profiles as p where p.user_id = '00000000-0000-0000-0000-0000000000a2'),
  '{}',
  'cudzy profil nie został zmieniony'
);

select * from finish();
rollback;
