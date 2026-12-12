-- Sport: samopoczucie po biegu, powód niezrobionego treningu, szkic wpisu siłowni, początek liczenia dni szablonu.
alter table public.runs
  add column feeling text check (feeling in ('great', 'good', 'hard', 'pain'));
alter table public.sport_sessions
  add column skip_reason text check (skip_reason in ('no_time', 'tired', 'injury', 'weather', 'unexpected')),
  add column draft boolean not null default false,
  add constraint sport_sessions_skip_reason_skipped check (skip_reason is null or skipped_at is not null),
  add constraint sport_sessions_draft_open check (not draft or (type = 'gym' and not completed and skipped_at is null));
-- Istniejące szablony dostają dzień migracji: minione dni sprzed niej nie są niezrobione.
alter table public.workout_templates
  add column plan_since date not null default current_date;
