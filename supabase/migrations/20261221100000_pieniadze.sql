-- Pieniądze: konta, kategorie, limity, transakcje, konto domyślne i konto subskrypcji.
-- Tylko dokłada; kod sprzed migracji działa po niej bez zmian.
-- Powiązania w obrębie money_* idą kluczem złożonym z user_id, więc cudzego konta ani kategorii nie da się podpiąć.

create table public.money_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('own', 'card', 'cash', 'savings')),
  bank text not null default '' check (char_length(bank) <= 60),
  -- puste = saldo nieustawione
  start_amount numeric(12,2),
  start_date date,
  start_set_at timestamptz,
  position int not null default 0,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  check ((start_amount is null) = (start_date is null) and (start_amount is null) = (start_set_at is null))
);
create unique index money_accounts_name_idx on public.money_accounts (user_id, lower(btrim(name))) where deleted_at is null;
create index money_accounts_user_id_idx on public.money_accounts (user_id);

create table public.money_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null check (color in (
    '#3f7350', '#2643a8', '#0e7490', '#6366f1', '#7c3aed', '#be185d',
    '#c2410c', '#b45309', '#a16207', '#4d7c0f', '#475569', '#71717a'
  )),
  -- fixed = Stałe płatności, other = Inne
  system_key text check (system_key in ('fixed', 'other')),
  position int not null default 0,
  deleted_at timestamptz,
  unique (id, user_id)
);
create unique index money_categories_name_idx on public.money_categories (user_id, lower(btrim(name))) where deleted_at is null;
create unique index money_categories_system_idx on public.money_categories (user_id, system_key) where system_key is not null;
create index money_categories_user_id_idx on public.money_categories (user_id);

-- Limit obowiązuje od miesiąca wpisu do następnego wpisu; amount null = od tego miesiąca bez limitu
create table public.money_limits (
  category_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(12,2) check (amount >= 10),
  primary key (category_id, month),
  foreign key (category_id, user_id) references public.money_categories (id, user_id) on delete cascade
);
create index money_limits_user_id_idx on public.money_limits (user_id);

create table public.money_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income', 'transfer', 'correction')),
  date date not null,
  description text not null default '' check (char_length(description) <= 200),
  amount numeric(12,2) not null,
  category_id uuid,
  income_other boolean not null default false,
  account_id uuid not null,
  to_account_id uuid,
  -- O tym, że to odnowienie, mówi renewal_date: trwałe usunięcie subskrypcji zeruje tylko subscription_row_id
  subscription_row_id uuid references public.page_rows (id) on delete set null,
  renewal_date date,
  import_id uuid,
  import_key text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (category_id, user_id) references public.money_categories (id, user_id),
  foreign key (account_id, user_id) references public.money_accounts (id, user_id),
  foreign key (to_account_id, user_id) references public.money_accounts (id, user_id),
  unique (subscription_row_id, renewal_date),
  check (amount > 0 or (kind = 'correction' and amount <> 0)),
  check ((kind = 'expense') = (category_id is not null)),
  check ((kind = 'transfer') = (to_account_id is not null) and to_account_id is distinct from account_id)
);
create index money_transactions_user_date_idx on public.money_transactions (user_id, date);
create index money_transactions_category_id_idx on public.money_transactions (category_id);
create index money_transactions_account_id_idx on public.money_transactions (account_id);
create index money_transactions_to_account_id_idx on public.money_transactions (to_account_id);

create table public.money_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  default_account_id uuid,
  -- od którego dnia szukać niezapisanych odnowień
  renewals_from date not null,
  foreign key (default_account_id, user_id) references public.money_accounts (id, user_id)
    on delete set null (default_account_id)
);
create index money_settings_default_account_id_idx on public.money_settings (default_account_id);

