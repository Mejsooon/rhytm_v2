begin;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000000b1', 'b1@test.pl', '{"display_name":"B1"}'),
       ('00000000-0000-0000-0000-0000000000b2', 'b2@test.pl', '{"display_name":"B2"}');

select has_column('public', 'sport_sessions', 'skipped_at', 'sesja ma kolumnę skipped_at');
select col_is_null('public', 'sport_sessions', 'skipped_at', 'skipped_at może być pusta');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.sport_views (user_id, name, filter) values ('00000000-0000-0000-0000-0000000000b1', 'Moje biegi', '{"kind":"run"}')$$,
  'B1 zapisuje własny widok'
);
select throws_ok(
  $$insert into public.sport_views (user_id, name) values ('00000000-0000-0000-0000-0000000000b1', '  ')$$,
  '23514', null, 'pusta nazwa jest odrzucana'
);
select throws_ok(
  $$insert into public.sport_views (user_id, name) values ('00000000-0000-0000-0000-0000000000b2', 'Cudzy')$$,
  '42501', null, 'nie można dodać widoku cudzemu użytkownikowi'
);
select throws_ok(
  $$insert into public.sport_views (user_id, name, filter) values ('00000000-0000-0000-0000-0000000000b1', 'Tablica', '[1]')$$,
  '23514', null, 'filtr musi być obiektem'
);

-- 19 kolejnych widoków mieści się w limicie, 21. nie
insert into public.sport_views (user_id, name)
select '00000000-0000-0000-0000-0000000000b1', 'W' || g from generate_series(1, 19) as g;
select throws_ok(
  $$insert into public.sport_views (user_id, name) values ('00000000-0000-0000-0000-0000000000b1', 'Za dużo')$$,
  '23514', null, 'limit 20 widoków'
);

reset role;
select is(
  (select count(*)::int from public.sport_views as v where v.user_id = '00000000-0000-0000-0000-0000000000b2'),
  0,
  'B2 nie ma widoków'
);

select * from finish();
rollback;
