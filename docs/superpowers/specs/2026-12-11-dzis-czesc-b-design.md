# Dziś, część B: powłoka, panele, komunikaty, 500 — projekt

Data: 2026-12-11. Gałąź: `feat/dzis-czesc-b`, jeden PR (decyzja Mejsona). Część A (ekran Dziś) scalona w PR 60–64.

## Po co

Pełny redesign webu według kanwy „Rhytm Data Design” (artefakt `9fcc947b-…`), tylko układ na laptopa. Część B to elementy widoczne na każdym ekranie: pasek boczny, panele powłoki (powiadomienia, pomoc, szybkie dodawanie, Ctrl K), wzorce komunikatów i strona błędu 500. Makiety są wiążące w sprawach wyglądu; czytamy też ich skrypty (zachowania), nie tylko zrzuty.

Makiety: `docs/design/mockups/` — `CMTodayFlow` (pasek boczny, linie ok. 571–610), `CMPanelNotif`, `CMPanelHelp`, `CMPanelQuick`, `CMPanelCmd` (same nakładki), `CMNotifications`, `CMNotificationsEmpty`, `CMHelp`, `CMQuickAdd`, `CMCommandK` (ekran Dziś z otwartą nakładką), `CMFeedback` (strona wzorców), `CMServerError`. Logika przypięć: `CMHabits` (l. ok. 889–892, 1224–1252, 1460–1463). `CMTodayPole` to wariant części A, poza zakresem.

## Cele

1. **Pasek boczny — przypięte nawyki jak w makiecie**
   - grupa „Przypięte nawyki” pod „Nawyki i sen”, nad „Moduły”;
   - w nagłówku licznik odhaczonych / zaplanowanych dziś wśród przypiętych (np. „1/2”);
   - wiersz: checkbox, nazwa (link do `/nawyki/[id]`), seria w dniach z ikoną płomienia (pomarańczowy przy serii ≥ 7, inaczej szary);
   - checkbox odhacza z paska (`setHabitCheck`), toast z „Cofnij”; nawyk, który dziś nie jest w planie, ma checkbox wyłączony z przerywaną ramką;
   - pusty stan (brak przypiętych): „Przypnij nawyk z menu ⋯ w tabeli, żeby odhaczać go stąd.”;
   - odhaczenie w pasku i na Dziś / w Nawykach jest spójne (po zapisie odświeżenie danych trasy).
2. **Powiadomienia** wg `CMPanelNotif`: popover 410 px, zakładki Wszystkie / Nieprzeczytane jako `role=tab` (licznik znika przy 0), kolory ikon wg rodzaju (blok niebieski, odnowienie i „odnowiono” fioletowe, sport pomarańczowy, nawyk i seria zielone, rekord żółty; wszystkie rodzaje już są w bazie — migracja `20261215100000`), pomarańczowa kropka nieprzeczytanych, „Oznacz wszystkie” ukryte bez nieprzeczytanych, dwa puste stany, stopka. Kliknięcie wpisu jak dziś: oznacza jako przeczytany i przechodzi pod `url` (makieta nie ma nawigacji, ale wpis z linkiem bez przejścia byłby krokiem wstecz — decyzja Claude).
3. **Pomoc** wg `CMPanelHelp`: menu, okna opinii, skrótów i „Co nowego” jak w makiecie; lista skrótów uzupełniona o D / W / M (kalendarz); „Pierwsze kroki N / M” liczone z prawdziwej listy (nie wpisane „/ 5”); treść „Co nowego” z naszych prawdziwych zmian (makieta pokazuje przykładowe wpisy).
4. **Szybkie dodawanie w powłoce** wg `CMPanelQuick`:
   - okno otwiera się nad bieżącym ekranem (Ctrl ⇧ K, „Dodaj blok” w górnym pasku tam, gdzie jest), bez przeskoku na Dziś;
   - dane okna (szablony treningu, rodzaje aktywności, dzisiejszy wpis snu, dziś i teraz) ładowane akcją serwera przy otwarciu, nie w każdym renderze powłoki;
   - parser `quick-add.ts` bez zmian;
   - „Otwórz pełny formularz”: na Dziś otwiera okno jak teraz; na innych ekranach przechodzi na Dziś z otwartym właściwym oknem (istniejący mechanizm `quick-request.ts` / parametr adresu);
   - po zapisie toast „Dodano: …” i odświeżenie danych bieżącej trasy.
