-- Książki: pole „Postęp” (liczba w procentach, 0–100) w istniejących modułach Książki.
-- Nowe moduły dostają je z szablonu (templates.ts). Tu każdy blok tabeli nieusuniętej strony Książek,
-- który nie ma jeszcze pola „Postęp”, dostaje je na końcu listy pól. Niczego nie usuwa ani nie zmienia
-- w wierszach; funkcja jest idempotentna (drugie wywołanie nic nie dodaje).

create or replace function public.ksiazki_dodaj_postep()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.page_fields (user_id, block_id, name, type, config, position, is_title)
  select
    b.user_id,
    b.id,
    'Postęp',
    'number',
    '{"number_format":"percent"}'::jsonb,
    (select coalesce(max(f.position), -1) + 1 from public.page_fields as f where f.block_id = b.id),
    false
  from public.page_blocks as b
  join public.pages as p on p.id = b.page_id
  where p.template_key = 'books'
    and p.deleted_at is null
    and b.deleted_at is null
    and b.type = 'table'
    and not exists (
      select 1 from public.page_fields as f where f.block_id = b.id and f.name = 'Postęp'
    );
end;
$$;

revoke execute on function public.ksiazki_dodaj_postep() from public, anon, authenticated;

select public.ksiazki_dodaj_postep();
