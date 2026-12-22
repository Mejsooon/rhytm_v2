-- The nightly cleaning of the trash goes account by account: an error skips one account, not all of them.

-- 1. Blocks from the trash on a system page
-- page_blocks_system_guard: body from 20261125100000_passwords_module.sql plus the check of deleted_at
create or replace function public.page_blocks_system_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('rhytm.system_write', true), '') = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if exists (select 1 from public.pages as p where p.id = new.page_id and p.is_system) then
      raise exception 'Do strony Hasła nie można dodawać bloków';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if (
      new.deleted_at is distinct from old.deleted_at
      or new.page_id is distinct from old.page_id
      or new.type is distinct from old.type
      or new.user_id is distinct from old.user_id
    ) and exists (
      select 1 from public.pages as p where p.id in (old.page_id, new.page_id) and p.is_system
    ) then
      raise exception 'Bloku strony Hasła nie można usunąć, przenieść ani zmienić jego typu';
    end if;
    return new;
  end if;

  -- DELETE: przy kaskadzie (strona albo konto już usunięte) strony nie ma, więc blok znika.
  -- A block that is already in the trash (from before the page became a system one) can go too.
  if old.deleted_at is null and exists (
    select 1 from public.pages as p
    where p.id = old.page_id
      and p.is_system
      and exists (select 1 from auth.users as u where u.id = p.user_id)
  ) then
    raise exception 'Bloku strony Hasła nie można usunąć';
  end if;
  return old;
end;
$$;

-- 2. Trip skips are not counted again while the trash is cleaned
-- trip_skips_changed: body from 20261226100000_podroze.sql plus the first check
create or replace function public.trip_skips_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- purge_trash removes only trips and bookings from the trash, and those do not count here
  if coalesce(current_setting('rhytm.purging_trash', true), '') = 'on' then
    return null;
  end if;
  perform public.sync_trip_skips(case when tg_op = 'DELETE' then old.user_id else new.user_id end);
  return null;
end;
$$;

-- 3. purge_trash: the same rules as in 20270104100000_assistant_changes.sql, for one account at a time
create or replace function public.purge_trash()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  -- Deferred checks run right after each statement, so that their errors stay inside the block of the account
  set constraints all immediate;
  perform set_config('rhytm.purging_trash', 'on', true);

  -- Accounts with the least to delete go first
  for v_user in
    select d.user_id
    from (
      select x.user_id from public.page_rows as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.page_blocks as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.pages as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.money_transactions as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.money_accounts as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.money_categories as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.learn_terms as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.learn_books as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.learn_courses as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.learn_genres as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.project_tasks as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.projects as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.food_recipes as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.food_products as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.trip_points as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.trip_bookings as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.trips as x where x.deleted_at < now() - interval '30 days'
      union all select x.user_id from public.trash_items as x where x.deleted_at < now() - interval '30 days'
    ) as d
    group by d.user_id
    order by count(*), d.user_id
  loop
    begin
      delete from public.page_rows as r where r.user_id = v_user and r.deleted_at < now() - interval '30 days';
      delete from public.page_blocks as b where b.user_id = v_user and b.deleted_at < now() - interval '30 days';
      delete from public.pages as p where p.user_id = v_user and p.deleted_at < now() - interval '30 days';
      delete from public.money_transactions as t
      where t.user_id = v_user and t.deleted_at < now() - interval '30 days'
        and not exists (select 1 from public.money_settings as s
                        where s.user_id = t.user_id and t.renewal_date >= s.renewals_from);
      delete from public.money_accounts as a
      where a.user_id = v_user and a.deleted_at < now() - interval '30 days'
        and not exists (select 1 from public.money_transactions as t where a.id in (t.account_id, t.to_account_id));
      delete from public.money_categories as c
      where c.user_id = v_user and c.deleted_at < now() - interval '30 days'
        and not exists (select 1 from public.money_transactions as t where t.category_id = c.id);
      delete from public.learn_terms as t where t.user_id = v_user and t.deleted_at < now() - interval '30 days';
      delete from public.learn_books as b where b.user_id = v_user and b.deleted_at < now() - interval '30 days';
      delete from public.learn_courses as c where c.user_id = v_user and c.deleted_at < now() - interval '30 days';
      delete from public.learn_genres as g where g.user_id = v_user and g.deleted_at < now() - interval '30 days';
      delete from public.project_tasks as t where t.user_id = v_user and t.deleted_at < now() - interval '30 days';
      delete from public.projects as p where p.user_id = v_user and p.deleted_at < now() - interval '30 days';
      delete from public.food_recipes as r where r.user_id = v_user and r.deleted_at < now() - interval '30 days';
      delete from public.food_products as p
      where p.user_id = v_user and p.deleted_at < now() - interval '30 days'
        and not exists (select 1 from public.food_recipe_items as i where i.product_id = p.id)
        and not exists (select 1 from public.food_entries as e where e.product_id = p.id and e.status = 'plan');
      -- After the transactions: those deleted with their trip have the same deleted_at
      delete from public.trip_points as p where p.user_id = v_user and p.deleted_at < now() - interval '30 days';
      delete from public.trip_bookings as b where b.user_id = v_user and b.deleted_at < now() - interval '30 days';
      delete from public.trips as t where t.user_id = v_user and t.deleted_at < now() - interval '30 days';
      delete from public.trash_items as t where t.user_id = v_user and t.deleted_at < now() - interval '30 days';
    -- query_canceled (the statement timeout) is not part of "others"
    exception when query_canceled or others then
      raise warning 'purge_trash: account skipped (%)', sqlstate;
    end;
  end loop;

  perform set_config('rhytm.purging_trash', 'off', true);
  set constraints all deferred;

  begin
    delete from public.trash_restores as t where t.restored_at < now() - interval '60 days';
    -- The card stays as long as its conversation
    delete from public.assistant_changes as c
    where c.conversation_id is null
      -- Without a conversation nobody can see a card that was never applied
      and ((c.applied_at is null and c.state <> 'applying') or coalesce(c.applied_at, c.created_at) < now() - interval '30 days');
    update public.assistant_changes as c set undo = null, after = null, ops = '[]'
    where coalesce(c.applied_at, c.created_at) < now() - interval '30 days'
      and (c.undo is not null or c.after is not null or c.ops <> '[]');
  exception when query_canceled or others then
    raise warning 'purge_trash: restores and assistant changes skipped (%)', sqlstate;
  end;
end;
$$;
revoke execute on function public.purge_trash() from public, anon, authenticated;
