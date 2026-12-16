# Strony na wzór Notion: plan

Spec: `specs/2026-12-16-strony-dokument-design.md` (r. N = reguła). Gałąź `feat/strony-2`. Makiety w `docs/design/mockups` są wiążące co do wyglądu i zachowania: czytaj skrypt i style, nie tylko zrzut.

## Zasady dla każdego zadania

- Kod płaski, komentarze i teksty po polsku, SQL z jawnym `AS`. Kontrolki z `src/components/ui`, ikony `lucide-react`, kolory i rozmiary z makiety (Tailwind). Tekst min. 11 px, szary `#6b6b73`, obszar kliknięcia min. 24 px, fokus widoczny, `prefers-reduced-motion`.
- Next 16: przed użyciem API czytaj `node_modules/next/dist/docs/`. `cacheComponents` trzyma opuszczony ekran w `<Activity>`: otwarte okienka sprzątaj w `useLayoutEffect`.
- Testy: logika w `*.test.ts`, kilka testów zachowania ekranu w `*.test.tsx`, bez testów wyglądu. Stare testy usuwanego ekranu usuwamy.
- Zmieniaj tylko pliki swojego zadania. Commity robi prowadzący.

## Umowa

- `doc-model.ts`: `DocBlock`, `rowDoc`, `pageDoc`, `docRefs`, `docImage`, `docText`, `hasContent`, granice. Typy bloków i ich `props` są tam opisane.
- `icons.ts`: zapis ikony, `parseIcon`, `formatIcon`, kolory.
- `load-page.ts`: `LoadedPage`, `LoadedDatabase`, `SubpageInfo`.
- Baza: funkcje i argumenty z tabeli niżej.

| Funkcja SQL | Argumenty → wynik |
| --- | --- |
| `save_page_body` | `p_page_id uuid, p_body jsonb, p_version int, p_removed uuid[], p_restored uuid[]` → nowa wersja |
| `save_row_body` | `p_row_id uuid, p_body jsonb, p_version int, p_removed uuid[] default '{}', p_restored uuid[] default '{}'` → nowa wersja |
| `create_page_database` | `p_id uuid, p_page_id uuid, p_row_id uuid, p_content jsonb, p_fields jsonb, p_rows jsonb` → void; ponowienie z tym samym id nic nie robi |
| `set_page_database` | `p_block_id uuid, p_content jsonb, p_fields jsonb, p_rows jsonb` → void; zastępuje kolumny i treść bazy bez wierszy, inaczej wyjątek `database_not_empty` |
| `clone_page_database` | `p_from uuid, p_id uuid, p_page_id uuid, p_row_id uuid` → void; nowe id kolumn, wierszy i zagnieżdżonych baz |
| `duplicate_page` | `p_page_id uuid, p_title text` → id nowej strony |
| `trash_page_databases` | → `(id uuid, title text, page_title text, rows int, deleted_at timestamptz)` |

`p_removed` / `p_restored`: id baz i podstron, które zniknęły z dokumentu albo do niego wróciły. Funkcja rusza tylko te, które należą do tej strony (`row_id is null`) albo tego wiersza; obce pomija.

## Zadania

1. **Migracja** `20261229100000_strony_dokument.sql`, `supabase/tests/strony_dokument.test.sql`, poprawki limitu w starych testach pgTAP, `src/types/database.ts`.
2. **Model i zapis:** `doc-model.ts`, `icons.ts`, `load-page.ts`, widoki w `page-model.ts`, silnik bazy (z `use-page-store.ts`), silnik dokumentu, akcje serwera.
3. **Edytor:** `src/features/pages/editor/*`.
4. **Ikony i powłoka:** okienko ikon z emoji, `PageIcon`, pasek boczny, ⌘K, „dzień” w Kalendarzu, limity planu, półka książek.
5. **Baza danych:** zakładki, ustawienia widoku, sortowanie, Tabela, Tablica, Karty, Lista, Kalendarz, ramka startowa.
6. **Ekran:** nagłówek strony, menu, panel wiersza ze stosem, bazy w wierszu, Kosz.
7. **e2e**, zrzuty obok makiet (1440 i 1920), przegląd gałęzi, dziennik, PR.

Kolejność: 1, 3 i 4 równolegle z 2; potem 5 i 6; na końcu 7. Wdrożenie: migracja na produkcję (Mejson), potem scalenie.
