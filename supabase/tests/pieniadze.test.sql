begin;
select plan(81);

-- Pieniądze: konta, kategorie, limity, transakcje, salda i czyszczenie Kosza.
-- Cały test to jedna transakcja, więc now() stoi w miejscu: „po start_set_at” to created_at w przyszłości.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.pl'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.pl');
-- Test nie dotyczy limitów planu Free
update public.profiles set plan = 'pro';

-- Strony z tabelą subskrypcji: A ma wiersz a004, B wiersz b004
insert into public.pages (id, user_id, title, icon, template_key, position) values
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000000a', 'Subskrypcje', '', 'subscriptions', 0),
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000000b', 'Subskrypcje', '', 'subscriptions', 0);
insert into public.page_blocks (id, user_id, page_id, type, position, content) values
  ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a001', 'table', 0, '{}'),
  ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b001', 'table', 0, '{}');
insert into public.page_rows (id, user_id, block_id, values, position) values
  ('00000000-0000-0000-0000-00000000a004', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a003', '{"f1":"Netflix"}', 0),
  ('00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b003', '{"f1":"Spotify"}', 0);

-- Uprawnienia
select is(
  (select count(*) from unnest(array['money_accounts', 'money_categories', 'money_limits', 'money_transactions', 'money_settings', 'money_subscriptions']) as n(tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u(prawo)
   where has_table_privilege('anon', 'public.' || n.tabela, u.prawo)),
  0::bigint, 'anon nie czyta ani nie zapisuje tabel money_*'
);
select is(
  (select count(*) from unnest(array['money_accounts', 'money_categories', 'money_limits', 'money_transactions', 'money_settings', 'money_subscriptions']) as n(tabela)
   cross join unnest(array['select', 'insert', 'update', 'delete']) as u(prawo)
   where has_table_privilege('authenticated', 'public.' || n.tabela, u.prawo)
     and has_table_privilege('service_role', 'public.' || n.tabela, u.prawo)),
  24::bigint, 'authenticated i service_role zarządzają tabelami money_*'
);
select results_eq(
  $$select count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')),
           count(*) filter (where has_function_privilege('anon', p.oid, 'execute'))
    from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'ensure_money', 'money_balances', 'money_months', 'money_account_use', 'save_money_subscription', 'undo_money_subscription',
      'save_money_account', 'remove_money_account', 'undo_money_account', 'save_money_category',
      'undo_money_category', 'delete_money_category', 'restore_money_category')$$,
  $$values (13::bigint, 0::bigint)$$,
  '13 funkcji wykonuje authenticated, a anon żadnej'
);
select is(
  (select p.today_show_renewals from public.profiles as p where p.user_id = '00000000-0000-0000-0000-00000000000a'),
  true, 'odnowienia na Dziś są domyślnie włączone'
);

-- Start. Od teraz jako A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select lives_ok($$select public.ensure_money('2026-12-01')$$, 'pierwsze wejście');
select lives_ok($$select public.ensure_money('2027-01-01')$$, 'drugie wejście');
select results_eq(
  $$select a.name, a.kind, a.start_amount from public.money_accounts as a order by a.position$$,
  $$values ('Konto osobiste'::text, 'own'::text, null::numeric), ('Karta', 'card', null), ('Oszczędności', 'savings', null)$$,
  'po dwóch wejściach są 3 konta bez salda'
);
select results_eq(
  $$select c.name, c.color, c.system_key from public.money_categories as c order by c.position$$,
  $$values ('Jedzenie i zakupy'::text, '#3f7350'::text, null::text),
           ('Stałe płatności', '#a16207', 'fixed'),
           ('Transport', '#2643a8', null),
           ('Rozrywka', '#b45309', null),
           ('Sport i zdrowie', '#c2410c', null),
           ('Studia', '#6366f1', null),
           ('Podróże', '#0e7490', 'trip'),
           ('Inne', '#71717a', 'other')$$,
  'i 8 kategorii: 7 z makiety i Podróże'
);
select results_eq(
  $$select a.name, s.renewals_from from public.money_settings as s join public.money_accounts as a on a.id = s.default_account_id$$,
  $$values ('Karta'::text, '2026-12-01'::date)$$,
  'domyślna jest Karta, a odnowienia od miesiąca pierwszego wejścia'
);
select is_empty($$select 1 from public.money_limits$$, 'limity na start puste');

select set_config('test.osobiste', (select a.id::text from public.money_accounts as a where a.name = 'Konto osobiste'), true);
select set_config('test.karta', (select a.id::text from public.money_accounts as a where a.name = 'Karta'), true);
select set_config('test.jedzenie', (select c.id::text from public.money_categories as c where c.name = 'Jedzenie i zakupy'), true);
select set_config('test.transport', (select c.id::text from public.money_categories as c where c.name = 'Transport'), true);
select set_config('test.stale', (select c.id::text from public.money_categories as c where c.system_key = 'fixed'), true);

-- Odnowienia: para subskrypcja i data jest niepowtarzalna
select lives_ok(
  $$insert into public.money_transactions (kind, date, description, amount, category_id, account_id, subscription_row_id, renewal_date)
    values ('expense', '2026-12-01', 'Netflix', 43, current_setting('test.stale')::uuid, current_setting('test.karta')::uuid,
      '00000000-0000-0000-0000-00000000a004', '2026-12-01')$$,
  'odnowienie zapisane'
);
select throws_ok(
  $$insert into public.money_transactions (kind, date, description, amount, category_id, account_id, subscription_row_id, renewal_date)
    values ('expense', '2026-12-01', 'Netflix', 49, current_setting('test.stale')::uuid, current_setting('test.karta')::uuid,
      '00000000-0000-0000-0000-00000000a004', '2026-12-01')$$,
  '23505', null, 'to samo odnowienie drugi raz odrzucone'
);
select results_eq(
  $$with i as (
      insert into public.money_transactions (kind, date, description, amount, category_id, account_id, subscription_row_id, renewal_date)
      values ('expense', '2026-12-01', 'Netflix', 49, current_setting('test.stale')::uuid, current_setting('test.karta')::uuid,
        '00000000-0000-0000-0000-00000000a004', '2026-12-01')
      on conflict (subscription_row_id, renewal_date) do nothing
      returning 1)
    select count(*) from i$$,
  $$values (0::bigint)$$,
  'z on conflict do nothing nic się nie dopisuje'
);

-- Subskrypcja razem z kontem
select set_config('test.sub', public.save_money_subscription(null, '00000000-0000-0000-0000-00000000a003',
  '{"f1":"Dysk","f2":1}', true, current_setting('test.karta')::uuid)::text, true);
select results_eq(
  $$select r.values, r.remind, r.position, m.account_id = current_setting('test.karta')::uuid
    from public.page_rows as r join public.money_subscriptions as m on m.row_id = r.id
    where r.id = current_setting('test.sub')::uuid$$,
  $$values ('{"f1":"Dysk","f2":1}'::jsonb, true, 1, true)$$,
  'nowa subskrypcja staje na końcu bloku i ma konto'
);
select is(
  public.save_money_subscription(current_setting('test.sub')::uuid, null, '{"f2":2}', false, current_setting('test.osobiste')::uuid),
  current_setting('test.sub')::uuid, 'edycja zwraca ten sam wiersz'
);
select results_eq(
  $$select r.values, r.remind, m.account_id = current_setting('test.osobiste')::uuid
    from public.page_rows as r join public.money_subscriptions as m on m.row_id = r.id
    where r.id = current_setting('test.sub')::uuid$$,
  $$values ('{"f1":"Dysk","f2":2}'::jsonb, false, true)$$,
  'edycja zmienia tylko podane pola, przypomnienie i konto'
);

update public.page_rows set deleted_at = now() where id = current_setting('test.sub')::uuid;
select throws_ok(
  $$select public.save_money_subscription(current_setting('test.sub')::uuid, null, '{"f2":3}', true, null)$$,
  'P0002', 'row_not_found', 'subskrypcji z Kosza nie da się zmienić'
);
select throws_ok(
  $$select public.undo_money_subscription(current_setting('test.sub')::uuid, '{"f2":3}', true, null, now())$$,
  'P0002', 'row_not_found', 'ani cofnąć jej zmiany'
);
update public.page_rows set deleted_at = null where id = current_setting('test.sub')::uuid;

-- Cofnięcie zmiany subskrypcji: odnowienie sprzed zmiany zostaje, późniejsze znika, innej subskrypcji nie rusza
insert into public.money_transactions (kind, date, amount, category_id, account_id, subscription_row_id, renewal_date, created_at) values
  ('expense', '2027-01-01', 1, current_setting('test.stale')::uuid, current_setting('test.karta')::uuid, current_setting('test.sub')::uuid, '2027-01-01', now()),
  ('expense', '2027-02-01', 1, current_setting('test.stale')::uuid, current_setting('test.karta')::uuid, current_setting('test.sub')::uuid, '2027-02-01', now() + interval '1 hour'),
  ('expense', '2027-02-01', 1, current_setting('test.stale')::uuid, current_setting('test.karta')::uuid, '00000000-0000-0000-0000-00000000a004', '2027-02-01', now() + interval '1 hour');
select public.undo_money_subscription(current_setting('test.sub')::uuid, '{"f2":1}', true, current_setting('test.karta')::uuid, now());
select results_eq(
  $$select r.values, r.remind, m.account_id = current_setting('test.karta')::uuid
    from public.page_rows as r join public.money_subscriptions as m on m.row_id = r.id
    where r.id = current_setting('test.sub')::uuid$$,
  $$values ('{"f1":"Dysk","f2":1}'::jsonb, true, true)$$,
  'cofnięcie przywraca pola, przypomnienie i konto'
);
select results_eq(
  $$select t.renewal_date, t.subscription_row_id = current_setting('test.sub')::uuid
    from public.money_transactions as t where t.renewal_date >= '2027-01-01' order by t.renewal_date$$,
  $$values ('2027-01-01'::date, true), ('2027-02-01', false)$$,
  'i kasuje tylko jej odnowienia zapisane po zmianie'
);
delete from public.money_transactions where renewal_date >= '2027-01-01';

-- Saldo: konto Saldo startuje 5.12 z 1000 zł, Cel 1.12 z 0 zł
select set_config('test.saldo', public.save_money_account(null, 'Saldo', 'own', '', false, 1000, '2026-12-05', '2026-12-10') ->> 'id', true);
select set_config('test.cel', public.save_money_account(null, 'Cel', 'savings', '', false, 0, '2026-12-01', '2026-12-10') ->> 'id', true);
insert into public.money_transactions (kind, date, amount, category_id, account_id, to_account_id, import_id, created_at, deleted_at) values
  -- sprzed startu: nie liczy się
  ('expense', '2026-12-04', 100, current_setting('test.jedzenie')::uuid, current_setting('test.saldo')::uuid, null, null, now() + interval '1 hour', null),
  -- z dnia startu, przed i po ustawieniu salda
  ('expense', '2026-12-05', 200, current_setting('test.jedzenie')::uuid, current_setting('test.saldo')::uuid, null, null, now() - interval '1 hour', null),
  ('expense', '2026-12-05', 30, current_setting('test.jedzenie')::uuid, current_setting('test.saldo')::uuid, null, null, now() + interval '1 hour', null),
  -- z importu: w dniu startu nie liczy się, później tak
  ('expense', '2026-12-05', 400, current_setting('test.jedzenie')::uuid, current_setting('test.saldo')::uuid, null, gen_random_uuid(), now() + interval '1 hour', null),
  ('expense', '2026-12-12', 5, current_setting('test.jedzenie')::uuid, current_setting('test.saldo')::uuid, null, gen_random_uuid(), now(), null),
  -- przelewy w obie strony, przychód i wpis usunięty
  ('transfer', '2026-12-06', 50, null, current_setting('test.saldo')::uuid, current_setting('test.cel')::uuid, null, now(), null),
  ('transfer', '2026-12-07', 20, null, current_setting('test.cel')::uuid, current_setting('test.saldo')::uuid, null, now(), null),
  ('income', '2026-12-08', 10, null, current_setting('test.saldo')::uuid, null, null, now(), null),
  ('expense', '2026-12-08', 500, current_setting('test.jedzenie')::uuid, current_setting('test.saldo')::uuid, null, null, now(), now());

select results_eq(
  $$select a.name, b.balance from public.money_balances('2026-12-31') as b join public.money_accounts as a on a.id = b.account_id order by a.name$$,
  $$values ('Cel'::text, 30::numeric), ('Saldo', 945)$$,
  'saldo na koniec miesiąca; konta bez salda nie mają wiersza'
);
select results_eq(
  $$select a.name, b.balance from public.money_balances('2026-12-05') as b join public.money_accounts as a on a.id = b.account_id order by a.name$$,
  $$values ('Cel'::text, 0::numeric), ('Saldo', 970)$$,
  'w dniu startu liczy się tylko wpis ręczny dopisany po ustawieniu salda'
);
select results_eq(
  $$select a.name, b.balance from public.money_balances('2026-12-04') as b join public.money_accounts as a on a.id = b.account_id$$,
  $$values ('Cel'::text, 0::numeric)$$,
  'przed dniem startu konta nie ma'
);
select results_eq(
  $$select m.month, m.kind, m.category_id = current_setting('test.stale')::uuid, m.total, m.n
    from public.money_months() as m order by m.kind, m.total$$,
  $$values ('2026-12-01'::date, 'expense'::text, true, 43::numeric, 1),
           ('2026-12-01', 'expense', false, 735, 5),
           ('2026-12-01', 'income', null, 10, 1),
           ('2026-12-01', 'transfer', null, 70, 2)$$,
  'sumy miesiąca bez usuniętych'
);
select results_eq(
  $$select a.name, u.n from public.money_account_use() as u join public.money_accounts as a on a.id = u.account_id order by a.name$$,
  $$values ('Cel'::text, 2), ('Karta', 1), ('Saldo', 9)$$,
  'użycie konta liczy obie strony przelewu i wpisy usunięte'
);

-- Korekta salda i jej cofnięcie
select set_config('test.undo', public.save_money_account(current_setting('test.saldo')::uuid, 'Saldo 2', 'card', 'mBank', true, 900, null, '2026-12-10')::text, true);
select results_eq(
  $$select t.date, t.description, t.amount, t.id = (current_setting('test.undo')::jsonb ->> 'correction_id')::uuid
    from public.money_transactions as t where t.kind = 'correction'$$,
  $$values ('2026-12-10'::date, 'Korekta salda'::text, -50::numeric, true)$$,
  'nowe saldo zapisuje różnicę jako korektę'
);
select results_eq(
  $$select a.name, a.kind, a.bank, b.balance, s.default_account_id = a.id
    from public.money_accounts as a
    join public.money_balances('2026-12-10') as b on b.account_id = a.id
    join public.money_settings as s on s.user_id = a.user_id
    where a.id = current_setting('test.saldo')::uuid$$,
  $$values ('Saldo 2'::text, 'card'::text, 'mBank'::text, 900::numeric, true)$$,
  'konto po zmianie: pola, saldo i konto domyślne'
);
select is(
  public.save_money_account(current_setting('test.saldo')::uuid, 'Saldo 2', 'card', 'mBank', false, 900, null, '2026-12-10') -> 'correction_id',
  'null'::jsonb, 'to samo saldo nie tworzy korekty'
);
select is(
  (select s.default_account_id from public.money_settings as s),
  current_setting('test.saldo')::uuid, 'wyłączenie na domyślnym nic nie robi'
);
select lives_ok($$select public.undo_money_account(current_setting('test.undo')::jsonb)$$, 'cofnięcie zmiany konta');
select results_eq(
  $$select a.name, a.kind, a.bank, b.balance, s.default_account_id = current_setting('test.karta')::uuid,
           (select count(*) from public.money_transactions as t where t.kind = 'correction')
    from public.money_accounts as a
    join public.money_balances('2026-12-10') as b on b.account_id = a.id
    join public.money_settings as s on s.user_id = a.user_id
    where a.id = current_setting('test.saldo')::uuid$$,
  $$values ('Saldo'::text, 'own'::text, ''::text, 950::numeric, true, 0::bigint)$$,
  'wracają pola, saldo i konto domyślne, a korekta znika'
);

-- Korekta w dniu startu też działa
select set_config('test.undo', public.save_money_account(current_setting('test.saldo')::uuid, 'Saldo', 'own', '', false, 1, null, '2026-12-05')::text, true);
select is(
  (select b.balance from public.money_balances('2026-12-05') as b where b.account_id = current_setting('test.saldo')::uuid),
  1::numeric, 'korekta z dnia startu wchodzi do salda'
);
select public.undo_money_account(current_setting('test.undo')::jsonb);

-- Pierwsze saldo konta, które go nie miało
select set_config('test.undo', public.save_money_account(current_setting('test.osobiste')::uuid, 'Konto osobiste', 'own', '', false, 100, '2026-12-09', '2026-12-10')::text, true);
select results_eq(
  $$select a.start_amount, a.start_date, a.start_set_at = now(), current_setting('test.undo')::jsonb ->> 'correction_id'
    from public.money_accounts as a where a.id = current_setting('test.osobiste')::uuid$$,
  $$values (100::numeric, '2026-12-09'::date, true, null::text)$$,
  'pierwsze saldo to kwota startowa, bez korekty'
);
select public.undo_money_account(current_setting('test.undo')::jsonb);
select results_eq(
  $$select a.start_amount, a.start_date, a.start_set_at from public.money_accounts as a where a.id = current_setting('test.osobiste')::uuid$$,
  $$values (null::numeric, null::date, null::timestamptz)$$,
  'cofnięcie zostawia konto bez salda'
);

-- Nowe konto domyślne i jego cofnięcie
select set_config('test.undo', public.save_money_account(null, 'Tymczasowe', 'cash', '', true, null, null, '2026-12-10')::text, true);
select is(
  (select a.name from public.money_settings as s join public.money_accounts as a on a.id = s.default_account_id),
  'Tymczasowe', 'nowe konto zostaje domyślnym'
);
select public.undo_money_account(current_setting('test.undo')::jsonb);
select results_eq(
  $$select s.default_account_id = current_setting('test.karta')::uuid,
           exists (select 1 from public.money_accounts as a where a.name = 'Tymczasowe')
    from public.money_settings as s$$,
  $$values (true, false)$$,
  'cofnięcie kasuje nowe konto i oddaje domyślne'
);

-- Archiwum konta domyślnego (Karta ma odnowienie) i cofnięcie
select set_config('test.undo', public.remove_money_account(current_setting('test.karta')::uuid)::text, true);
select results_eq(
  $$select a.archived_at is not null, a.deleted_at is null, s.default_account_id = current_setting('test.osobiste')::uuid
    from public.money_accounts as a join public.money_settings as s on s.user_id = a.user_id
    where a.id = current_setting('test.karta')::uuid$$,
  $$values (true, true, true)$$,
  'konto z transakcją idzie do archiwum, domyślnym zostaje pierwsze aktywne'
);
select public.save_money_account(current_setting('test.karta')::uuid, 'Karta', 'card', '', true, null, null, '2026-12-10');
select is(
  (select s.default_account_id from public.money_settings as s),
  current_setting('test.osobiste')::uuid, 'konto z archiwum nie zostaje domyślnym'
);
select public.undo_money_account(current_setting('test.undo')::jsonb);
select results_eq(
  $$select a.archived_at is null, s.default_account_id = a.id
    from public.money_accounts as a join public.money_settings as s on s.user_id = a.user_id
    where a.id = current_setting('test.karta')::uuid$$,
  $$values (true, true)$$,
  'cofnięcie archiwum przywraca konto jako domyślne'
);

-- Konto, którego jedyna transakcja jest usunięta, też idzie do archiwum, więc „Cofnij” transakcji ma dokąd wrócić
select set_config('test.puste', public.save_money_account(null, 'Puste', 'cash', '', false, null, null, '2026-12-10') ->> 'id', true);
insert into public.money_transactions (kind, date, amount, account_id, deleted_at)
values ('income', '2026-12-09', 1, current_setting('test.puste')::uuid, now());
select public.remove_money_account(current_setting('test.puste')::uuid);
select results_eq(
  $$select a.archived_at is not null, a.deleted_at is null from public.money_accounts as a where a.id = current_setting('test.puste')::uuid$$,
  $$values (true, true)$$,
  'konto z samą usuniętą transakcją idzie do archiwum'
);
delete from public.money_transactions where account_id = current_setting('test.puste')::uuid;
delete from public.money_accounts where id = current_setting('test.puste')::uuid;

-- Cofnięcie, gdy poprzednie domyślne (Karta) jest już w archiwum
select set_config('test.undo', public.save_money_account(current_setting('test.osobiste')::uuid, 'Osobiste', 'own', '', true, null, null, '2026-12-10')::text, true);
select set_config('test.undo_karty', public.remove_money_account(current_setting('test.karta')::uuid)::text, true);
select public.undo_money_account(current_setting('test.undo')::jsonb);
select results_eq(
  $$select a.name, s.default_account_id = a.id
    from public.money_accounts as a join public.money_settings as s on s.user_id = a.user_id
    where a.id = current_setting('test.osobiste')::uuid$$,
  $$values ('Konto osobiste'::text, true)$$,
  'konto z archiwum nie wraca jako domyślne, zostaje obecne'
);
select set_config('test.undo', public.save_money_account(null, 'Tymczasowe', 'cash', '', true, null, null, '2026-12-10')::text, true);
select public.undo_money_account(jsonb_set(current_setting('test.undo')::jsonb, '{default_before}', to_jsonb(current_setting('test.karta'))));
select is(
  (select s.default_account_id from public.money_settings as s),
  current_setting('test.osobiste')::uuid, 'gdy obecne domyślne znika z cofniętym kontem, domyślne jest pierwsze aktywne'
);
select public.undo_money_account(jsonb_set(current_setting('test.undo_karty')::jsonb, '{default_before}', to_jsonb(current_setting('test.karta'))));
select is(
  (select s.default_account_id from public.money_settings as s),
  current_setting('test.karta')::uuid, 'przywrócone konto wraca jako domyślne'
);

-- Cofnięcie archiwizacji konta, które nie było domyślne, nie rusza domyślnego zmienionego po niej
select set_config('test.undo', public.remove_money_account(current_setting('test.osobiste')::uuid)::text, true);
select set_config('test.undo_nowego', public.save_money_account(null, 'Tymczasowe', 'cash', '', true, null, null, '2026-12-10')::text, true);
select public.undo_money_account(current_setting('test.undo')::jsonb);
select results_eq(
  $$select d.name, o.archived_at is null and o.deleted_at is null
    from public.money_settings as s
    join public.money_accounts as d on d.id = s.default_account_id
    join public.money_accounts as o on o.id = current_setting('test.osobiste')::uuid$$,
  $$values ('Tymczasowe'::text, true)$$,
  'cofnięcie archiwizacji przywraca konto, a domyślne zostaje'
);
select public.undo_money_account(current_setting('test.undo_nowego')::jsonb);
select is(
  (select s.default_account_id from public.money_settings as s),
  current_setting('test.karta')::uuid, 'cofnięcie zapisu, który zmienił domyślne, oddaje poprzednie'
);
select is(
  public.save_money_account(current_setting('test.karta')::uuid, 'Karta', 'card', '', true, null, null, '2026-12-10') -> 'default_before',
  'null'::jsonb, 'zapis konta, które już jest domyślne, nie zmienia domyślnego'
);

-- Kategorie: kolejność, stałe nazwy, limity z historią
select set_config('test.undo', public.save_money_category(null, 'Kot', '#0e7490', 100, '2026-12-01')::text, true);
select results_eq(
  $$select c.name, l.amount from public.money_categories as c left join public.money_limits as l on l.category_id = c.id
    where c.position >= 7 order by c.position$$,
  $$values ('Kot'::text, 100::numeric), ('Inne', null)$$,
  'nowa kategoria z limitem staje przed Inne'
);
select public.undo_money_category(current_setting('test.undo')::jsonb);
select results_eq(
  $$select (select count(*) from public.money_categories), (select count(*) from public.money_limits)$$,
  $$values (8::bigint, 0::bigint)$$,
  'cofnięcie kasuje nową kategorię razem z limitem'
);
select public.save_money_category(current_setting('test.stale')::uuid, 'Inna nazwa', '#4d7c0f', null, '2026-12-01');
select results_eq(
  $$select c.name, c.color from public.money_categories as c where c.id = current_setting('test.stale')::uuid$$,
  $$values ('Stałe płatności'::text, '#4d7c0f'::text)$$,
  'stała kategoria zmienia kolor, ale nie nazwę'
);
select public.save_money_category(current_setting('test.jedzenie')::uuid, 'Jedzenie', '#3f7350', 1000, '2026-12-01');
select public.save_money_category(current_setting('test.jedzenie')::uuid, 'Jedzenie', '#3f7350', 1000, '2027-01-01');
select results_eq(
  $$select l.month, l.amount from public.money_limits as l order by l.month$$,
  $$values ('2026-12-01'::date, 1000::numeric)$$,
  'limit równy obowiązującemu nie tworzy nowego wpisu'
);
select set_config('test.undo', public.save_money_category(current_setting('test.jedzenie')::uuid, 'Zakupy', '#475569', null, '2027-01-01')::text, true);
select results_eq(
  $$select l.month, l.amount from public.money_limits as l order by l.month$$,
  $$values ('2026-12-01'::date, 1000::numeric), ('2027-01-01', null)$$,
  'zdjęcie limitu działa od swojego miesiąca'
);
select public.undo_money_category(current_setting('test.undo')::jsonb);
select results_eq(
  $$select c.name, c.color, l.month, l.amount
    from public.money_categories as c join public.money_limits as l on l.category_id = c.id$$,
  $$values ('Jedzenie'::text, '#3f7350'::text, '2026-12-01'::date, 1000::numeric)$$,
  'cofnięcie przywraca nazwę, kolor i brak wpisu limitu'
);
select set_config('test.undo', public.save_money_category(current_setting('test.jedzenie')::uuid, 'Jedzenie', '#3f7350', 500, '2026-12-01')::text, true);
select public.undo_money_category(current_setting('test.undo')::jsonb);
select is((select l.amount from public.money_limits as l), 1000::numeric, 'cofnięcie przywraca poprzednią kwotę wpisu');

-- Usunięcie kategorii z przeniesieniem i cofnięcie
select set_config('test.kot', public.save_money_category(null, 'Kot', '#0e7490', null, '2026-12-01') ->> 'id', true);
insert into public.money_transactions (id, kind, date, amount, category_id, account_id, deleted_at) values
  ('e1000000-0000-0000-0000-00000000000a', 'expense', '2026-12-09', 11, current_setting('test.kot')::uuid, current_setting('test.karta')::uuid, null),
  ('e2000000-0000-0000-0000-00000000000a', 'expense', '2026-12-09', 12, current_setting('test.kot')::uuid, current_setting('test.karta')::uuid, now()),
  ('e3000000-0000-0000-0000-00000000000a', 'expense', '2026-12-09', 13, current_setting('test.kot')::uuid, current_setting('test.karta')::uuid, null);
select throws_ok(
  $$select public.delete_money_category(current_setting('test.stale')::uuid, current_setting('test.jedzenie')::uuid)$$,
  '22023', 'category_not_deletable', 'stałej kategorii nie da się usunąć'
);
select throws_ok(
  $$select public.delete_money_category(current_setting('test.kot')::uuid, current_setting('test.stale')::uuid)$$,
  '22023', 'category_target', 'do Stałych płatności nie da się przenieść'
);
select throws_ok(
  $$select public.delete_money_category(current_setting('test.kot')::uuid, current_setting('test.kot')::uuid)$$,
  '22023', 'category_target', 'kategoria nie może być własnym celem'
);
select set_config('test.moved', public.delete_money_category(current_setting('test.kot')::uuid, current_setting('test.jedzenie')::uuid)::text, true);
select results_eq(
  $$select cardinality(current_setting('test.moved')::uuid[]),
           (select count(*) from public.money_transactions as t
            where t.id = any (current_setting('test.moved')::uuid[]) and t.category_id = current_setting('test.jedzenie')::uuid),
           (select c.deleted_at is not null from public.money_categories as c where c.id = current_setting('test.kot')::uuid)$$,
  $$values (3, 3::bigint, true)$$,
  'usunięcie przenosi wszystkie transakcje, także usunięte'
);
update public.money_transactions set category_id = current_setting('test.transport')::uuid where id = 'e3000000-0000-0000-0000-00000000000a';
select lives_ok(
  $$select public.restore_money_category(current_setting('test.kot')::uuid, current_setting('test.moved')::uuid[], current_setting('test.jedzenie')::uuid)$$,
  'cofnięcie usunięcia kategorii'
);
select results_eq(
  $$select t.id, t.deleted_at is null from public.money_transactions as t join public.money_categories as c on c.id = t.category_id
    where c.id = current_setting('test.kot')::uuid and c.deleted_at is null order by t.id$$,
  $$values ('e1000000-0000-0000-0000-00000000000a'::uuid, true), ('e2000000-0000-0000-0000-00000000000a'::uuid, false)$$,
  'wracają tylko transakcje, które nadal są w kategorii docelowej'
);

-- B: nie widzi danych A i nie podepnie jego konta, kategorii ani subskrypcji
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select public.ensure_money('2026-12-01');
select results_eq(
  $$select (select count(*) from public.money_accounts), (select count(*) from public.money_categories),
           (select count(*) from public.money_limits), (select count(*) from public.money_transactions),
           (select count(*) from public.money_settings), (select count(*) from public.money_subscriptions),
           (select count(*) from public.money_balances('2026-12-31')), (select count(*) from public.money_months())$$,
  $$values (3::bigint, 8::bigint, 0::bigint, 0::bigint, 1::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'B widzi tylko swój zestaw startowy'
);
select set_config('test.b_konto', (select a.id::text from public.money_accounts as a where a.name = 'Konto osobiste'), true);
select set_config('test.b_karta', (select a.id::text from public.money_accounts as a where a.name = 'Karta'), true);
select set_config('test.b_oszczednosci', (select a.id::text from public.money_accounts as a where a.name = 'Oszczędności'), true);
select set_config('test.b_inne', (select c.id::text from public.money_categories as c where c.system_key = 'other'), true);
select throws_ok(
  $$insert into public.money_transactions (kind, date, amount, category_id, account_id)
    values ('expense', '2026-12-10', 1, current_setting('test.b_inne')::uuid, current_setting('test.karta')::uuid)$$,
  '23503', null, 'cudze konto w transakcji odrzucone'
);
select throws_ok(
  $$insert into public.money_transactions (kind, date, amount, account_id, to_account_id)
    values ('transfer', '2026-12-10', 1, current_setting('test.b_konto')::uuid, current_setting('test.karta')::uuid)$$,
  '23503', null, 'przelew na cudze konto odrzucony'
);
select throws_ok(
  $$insert into public.money_transactions (kind, date, amount, category_id, account_id)
    values ('expense', '2026-12-10', 1, current_setting('test.jedzenie')::uuid, current_setting('test.b_konto')::uuid)$$,
  '23503', null, 'cudza kategoria w transakcji odrzucona'
);
select throws_ok(
  $$insert into public.money_transactions (kind, date, amount, category_id, account_id, subscription_row_id, renewal_date)
    values ('expense', '2026-12-10', 1, current_setting('test.b_inne')::uuid, current_setting('test.b_konto')::uuid,
      '00000000-0000-0000-0000-00000000a004', '2026-12-10')$$,
  '42501', null, 'cudza subskrypcja w transakcji odrzucona'
);
select throws_ok(
  $$insert into public.money_subscriptions (row_id, account_id)
    values ('00000000-0000-0000-0000-00000000a004', current_setting('test.b_konto')::uuid)$$,
  '42501', null, 'konto dla cudzej subskrypcji odrzucone'
);
select throws_ok(
  $$select public.save_money_subscription('00000000-0000-0000-0000-00000000b004', null, '{}', true, current_setting('test.karta')::uuid)$$,
  '23503', null, 'cudze konto przy własnej subskrypcji odrzucone'
);
select throws_ok(
  $$select public.save_money_subscription('00000000-0000-0000-0000-00000000a004', null, '{}', true, null)$$,
  'P0002', 'row_not_found', 'cudzej subskrypcji nie da się zmienić'
);
select throws_ok(
  $$insert into public.money_limits (category_id, month, amount) values (current_setting('test.jedzenie')::uuid, '2026-11-01', 50)$$,
  '23503', null, 'limit dla cudzej kategorii odrzucony'
);
select throws_ok(
  $$update public.money_settings set default_account_id = current_setting('test.karta')::uuid$$,
  '23503', null, 'cudze konto nie zostanie domyślnym'
);
select throws_ok(
  $$select public.save_money_account(current_setting('test.karta')::uuid, 'X', 'own', '', false, null, null, '2026-12-10')$$,
  'P0002', 'account_not_found', 'cudzego konta nie da się zmienić'
);
select results_eq(
  $$with d as (delete from public.money_transactions returning 1) select count(*) from d$$,
  $$values (0::bigint)$$,
  'delete B nie rusza cudzych transakcji'
);

-- Puste konta B znikają, ostatnie aktywne zostaje
select public.remove_money_account(current_setting('test.b_konto')::uuid);
select public.remove_money_account(current_setting('test.b_karta')::uuid);
select results_eq(
  $$select a.id = s.default_account_id, a.deleted_at is null, a.archived_at is null
    from public.money_accounts as a join public.money_settings as s on s.user_id = a.user_id order by a.position$$,
  $$values (false, false, true), (false, false, true), (true, true, true)$$,
  'puste konta usunięte miękko, domyślne przeszło na ostatnie'
);
select throws_ok(
  $$select public.remove_money_account(current_setting('test.b_oszczednosci')::uuid)$$,
  'P0001', 'last_account', 'ostatniego aktywnego konta nie da się usunąć'
);

-- Czyszczenie po 30 dniach (jako właściciel, jak pg_cron). Konta usunięte z transakcjami i usunięte konto domyślne
-- wstawiamy wprost: remove_money_account już ich nie tworzy, ale nie mogą zatrzymać czyszczenia.
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.money_accounts (id, user_id, name, kind, deleted_at) values
  ('f1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Stare', 'own', now() - interval '31 days'),
  ('f2000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Z historią', 'own', now() - interval '31 days'),
  ('f3000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Świeże', 'own', now() - interval '29 days');
insert into public.money_categories (id, user_id, name, color, deleted_at) values
  ('f1000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'Stara', '#7c3aed', now() - interval '31 days'),
  ('f2000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'Z historią', '#7c3aed', now() - interval '31 days');
update public.money_settings set default_account_id = 'f1000000-0000-0000-0000-00000000000a' where user_id = '00000000-0000-0000-0000-00000000000a';
update public.money_subscriptions set account_id = 'f1000000-0000-0000-0000-00000000000a' where row_id = current_setting('test.sub')::uuid;
update public.page_rows set deleted_at = now() - interval '31 days' where id = '00000000-0000-0000-0000-00000000a004';
insert into public.money_transactions (id, user_id, kind, date, amount, category_id, account_id, subscription_row_id, renewal_date, deleted_at) values
  -- odnowienie z dnia renewals_from: zostaje i trzyma swoje konto i kategorię
  ('f1000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'expense', '2026-12-01', 1, 'f2000000-0000-0000-0000-00000000000b',
    'f2000000-0000-0000-0000-00000000000a', current_setting('test.sub')::uuid, '2026-12-01', now() - interval '31 days'),
  -- starsze odnowienie i zwykły wpis na koncie Stare: znikają razem z kontem i kategorią
  ('f2000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'expense', '2026-11-30', 1, 'f1000000-0000-0000-0000-00000000000b',
    'f1000000-0000-0000-0000-00000000000a', current_setting('test.sub')::uuid, '2026-11-30', now() - interval '31 days'),
  ('f3000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'income', '2026-11-30', 1, null,
    'f1000000-0000-0000-0000-00000000000a', null, null, now() - interval '31 days'),
  ('f4000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'income', '2026-11-30', 1, null,
    'f3000000-0000-0000-0000-00000000000a', null, null, now() - interval '29 days');

select lives_ok($$select public.purge_trash()$$, 'czyszczenie przechodzi mimo powiązań');
select results_eq(
  $$select t.id from public.money_transactions as t where t.id::text like 'f_000000%' order by t.id$$,
  $$values ('f1000000-0000-0000-0000-00000000000c'::uuid), ('f4000000-0000-0000-0000-00000000000c'::uuid)$$,
  'zostaje usunięte odnowienie z dnia renewals_from i wpis młodszy niż 30 dni'
);
select results_eq(
  $$select a.id from public.money_accounts as a where a.id::text like 'f_000000%' order by a.id$$,
  $$values ('f2000000-0000-0000-0000-00000000000a'::uuid), ('f3000000-0000-0000-0000-00000000000a'::uuid)$$,
  'znika stare konto bez transakcji'
);
select results_eq(
  $$select c.id from public.money_categories as c where c.id::text like 'f_000000%'$$,
  $$values ('f2000000-0000-0000-0000-00000000000b'::uuid)$$,
  'znika stara kategoria bez transakcji'
);
select results_eq(
  $$select s.default_account_id, m.account_id
    from public.money_settings as s join public.money_subscriptions as m on m.user_id = s.user_id
    where m.row_id = current_setting('test.sub')::uuid$$,
  $$values (null::uuid, null::uuid)$$,
  'usunięte konto zeruje konto domyślne i konto subskrypcji'
);
select results_eq(
  $$select t.subscription_row_id, t.renewal_date, t.amount from public.money_transactions as t
    where t.description = 'Netflix'$$,
  $$values (null::uuid, '2026-12-01'::date, 43::numeric)$$,
  'trwale usunięta subskrypcja zostawia transakcję'
);

-- Usunięcie użytkownika czyści wszystko
select lives_ok($$delete from auth.users where id = '00000000-0000-0000-0000-00000000000a'$$, 'usunięcie konta użytkownika');
select is(
  (select count(*) from (
    select a.user_id from public.money_accounts as a
    union all select c.user_id from public.money_categories as c
    union all select l.user_id from public.money_limits as l
    union all select t.user_id from public.money_transactions as t
    union all select s.user_id from public.money_settings as s
    union all select m.user_id from public.money_subscriptions as m
  ) as w where w.user_id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint, 'po użytkowniku nic nie zostaje w money_*'
);

select * from finish();
rollback;
