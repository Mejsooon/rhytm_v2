begin;
select plan(6);

-- Opinie: zalogowany dodaje i czyta (do eksportu) tylko swoje, a niczego nie zmienia.
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-00000000000a', 'a@test.pl', '{"display_name":"A"}'),
       ('00000000-0000-0000-0000-00000000000b', 'b@test.pl', '{"display_name":"B"}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.feedback (kind, message, contact) values ('idea', 'Widok tablicy', true)$$,
  'A wysyła opinię (user_id z sesji)'
);
select throws_ok(
  $$insert into public.feedback (user_id, kind, message) values ('00000000-0000-0000-0000-00000000000b', 'bug', 'x')$$,
  '42501', null, 'nie da się podać cudzego user_id'
);
select throws_ok(
  $$insert into public.feedback (kind, message) values ('spam', 'x')$$,
  '23514', null, 'rodzaj spoza listy odrzucony'
);
select throws_ok(
  $$insert into public.feedback (kind, message) values ('other', '   ')$$,
  '23514', null, 'pusta treść odrzucona'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
insert into public.feedback (kind, message) values ('bug', 'Zgłoszenie B');
select results_eq(
  $$select f.message from public.feedback as f$$,
  $$values ('Zgłoszenie B'::text)$$, 'zalogowany czyta tylko swoje zgłoszenia'
);
select throws_ok(
  $$update public.feedback set message = 'x'$$,
  '42501', null, 'zalogowany nie zmienia zgłoszeń'
);

reset role;
select * from finish();
rollback;
