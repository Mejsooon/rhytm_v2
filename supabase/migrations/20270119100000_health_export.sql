-- The export of an account that withdrew the consent to health data still contains that data until it is deleted
-- (purge_withdrawn_health). The policies hide it everywhere else, so the export reads it here. Changes no data.
create function public.export_health_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_table text;
  v_rows jsonb;
  v_result jsonb := '{}';
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;
  -- The tables with a "<table>_health_consent" policy
  foreach v_table in array array[
    'sleep_logs', 'workout_templates', 'workout_template_items', 'template_skips', 'sport_sessions', 'runs', 'activities',
    'gym_sets', 'food_goals', 'food_entries'
  ] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from public.%I as t where t.user_id = $1', v_table)
      into v_rows using v_user;
    v_result := v_result || jsonb_build_object(v_table, v_rows);
  end loop;
  return v_result;
end;
$$;
revoke execute on function public.export_health_data() from public, anon;
grant execute on function public.export_health_data() to authenticated;
