-- Assistant: permission to change Money, Learning and Travel. Removes nothing and runs BEFORE the code: the current code
-- never writes these three.
alter table public.assistant_settings
  drop constraint assistant_settings_change_modules_check,
  add constraint assistant_settings_change_modules_check check (
    change_modules <@ array['calendar', 'sport', 'habits', 'projects', 'food', 'money', 'learn', 'travel']
    and cardinality(change_modules) <= 8
  );
