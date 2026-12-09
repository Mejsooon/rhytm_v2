-- Samopoczucie po biegu (Sport): opcjonalne pole runs.feeling z czterema wartościami.
-- Kolumna jest nullable; istniejące biegi zostają bez samopoczucia.

alter table public.runs
  add column feeling text check (feeling in ('great', 'good', 'hard', 'pain'));