-- Konto, z którego schodzi subskrypcja; brak wpisu albo konta = konto domyślne
create table public.money_subscriptions (
  row_id uuid primary key references public.page_rows (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid,
  foreign key (account_id, user_id) references public.money_accounts (id, user_id)
    on delete set null (account_id)
);
create index money_subscriptions_user_id_idx on public.money_subscriptions (user_id);
create index money_subscriptions_account_id_idx on public.money_subscriptions (account_id);

-- Nowa kolumna dziedziczy granty i RLS profiles.
alter table public.profiles add column today_show_renewals boolean not null default true;

alter table public.money_accounts enable row level security;
alter table public.money_categories enable row level security;
alter table public.money_limits enable row level security;
alter table public.money_transactions enable row level security;
alter table public.money_settings enable row level security;
alter table public.money_subscriptions enable row level security;

create policy "money_accounts_select_own" on public.money_accounts
  for select to authenticated using (user_id = (select auth.uid()));
create policy "money_accounts_insert_own" on public.money_accounts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "money_accounts_update_own" on public.money_accounts
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "money_accounts_delete_own" on public.money_accounts
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "money_categories_select_own" on public.money_categories
  for select to authenticated using (user_id = (select auth.uid()));
create policy "money_categories_insert_own" on public.money_categories
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "money_categories_update_own" on public.money_categories
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "money_categories_delete_own" on public.money_categories
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "money_limits_select_own" on public.money_limits
  for select to authenticated using (user_id = (select auth.uid()));
create policy "money_limits_insert_own" on public.money_limits
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "money_limits_update_own" on public.money_limits
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "money_limits_delete_own" on public.money_limits
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "money_transactions_select_own" on public.money_transactions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "money_transactions_insert_own" on public.money_transactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      subscription_row_id is null
      or exists (
        select 1 from public.page_rows as r
        where r.id = money_transactions.subscription_row_id and r.user_id = (select auth.uid())
      )
    )
  );
create policy "money_transactions_update_own" on public.money_transactions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      subscription_row_id is null
      or exists (
        select 1 from public.page_rows as r
        where r.id = money_transactions.subscription_row_id and r.user_id = (select auth.uid())
      )
    )
  );
create policy "money_transactions_delete_own" on public.money_transactions
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "money_settings_select_own" on public.money_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "money_settings_insert_own" on public.money_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "money_settings_update_own" on public.money_settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "money_settings_delete_own" on public.money_settings
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "money_subscriptions_select_own" on public.money_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "money_subscriptions_insert_own" on public.money_subscriptions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.page_rows as r
      where r.id = money_subscriptions.row_id and r.user_id = (select auth.uid())
    )
  );
create policy "money_subscriptions_update_own" on public.money_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.page_rows as r
      where r.id = money_subscriptions.row_id and r.user_id = (select auth.uid())
    )
  );
create policy "money_subscriptions_delete_own" on public.money_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.money_accounts to authenticated;
grant select, insert, update, delete on public.money_categories to authenticated;
grant select, insert, update, delete on public.money_limits to authenticated;
grant select, insert, update, delete on public.money_transactions to authenticated;
grant select, insert, update, delete on public.money_settings to authenticated;
grant select, insert, update, delete on public.money_subscriptions to authenticated;
grant all on public.money_accounts, public.money_categories, public.money_limits, public.money_transactions,
  public.money_settings, public.money_subscriptions to service_role;