5. **Ctrl K w pełni wg `CMPanelCmd`**:
   - zakresy: Wszystko / Kalendarz / Sport / Nawyki / Moduły, z licznikami;
   - grupa „Szybkie akcje” zawsze widoczna; „Dodaj blok” i „Zapisz bieg” jako akcje **bez skrótów** Ctrl ⇧ B / Ctrl ⇧ R (w przeglądarce to pasek zakładek i twarde przeładowanie) — skróty dochodzą w Electronie (decyzja Mejsona); akcje przechodzą jak dziś do Kalendarza / Sportu z otwartym oknem (parametr adresu);
   - przy pustym polu dzisiejszy kontekst: dzisiejsze bloki, treningi, nawyki z serią, moduły z krótkim podsumowaniem (np. Subskrypcje: liczba aktywnych i suma miesięczna, najbliższe odnowienie) — nowa akcja serwera, wołana przy otwarciu;
   - pusty wynik z odesłaniem do szybkiego dodawania; stopka „hasła nie są przeszukiwane”;
   - wyszukiwanie po frazie jak dziś (`search/actions.ts`, od 2 znaków).
6. **Komunikaty** wg `CMFeedback` w miejscach, które już istnieją:
   - toasty (Sonner) w wyglądzie makiety, warianty „Cofnij” i „Ponów” (Ponów przy błędzie zapisu, gdy akcję da się powtórzyć);
   - pasek offline w wyglądzie makiety, **bez kolejki zmian**: tekst zostaje prawdziwy („Zmiany nie zapiszą się, dopóki nie wróci internet”) — decyzja Mejsona; kolejka offline to osobny projekt (najpewniej z Electronem);
   - błędy pól, spinner w przycisku, szkielety i trzy poziomy potwierdzeń usuwania: dopasować wygląd wspólnych kontrolek do makiety, bez przepisywania ekranów spoza Dziś.
7. **Błąd 500** wg `CMServerError`, bez karty „Status usług”:
   - karta „Co teraz”: licznik prób, kod błędu z „Kopiuj”, Odśwież / Wróć do Dziś / Zgłoś błąd;
   - „Odśwież” to `reset()` granicy błędu: przy ponownym błędzie licznik rośnie, przy sukcesie aplikacja po prostu wraca (stanu „Usługi wróciły” z makiety nie ma — udany `reset()` odmontowuje stronę błędu, a nie mamy punktu sprawdzania serwera; decyzja Claude);
   - alert o zmianach w prawdziwym brzmieniu: to, co zapisano przed błędem, jest bezpieczne; niezapisane zmiany z tego widoku mogły przepaść (makieta obiecuje, że zostają — nieprawda);
   - nowy `src/app/global-error.tsx` (błąd w samym layoucie).

## Poza zakresem (non-goals)

- Kolejka offline i synchronizacja.
- Karta „Status usług” na 500 (brak prawdziwego źródła; zmyślony status jest gorszy niż brak).
- Zmiana grup paska: zostają „Ulubione” z przeciąganiem i strony w „Moduły” (makieta ma osobne „Strony +” i moduły, których nie mamy: Pieniądze, Nauka, Projekty, Podróże, Odżywianie) — decyzja Claude, koszt pomyłki: mała zmiana później.
- Wygląd innych ekranów (Kalendarz, Sport, Nawyki…) — kolejne sekcje A–Z.
- Czas toastów: zostaje 6 s (makieta: 4 s) — „Cofnij” potrzebuje czasu na reakcję; do potwierdzenia w „Do decyzji”.
- Telefon.

