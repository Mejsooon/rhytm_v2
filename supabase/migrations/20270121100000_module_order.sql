-- The order of the tiles on the phone's "Moduły" screen. Separate from profiles.modules, whose trigger keeps a fixed
-- order and which does not hold Sport. Keys that are missing here come last, so nothing has to be filled in.
alter table public.profiles
  add column module_order text[] not null default '{}'
    constraint profiles_module_order_check check (
      module_order <@ array['sport', 'pieniadze', 'nauka', 'projekty', 'podroze', 'odzywianie'] and cardinality(module_order) <= 6
    );