-- Pierwsze wejście do Pieniędzy: konta, kategorie (CATS0 z makiety CMMoney) i ustawienia. Kolejne wywołania nic nie robią.
create function public.ensure_money(p_month date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Dwa równoległe wejścia nie założą zestawu dwa razy
  perform pg_advisory_xact_lock(hashtextextended('rhytm.money.' || auth.uid()::text, 0));
  if exists (select 1 from public.money_settings as s where s.user_id = auth.uid()) then
    return;
  end if;

  insert into public.money_accounts (name, kind, position) values
    ('Konto osobiste', 'own', 0),
    ('Karta', 'card', 1),
    ('Oszczędności', 'savings', 2);

  insert into public.money_categories (name, color, system_key, position) values
    ('Jedzenie i zakupy', '#3f7350', null, 0),
    ('Stałe płatności', '#a16207', 'fixed', 1),
    ('Transport', '#2643a8', null, 2),
    ('Rozrywka', '#b45309', null, 3),
    ('Sport i zdrowie', '#c2410c', null, 4),
    ('Studia', '#6366f1', null, 5),
    ('Inne', '#71717a', 'other', 6);

  insert into public.money_settings (user_id, default_account_id, renewals_from)
  select a.user_id, a.id, p_month
  from public.money_accounts as a
  where a.user_id = auth.uid() and a.kind = 'card';
end;
$$;

-- Salda kont na koniec dnia p_at (jedyne miejsce z tą regułą): kwota startowa i wszystko po dniu startu,
-- a z samego dnia startu tylko wpisy dopisane później ręcznie (import z tego dnia jest już w saldzie).
-- Konta bez salda i zaczęte po p_at nie mają wiersza.
create function public.money_balances(p_at date)
returns table (account_id uuid, balance numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.start_amount + coalesce(sum(case
      when t.kind = 'transfer' and t.to_account_id = a.id then t.amount
      when t.kind in ('expense', 'transfer') then -t.amount
      else t.amount end), 0)
  from public.money_accounts as a
  left join public.money_transactions as t
    on a.id in (t.account_id, t.to_account_id) and t.deleted_at is null and t.date <= p_at
    and (t.date > a.start_date
      or (t.date = a.start_date and t.import_id is null and t.created_at > a.start_set_at))
  where a.user_id = (select auth.uid()) and a.deleted_at is null and a.start_date <= p_at
  group by a.id, a.start_amount;
$$;

-- Sumy miesięcy bez usuniętych transakcji
create function public.money_months()
returns table (month date, kind text, category_id uuid, total numeric, n int)
language sql
stable
security invoker
set search_path = ''
as $$
  select date_trunc('month', t.date::timestamp)::date, t.kind, t.category_id, sum(t.amount), count(*)::int
  from public.money_transactions as t
  where t.user_id = (select auth.uid()) and t.deleted_at is null
  group by 1, 2, 3;
$$;

-- Liczba transakcji konta po obu stronach, także usuniętych (mogą wrócić przez „Cofnij”): z tej samej reguły
-- korzysta remove_money_account. Konto bez transakcji nie ma wiersza.
create function public.money_account_use()
returns table (account_id uuid, n int)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, count(*)::int
  from public.money_accounts as a
  join public.money_transactions as t on a.id in (t.account_id, t.to_account_id)
  where a.user_id = (select auth.uid())
  group by a.id;
$$;

-- Wiersz subskrypcji razem z kontem. p_row null = nowy wiersz na końcu bloku p_block.
create function public.save_money_subscription(p_row uuid, p_block uuid, p_values jsonb, p_remind boolean, p_account uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row uuid := p_row;
begin
  if p_row is null then
    insert into public.page_rows (block_id, values, remind, position)
    values (
      p_block, p_values, p_remind,
      (select coalesce(max(r.position), -1) + 1 from public.page_rows as r where r.block_id = p_block)
    )
    returning id into v_row;
  else
    update public.page_rows as r
    set values = r.values || p_values, remind = p_remind
    where r.id = p_row and r.deleted_at is null;
    if not found then
      raise exception 'row_not_found' using errcode = 'P0002';
    end if;
  end if;

  insert into public.money_subscriptions (row_id, account_id) values (v_row, p_account)
  on conflict (row_id) do update set account_id = excluded.account_id;
  return v_row;
end;
$$;

-- „Cofnij” zmiany subskrypcji w jednym zapisie: poprzednie pola, przypomnienie i konto, a odnowienia zapisane
-- po chwili zmiany (p_at) znikają na stałe, żeby synchronizacja mogła je zapisać od nowa
create function public.undo_money_subscription(p_row uuid, p_values jsonb, p_remind boolean, p_account uuid, p_at timestamptz)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.save_money_subscription(p_row, null, p_values, p_remind, p_account);
  delete from public.money_transactions as t
  where t.user_id = auth.uid() and t.subscription_row_id = p_row and t.created_at > p_at;
end;
$$;

-- Nowe konto (p_id null) albo zmiana istniejącego. Zwraca dane dla undo_money_account.
create function public.save_money_account(
  p_id uuid,
  p_name text,
  p_kind text,
  p_bank text,
  p_default boolean,
  p_balance numeric,
  p_start_date date,
  p_today date
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_default_before uuid;
  v_old public.money_accounts%rowtype;
  v_before jsonb;
  v_diff numeric;
  v_correction_id uuid;
begin
  -- Szereguje zmiany kont użytkownika: korekta i konto domyślne liczą się ze stanu po poprzednim zapisie
  select s.default_account_id into v_default_before
  from public.money_settings as s where s.user_id = auth.uid() for update;
  if not found then
    raise exception 'money_not_ready' using errcode = 'P0002';
  end if;

  if p_id is null then
    insert into public.money_accounts (name, kind, bank, start_amount, start_date, start_set_at, position)
    values (
      btrim(p_name), p_kind, p_bank, p_balance,
      case when p_balance is not null then p_start_date end,
      case when p_balance is not null then now() end,
      (select coalesce(max(a.position), -1) + 1 from public.money_accounts as a where a.user_id = auth.uid())
    )
    returning id into v_id;
  else
    select a.* into v_old from public.money_accounts as a where a.id = p_id and a.deleted_at is null;
    if not found then
      raise exception 'account_not_found' using errcode = 'P0002';
    end if;
    v_before := to_jsonb(v_old);

    update public.money_accounts as a
    set name = btrim(p_name), kind = p_kind, bank = p_bank
    where a.id = p_id;

    if p_balance is not null and v_old.start_amount is null then
      update public.money_accounts as a
      set start_amount = p_balance, start_date = p_start_date, start_set_at = now()
      where a.id = p_id;
    elsif p_balance is not null then
      select p_balance - b.balance into v_diff
      from public.money_balances(p_today) as b where b.account_id = p_id;
      if v_diff is distinct from 0 then
        -- clock_timestamp: korekta z dnia startu musi być późniejsza niż start_set_at, nawet gdy zapis czekał na blokadę
        insert into public.money_transactions (kind, date, description, amount, account_id, created_at)
        values ('correction', p_today, 'Korekta salda', v_diff, p_id, clock_timestamp())
        returning id into v_correction_id;
      end if;
    end if;
  end if;

  -- Domyślne jest zawsze aktywne, więc konto z archiwum nim nie zostaje
  if p_default and v_old.archived_at is null then
    update public.money_settings as s set default_account_id = v_id where s.user_id = auth.uid();
  end if;

  return jsonb_build_object(
    'id', v_id, 'created', p_id is null, 'before', v_before,
    -- tylko gdy ten zapis zmienił konto domyślne
    'correction_id', v_correction_id,
    'default_before', case when p_default and v_old.archived_at is null and v_default_before is distinct from v_id then v_default_before end
  );
end;
$$;

-- Konto z jakąkolwiek transakcją, także usuniętą, trafia do archiwum; puste jest usuwane miękko. Zwraca dane dla undo_money_account.
create function public.remove_money_account(p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_default_before uuid;
  v_before jsonb;
begin
  select s.default_account_id into v_default_before
  from public.money_settings as s where s.user_id = auth.uid() for update;

  select to_jsonb(a) into v_before from public.money_accounts as a where a.id = p_id and a.deleted_at is null;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.money_accounts as a
    where a.user_id = auth.uid() and a.id <> p_id and a.archived_at is null and a.deleted_at is null
  ) then
    raise exception 'last_account';
  end if;

  if exists (
    select 1 from public.money_transactions as t
    where p_id in (t.account_id, t.to_account_id)
  ) then
    update public.money_accounts as a set archived_at = now() where a.id = p_id;
  else
    update public.money_accounts as a set deleted_at = now() where a.id = p_id;
  end if;

  if v_default_before = p_id then
    update public.money_settings as s
    set default_account_id = (
      select a.id from public.money_accounts as a
      where a.user_id = auth.uid() and a.archived_at is null and a.deleted_at is null
      order by a.position, a.created_at
      limit 1
    )
    where s.user_id = auth.uid();
  end if;

  return jsonb_build_object(
    'id', p_id, 'created', false, 'before', v_before,
    -- tylko gdy ten zapis zmienił konto domyślne
    'correction_id', null, 'default_before', case when v_default_before = p_id then v_default_before end
  );
end;
$$;

create function public.undo_money_account(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_undo ->> 'id')::uuid;
  v_default uuid;
begin
  -- Ta sama blokada co w save_money_account i remove_money_account. Obecne domyślne czytamy przed usunięciem
  -- konta, bo ono je zeruje
  select s.default_account_id into v_default
  from public.money_settings as s where s.user_id = auth.uid() for update;

  if (p_undo ->> 'created')::boolean then
    delete from public.money_accounts as a where a.id = v_id;
  else
    delete from public.money_transactions as t
    where t.id = (p_undo ->> 'correction_id')::uuid and t.kind = 'correction';

    update public.money_accounts as a
    set name = b.name, kind = b.kind, bank = b.bank,
        start_amount = b.start_amount, start_date = b.start_date, start_set_at = b.start_set_at,
        position = b.position, archived_at = b.archived_at, deleted_at = b.deleted_at, created_at = b.created_at
    from jsonb_populate_record(null::public.money_accounts, p_undo -> 'before') as b
    where a.id = v_id;
    if not found then
      raise exception 'account_not_found' using errcode = 'P0002';
    end if;
  end if;

  -- Domyślne jest zawsze aktywne: wraca poprzednie, jeśli cofany zapis je zmienił (default_before) i nadal jest
  -- aktywne; inaczej zostaje obecne, a gdy i ono zniknęło z wyboru, pierwsze aktywne
  select a.id into v_default
  from public.money_accounts as a
  where a.user_id = auth.uid() and a.archived_at is null and a.deleted_at is null
  order by (a.id = (p_undo ->> 'default_before')::uuid) desc, (a.id = v_default) desc, a.position, a.created_at
  limit 1;
  if not found then
    raise exception 'last_account';
  end if;
  update public.money_settings as s set default_account_id = v_default where s.user_id = auth.uid();
end;
$$;

-- Nowa kategoria (p_id null) albo zmiana istniejącej, razem z limitem od p_month (null = bez limitu).
-- Zwraca dane dla undo_money_category.
create function public.save_money_category(p_id uuid, p_name text, p_color text, p_limit numeric, p_month date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_before jsonb;
  v_position int;
  v_limit_before jsonb;
  v_limit numeric;
begin
  if p_id is null then
    -- Nowa staje na miejscu „Inne”, a „Inne” przesuwa się o jedno
    update public.money_categories as c set position = c.position + 1
    where c.user_id = auth.uid() and c.system_key = 'other'
    returning c.position - 1 into v_position;
    insert into public.money_categories (name, color, position) values (btrim(p_name), p_color, v_position)
    returning id into v_id;
  else
    select to_jsonb(c) into v_before from public.money_categories as c
    where c.id = p_id and c.deleted_at is null for update;
    if not found then
      raise exception 'category_not_found' using errcode = 'P0002';
    end if;
    update public.money_categories as c
    set name = case when c.system_key is null then btrim(p_name) else c.name end, color = p_color
    where c.id = p_id;
  end if;

  select jsonb_build_object('amount', l.amount) into v_limit_before
  from public.money_limits as l where l.category_id = v_id and l.month = p_month;
  select l.amount into v_limit
  from public.money_limits as l where l.category_id = v_id and l.month <= p_month
  order by l.month desc limit 1;

  if p_limit is distinct from v_limit then
    insert into public.money_limits (category_id, month, amount) values (v_id, p_month, p_limit)
    on conflict (category_id, month) do update set amount = excluded.amount;
  end if;

  return jsonb_build_object(
    'id', v_id, 'created', p_id is null, 'before', v_before, 'month', p_month, 'limit_before', v_limit_before
  );
end;
$$;

create function public.undo_money_category(p_undo jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_undo ->> 'id')::uuid;
  v_month date := (p_undo ->> 'month')::date;
begin
  if (p_undo ->> 'created')::boolean then
    -- Limit znika razem z kategorią
    delete from public.money_categories as c where c.id = v_id;
    return;
  end if;

  update public.money_categories as c
  set name = p_undo #>> '{before,name}', color = p_undo #>> '{before,color}'
  where c.id = v_id;
  if not found then
    raise exception 'category_not_found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_undo -> 'limit_before') = 'object' then
    insert into public.money_limits (category_id, month, amount)
    values (v_id, v_month, (p_undo #>> '{limit_before,amount}')::numeric)
    on conflict (category_id, month) do update set amount = excluded.amount;
  else
    delete from public.money_limits as l where l.category_id = v_id and l.month = v_month;
  end if;
end;
$$;

-- Usuwa kategorię miękko i przenosi jej transakcje (także usunięte) do p_to. Zwraca id przeniesionych.
create function public.delete_money_category(p_id uuid, p_to uuid)
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_moved uuid[];
begin
  update public.money_categories as c set deleted_at = now()
  where c.id = p_id and c.deleted_at is null and c.system_key is null;
  if not found then
    raise exception 'category_not_deletable' using errcode = '22023';
  end if;
  -- Usuwana kategoria ma już deleted_at, więc nie może być własnym celem
  if not exists (
    select 1 from public.money_categories as c
    where c.id = p_to and c.deleted_at is null and c.system_key is distinct from 'fixed'
  ) then
    raise exception 'category_target' using errcode = '22023';
  end if;

  with moved as (
    update public.money_transactions as t set category_id = p_to where t.category_id = p_id returning t.id
  )
  select coalesce(array_agg(m.id), '{}'::uuid[]) into v_moved from moved as m;
  return v_moved;
end;
$$;

-- Cofnięcie usunięcia: wracają te z przeniesionych, które nadal są w p_from
create function public.restore_money_category(p_id uuid, p_moved uuid[], p_from uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.money_categories as c set deleted_at = null where c.id = p_id;
  if not found then
    raise exception 'category_not_found' using errcode = 'P0002';
  end if;
  update public.money_transactions as t set category_id = p_id
  where t.id = any (p_moved) and t.category_id = p_from;
end;
$$;

revoke execute on function public.ensure_money(date) from public, anon;
revoke execute on function public.money_balances(date) from public, anon;
revoke execute on function public.money_months() from public, anon;
revoke execute on function public.money_account_use() from public, anon;
revoke execute on function public.save_money_subscription(uuid, uuid, jsonb, boolean, uuid) from public, anon;
revoke execute on function public.undo_money_subscription(uuid, jsonb, boolean, uuid, timestamptz) from public, anon;
revoke execute on function public.save_money_account(uuid, text, text, text, boolean, numeric, date, date) from public, anon;
revoke execute on function public.remove_money_account(uuid) from public, anon;
revoke execute on function public.undo_money_account(jsonb) from public, anon;
revoke execute on function public.save_money_category(uuid, text, text, numeric, date) from public, anon;
revoke execute on function public.undo_money_category(jsonb) from public, anon;
revoke execute on function public.delete_money_category(uuid, uuid) from public, anon;
revoke execute on function public.restore_money_category(uuid, uuid[], uuid) from public, anon;
grant execute on function public.ensure_money(date) to authenticated;
grant execute on function public.money_balances(date) to authenticated;
grant execute on function public.money_months() to authenticated;
grant execute on function public.money_account_use() to authenticated;
grant execute on function public.save_money_subscription(uuid, uuid, jsonb, boolean, uuid) to authenticated;
grant execute on function public.undo_money_subscription(uuid, jsonb, boolean, uuid, timestamptz) to authenticated;
grant execute on function public.save_money_account(uuid, text, text, text, boolean, numeric, date, date) to authenticated;
grant execute on function public.remove_money_account(uuid) to authenticated;
grant execute on function public.undo_money_account(jsonb) to authenticated;
grant execute on function public.save_money_category(uuid, text, text, numeric, date) to authenticated;
grant execute on function public.undo_money_category(jsonb) to authenticated;
grant execute on function public.delete_money_category(uuid, uuid) to authenticated;
grant execute on function public.restore_money_category(uuid, uuid[], uuid) to authenticated;

-- purge_trash: ciało z 20261120120000_pages.sql plus Pieniądze. Najpierw transakcje, potem konta i kategorie,
-- do których nic się nie odwołuje (klucze obce nie mogą zatrzymać czyszczenia Kosza). Usunięte odnowienie z dnia
-- nie wcześniejszego niż renewals_from zostaje, bo inaczej synchronizacja zapisałaby je od nowa.
create or replace function public.purge_trash()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.page_rows as r where r.deleted_at < now() - interval '30 days';
  delete from public.page_blocks as b where b.deleted_at < now() - interval '30 days';
  delete from public.pages as p where p.deleted_at < now() - interval '30 days';
  delete from public.money_transactions as t
  where t.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_settings as s
                    where s.user_id = t.user_id and t.renewal_date >= s.renewals_from);
  delete from public.money_accounts as a
  where a.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where a.id in (t.account_id, t.to_account_id));
  delete from public.money_categories as c
  where c.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.money_transactions as t where t.category_id = c.id);
$$;
revoke execute on function public.purge_trash() from public, anon, authenticated;
