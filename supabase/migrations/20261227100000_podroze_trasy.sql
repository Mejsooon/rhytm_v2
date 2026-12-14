-- Podróże: jak dojechać do punktu planu i pobrana trasa po drogach. Tylko dokłada; stary kod nowych kolumn nie czyta.
alter table public.trip_points
  -- null = domyślnie: do 2 km pieszo, dalej samochodem; straight = linia prosta (pociąg, metro)
  add column travel text check (travel in ('walk', 'car', 'straight')),
  -- {key, km, min, line}: trasa od poprzedniego miejsca dnia; key mówi, skąd, dokąd i jak, więc po zmianie planu nieaktualna sama odpada
  add column route jsonb check (octet_length(route::text) <= 200000);