## Czego unikać (anti-goals)

- Elementów udających dane (zmyślony status usług, przykładowe „Co nowego”, wpisane liczniki).
- Obietnic w tekstach, których aplikacja nie spełnia (offline).
- Spowolnienia każdej nawigacji: nowe dane (seria przypiętych, kontekst Ctrl K, dane szybkiego dodawania) nie mogą obciążać każdego renderu powłoki ponad to, co konieczne.

## Ograniczenia

- Stos: Next.js 16 (cacheComponents — czytać `node_modules/next/dist/docs/` przy wątpliwościach), React 19, shadcn w `src/components/ui`, Supabase. Bez migracji: `habits.pinned`, `setHabitPinned`, `setHabitCheck`, `currentStreak` (`habits/model.ts`), tabele powiadomień i `feedback` już są.
- `loadSidebar` czyta dziś odhaczenia tylko od początku miesiąca; seria wymaga dłuższego zakresu (tylko dla przypiętych nawyków; wzór: `search/actions.ts`, 366 dni).
- Testy wg zasady z 10.12: stare testy wyglądu ekranów (`*.test.tsx`) usuwamy zamiast przepisywać; nowe tylko na zachowania (np. odhaczenie z paska i Cofnij, nawyk spoza planu nie da się odhaczyć, szybkie dodawanie nie zmienia trasy, pusty Ctrl K pokazuje dzisiejsze dane, Ponów powtarza akcję, Odśwież na 500 przy kolejnym błędzie zwiększa licznik prób). Logika (`*.test.ts`) i e2e zostają; e2e poprawiamy tylko w selektorach (m.in. przypięte nawyki, Ctrl K, szybkie dodawanie poza Dziś).
- Kod płaski, teksty i komentarze po polsku, `AS` w SQL.

## Podejścia

1. **Jedna gałąź, jeden PR (wybrane przez Mejsona).** Spec, plan, wykonawca i recenzent na zadanie, przegląd całej gałęzi. Jedna runda sprawdzenia.
2. Trzy PR (B1 pasek + powiadomienia + pomoc, B2 szybkie dodawanie + Ctrl K, B3 komunikaty + 500). Wcześniejszy efekt, trzy rundy CI. Odrzucone przez Mejsona.

## Decyzje Mejsona (11.12)

- Przypięte nawyki w pełni jak w makiecie (miejsce, licznik, seria z płomieniem, odhaczanie z paska z Cofnij, pusty stan).
- Szybkie dodawanie jako okno nad każdym ekranem.
- Ctrl K w pełni wg makiety (dzisiejsze dane przy pustym polu, zakresy, skróty B i R).
- Offline bez kolejki, prawdziwy tekst.
- Jeden PR.
- Skróty Ctrl ⇧ B / Ctrl ⇧ R dopiero w Electronie; w webie tylko akcje w Ctrl K.

## Decyzje Claude (do „Do decyzji”, z kosztem pomyłki)

- Grupy paska bez zmian (Ulubione, strony w Modułach) — koszt: mała zmiana.
- 500 bez „Status usług” i bez stanu „Usługi wróciły”, za to `global-error.tsx` i prawdziwy tekst alertu — koszt: dodanie karty i punktu sprawdzania serwera, gdy będzie potrzebny.
- Wpis powiadomienia dalej przechodzi pod `url` — koszt: usunięcie jednej linii.
- Toasty 6 s zamiast 4 s — koszt: jedna stała.
- „Co nowego” z prawdziwych zmian, „Pierwsze kroki” liczone — koszt: brak.

## Dla wykonawcy

Kolejność zadań, podział plików, sposób ładowania danych (akcje przy otwarciu kontra loader powłoki), nazwy akcji i komponentów, które testy wyglądu usunąć — w planie (`docs/superpowers/plans/2026-12-11-dzis-czesc-b.md`).
