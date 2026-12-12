# Sport — zachowania ze skryptów makiet (stan kanwy 12.12)

Część 1 opisuje nowości, część 2 to spis z 9.12 (porzucony Sport A). **Gdzie się różnią, obowiązuje część 1**, a nad obiema stoi `2026-12-12-sport-design.md`. Źródło ostateczne: skrypt `Component` w danej makiecie.

# Część 1. Zmiany i nowe ekrany

## Główny ekran (`CMSport`)
- **Słowo:** „niezrobiony / Niezrobione” wszędzie zamiast „pominięty”; sam przycisk przy planie nazywa się „Pomiń”.
- **Masthead:** `:: 01 · Sport · listopad 2026 · tydz. 47`, `Sport / 16–22.11`, podtytuł miesiąca; pigułka „Plan tygodnia pokrywa cel” (zielona) albo „Planowi brakuje 1 km” (żółta); „Statystyki biegu”, „Plan w Kalendarzu →”.
- **Odczyt 6 liczb:** Bieg · tydz. i Treningi · tydz. (pasek zrobione / w planie, `w planie 24 km z 25`), Bieg w miesiącu, Objętość siłowni, Treningi zrobione (`niezrobione: 1`), Rekordy. Znaczek zmiany (trójkąt) stoi obok wyniku, dymek po najechaniu lub fokusie: tytuł i zdanie. Liczby animują się po zmianie (650 ms).
- **Cel tygodnia:** tytuł `Zostało 25 km i 4 treningi` albo `Cel tygodnia osiągnięty`; `Następny: Push · czw. 19.11 · za 2 dni · teraz trwa Bieg 10 km` albo `Do końca tygodnia nic więcej w planie.` Siedem kolumn: dziś z numerem w czarnym zaokrąglonym kwadracie, minione przygaszone, puste „odpoczynek” / „wolne”. Kafelek: ikona, nazwa, podpis (`14 km`, `13 serii`), stan ✓ / TRWA / PLAN / ×; niezrobiony ma szarą belkę, czytelny tekst i czerwony ×.
- **Dymek kafelka** (trwa i plan): nazwa, `wt. 17.11 · trwa`; trwa → „Oznacz jako zrobiony” (okno wyniku), „Niezrobione” (okno niżej); plan → „Przenieś na inny dzień”, przy siłowni „Edytuj plan treningu”, „Pomiń” (toast z „Cofnij”).
- **Okno niezrobionego:** `Bieg 10 km — niezrobiony?`, `wt. 17.11 · trwa`; „Zostaw jako niezrobiony” („Zostanie w historii i w statystykach jako niezrobiony.”) z powodami: Brak czasu, Zmęczenie, Kontuzja, Pogoda, Coś wypadło (opcjonalnie, drugi klik odznacza); „Przenieś na inny dzień” (domyślnie), dni z kropką = bez innego treningu, pod spodem „Ten dzień jest wolny od treningów.” / „Tego dnia masz już inny trening.”; domyślnie pierwszy wolny dzień. Przycisk `Przenieś na śr. 18.11` / `Zostaw jako niezrobiony`. Wariant tylko z przeniesieniem: `Przenieś „Push”`. Toasty: `„X” niezrobiony · zmęczenie`, `„X” przeniesiony na …`, oba z „Cofnij”.
- **Luka do celu:** żółty pasek `Do celu brakuje 1 km. Wydłuż „Długi bieg” w sob do 15 km.` + „Wydłuż do 15 km”; zielony `Plan na resztę tygodnia pokrywa cel.`; Twój sport: „Zaplanuj sesję”.
- **Czas wg sportu (03):** pasek skumulowany + tabela (czas, procent), „Średnio na tydzień”, „Najwięcej”; po prawej słupki 8 tygodni podzielone na sporty, bieżący tydzień „trwa” / „ten tydz.”. Kolory stonowane (mapa `MUTE` w skrypcie); pełne tylko na ikonach i kafelkach. Zastępuje kołowy wykres i wykres tempa.
- **Karta „Teraz”:** trzeci przycisk „Oznacz jako niezrobiony” (czerwony, pełna szerokość).
- **Rekordy:** bieg → statystyki biegu, siłownia → szczegóły ćwiczenia.
- **Nowy bieg:** zamiast zdania „szybciej o 7 s niż średnio” znaczek przy tempie z dymkiem.

## Bieg / statystyki (`CMRunStats`)
- Odczyt: Km · tydz., Km · miesiąc, Śr. tempo (`z 5 biegów` / `z 4 spokojnych`), Najdłuższy, Biegi (`5 zrobionych · 1 trwa`), Najszybsze tempo. Podpisy w jednej linii, karty nie zmieniają rozmiaru przy przełączaniu.
- 02 Kilometry tygodniowo: 8 słupków, linia celu, bieżący `0 + 24`. 03 Tempo: oś odwrócona, linia średniej, najszybszy wyróżniony, „Wszystkie / Spokojne” z animacją przejścia 0,5 s; przełącznik zmienia też średnią i podpis. 04 Biegi: tabela miesiąca, trwający podświetlony, „rekord”.
- Prawa kolumna: 05 Następny bieg (z luką do celu i „Wydłuż do …”, „W kalendarzu →”), 06 Rekordy (najdłuższy, najszybsze tempo, najwięcej w tygodniu, najszybsze 10 km), 07 Rodzaje biegów (km, paski).

## Wpis siłowni (`CMGymLog`)
- `Push / 17.11`, „Zacznij od szablonu” (szablony użytkownika + Pusty). Odczyt: Objętość (pasek i `27% ost.`; znaczek dopiero po przekroczeniu poprzedniej), Serie wpisane `3/13`, Ćwiczenia `0/4`, Czas.
- Dane treningu: data, start, czas trwania. Ćwiczenie: numer, partia · sprzęt · plan, „nowy rekord”, `3/4`, menu (Przesuń wyżej, Historia i rekordy, Usuń z treningu z „Cofnij”), notatka, tabela serii. Litera serii zmienia typ 1 → R → D → F; „Poprzednio” kopiuje serię; wartości z poprzedniego treningu jako podpowiedzi w polach.
- Prawa kolumna: postęp ćwiczeń, objętość 6 ostatnich, skróty. „Dodaj ćwiczenie”: wielokrotny wybór, filtr partii, „Utwórz „…””.
- „Zapisać trening?”: liczby, nowy rekord, puste serie nie zostaną zapisane, trudność 1–10, notatka, przełącznik szablonu; „Wróć do edycji”, „Zapisz trening” → podsumowanie.

## Podsumowanie (`CMGymSummary`)
- Odczyt 5 liczb; 02 Ćwiczenia z chipami serii (rozgrzewka przerywana, rekord zielony, drop set bursztynowy) i rozwijanym szczegółem; 03 Objętość wg ćwiczenia, dziś i poprzednio; 04 Rekordy z przyrostem, 05 Notatka, 06 W Kalendarzu, 07 Następny. Menu: Zapisz jako szablon, Duplikuj, Usuń trening. „Edytuj”, „Zapisz kolejny trening”.

## Szczegóły ćwiczenia (`CMExerciseDetail`)
- Odczyt 4 liczb ze znaczkami do poprzedniego treningu; 02 Wykres: miara (Szac. 1RM / Najcięższa seria / Objętość) i zakres (3 mies. / 6 mies. / Wszystko), dymek punktu, najlepszy wyróżniony; 03 Historia: 5 wierszy, rozwijane, „Pokaż wszystkie (12)”; 04 Następny trening z celem, 05 Rekordy, 06 Wzór 1RM. Górny pasek: „Z masą ciała”, „Zmień nazwę”.

## Szablony (`CMWorkoutTemplates`)
- Lista: odczyt 4 liczb, plan tygodnia 7 kolumn, tabela z zakładkami (Wszystkie / Z dniem / Bez dnia) i szukaniem po nazwie i ćwiczeniu; „Edytuj”, „Zapisz trening”, menu z „Duplikuj” i „Usuń szablon” („Cofnij”). Edycja: odczyt, nazwa i dni, tabela ćwiczeń (serie ±, powtórzenia, przerwa, kolejność), biblioteka z „Dodaj własne” po Enterze.

## Pasek boczny
- „+” przy „Przypięte nawyki”: lista nawyków z ptaszkami, klik przypina lub odpina, Esc i klik obok zamykają. Bez nawyków: pozycja „+ Dodaj pierwszy nawyk”.

# Część 2. Spis z 9.12

Spisane ze skryptu `docs/design/mockups/CMSport.dc.html` (znaczniki: wiersze 651–1166, skrypt: 1167–1781). Spec: `2026-12-09-sport-gotowe-komponenty.md`. Rozbieżności rozstrzyga spec (sekcja „Decyzje Claude”). Dane makiety: dziś 17.11.2026, tydzień 16–22 lis, waga 72 kg. Kolory sportów są te same w tabeli, kalendarzu i donucie.

## 1. Pasek górny i nagłówek
- Okruszki „rhytm / **Sport**”. Przyciski: „Szukaj treningów” `Ctrl K`, „Szablony” (→ szablony), główny „Dodaj trening ▾”.
- H1 „Sport”, podtytuł `Listopad: 42,4 km biegu · 4 treningi na siłowni · 2 inne sporty` (tylko zrobione).
- Po prawej plakietka „Plan tygodnia pokrywa cel” i link-przycisk „Plan w Kalendarzu →”.

## 2. Menu „Dodaj trening” (DropdownMenu, 320 px)
- Etykieta „Zapisz trening”: „Bieg” / „dystans, czas, tempo” → okno biegu; „Siłownia, pusty trening” / „ćwiczenia i serie dodasz w trakcie” → wpis treningu; „Inny sport” / „tenis, rower, joga, pole dance…” → okno innego sportu. Kafelek ikony w kolorze sportu.
- Separator, etykieta „Z szablonu siłowni”, chipy szablonów (→ wpis z szablonu).
- Separator, „Zaplanuj trening” / „dzień i godzina, trafi do Kalendarza”, klawisz `P` → okno planu.

## 3. Karta „Cel tygodnia”
- Tag „CEL TYGODNIA” + „16–22 lis”.
- Tytuł: trwa trening → „Teraz biegniesz 10 km”; inaczej „Bieg zapisany, cel coraz bliżej”; Twój sport → „Jedna sesja do celu tygodnia”.
- Opis: trwa → `Do końca tygodnia zostało 5 dni. Plan pokrywa cel: jeszcze {km w planie} km biegu i {n w planie} treningi.`; inaczej `Zostało {cel−km} km do celu — wystarczy niedzielny długi bieg.`
- Pasek: „Bieg”, `0 / 25 km` (licznik), zielone `z planem 24 km`, opcjonalny `Badge` „brakuje X km”, po prawej `Treningi: 0 / 4 · 4 w planie`. Segmenty: zrobione = min(100, d/g); w planie (kreskowane) = min(100−zrob., p/g); pomarańczowy kreskowany koniec, gdy `brak = g−d−p > 0` (szerokość brak/g, dymek jak plakietka). Zrobione = biegi zrobione; w planie = planowane + trwające. aria: `Bieg: 0 z 25 km, w planie 24 km`.
- Słupki dzienne (7, wysokość = suma/max·1,1·92 px): dół zrobiony (pełny), góra planowana (kreskowana), etykieta „10 km”; dziś czerwony obrys i etykieta. Treningi bez km (siłownia, inne sporty) → kropki 10 px: pełne zrobione, puste z obwódką w kolorze sportu planowane; dymek = nazwa.
- Kolumny dni: „**pon.** 16” (dziś na czerwono), przyciski treningów: ikona (plan: pusta z obwódką), nazwa, podpis (bieg „14 km”, siłownia „13 serii”, inny sport km albo nazwa sportu). Trwający: czerwona nazwa. Klik trwającego → „Zapisz wynik”; pozostałe → toast `„Push” · czw. 19.11`.

## 4. Karty liczb (Number Ticker + Badge zmiany + podpis)
1. „Bieg w listopadzie” `42,4 km`, ▲ 6,1 km, `październik: 36,3 km`.
2. „Objętość siłowni” `19 260 kg`, ▲ 4%, `4 treningi · 47 serii`.
3. „Treningi zrobione” 11, ▲ 2, `pominięte: 1`.
4. „Rekordy” 3, żółte „nowe” (albo „—”), „najlepszy miesiąc od sierpnia”.

## 5. Wykresy
- „Czas wg sportu” (podpis „listopad”): donut z przerwą 2 px, w środku suma godzin (1 miejsce po przecinku) + „godzin”; legenda malejąco: kropka, nazwa, `X h MM min`, procent. Źródło: zrobione.
- „Tempo biegu” („min/km · wyżej = szybciej”): Wszystkie / Spokojne (Spokojne = bez interwałów). Oś Y odwrócona (5:00 u góry … 6:30 na dole), oś X dni miesiąca (1, 8, 15, 22, 30 lis). Linia + gradient, punkty z etykietą tempa, najszybszy wyróżniony na żółto; dymek `Długi bieg · 15.11 · 5:51 /km`.

## 6. Prawa kolumna
- „Teraz” (pulsująca kropka, `Badge` „trwa · do 17:00”): „Bieg 10 km”, `16:00–17:00 · plan 10 km w tempie 5:30`, `Progress`, `20 min za Tobą` / `40 min zostało`; „Zapisz wynik” (główny) → okno wyniku; „Oznacz jako zrobiony” → to samo okno w trybie „Oznacz…” (tytuł i przycisk „Oznacz jako zrobiony”). Po zapisie karta „Dziś zrobione” + „zapisano”: `10,0 km · 5:30 /km · 55:00 · trudność X/10`.
- „Następny trening” (gdy nic nie trwa i nic dziś nie zrobione, a jest plan): szara plakietka `czw. 19.11`, nazwa, meta, „Zmień termin” i „Pomiń” (ghost).
- „Nadchodzące” (licznik, link „Plan tygodnia”): planowane rosnąco, pierwsza z żółtym tłem; dzień (cyfra + skrót), ikona, nazwa, meta (bieg `Bieg · plan 14 km`, siłownia `Siłownia · szablon Push · 13 serii`, inny sport `Rower · 25 km` / `· 19:00–20:00`). Przyciski-ikony 55% → 100% po najechaniu. „Pomiń” → toast `Pominięto „X” · sob. 21.11` z „Cofnij”. Pusto: „Nic więcej w tym tygodniu. Zaplanuj trening z menu „Dodaj trening”.”
- „Rekordy” („listopad”): pucharek, wartość (siłownia → szczegóły ćwiczenia), podpis, data `15.11`, np. `12 km · najdłuższy bieg` / `Długi bieg · bieg`, `72,5 kg × 5 · wyciskanie` / `Push · siłownia`, `5:18 /km · najszybsze tempo`.

## 7. Tabela „Treningi”
- Zakładki z liczbą (bez planowanych): Wszystkie, Bieg, Siłownia, Inne sporty; zmiana czyści zaznaczenie. Szukaj („Szukaj…”) po nazwie i notatce.
- Popover „Filtry” (link „Wyczyść”, gdy coś aktywne): „Stan” chipy Zrobione / Pominięte / Trwa z liczbami w zakładce (Zrobione obejmuje Trwa); „Wysiłek co najmniej” Dowolny / 5+ / 7+ / 9+; `Switch` „Tylko z rekordem”, „Tylko z notatką”; stopka `N treningów` + „Pokaż” (zamyka). Aktywny przycisk zielony z liczbą filtrów. „Wyczyść” resetuje filtry, szukanie i zakładkę.
- „Sortuj” („Sortuj według”): Data, Dystans, Czas trwania, Wysiłek, Nazwa; kierunek: Data „Najstarsze / Najnowsze”, Nazwa „A → Z / Z → A”, reszta „Rosnąco / Malejąco”; wybór ustawia malejąco (Nazwa A→Z); remis → data malejąco. Etykieta „Sortuj” albo „Sortuj: dystans”, poza domyślnym styl „on”.
- Lista / Kalendarz (`ToggleGroup`).
- Kolumny: ☐, Trening, Data, Wynik, Czas (do prawej), Wysiłek, Stan, akcje. Wiersz: ikona sportu, nazwa + żółte „rekord”, pod nazwą notatka z wielokropkiem; data `pt. 06.11`; Wynik: bieg `12,0 km · 5:51 /km` (trwający `plan 10 km`), siłownia `13 serii · 4 322,5 kg`, inny `≈ 655 kcal` / „—”; Czas `1:10:12` / „—”; Wysiłek pasek 56 px o szer. w·10% (≥8 pomarańczowo-czerwony, ≥6 bursztynowy, niżej zielony) + `7/10` / „—”; Stan „Zrobiony” / „Trwa, do 17:00” (puls, zielony pasek po lewej wiersza) / „Pominięty” (czerwony).
- Akcje (60% → 100%): „Otwórz” (siłownia → podsumowanie, bieg → okno biegu, inny → okno sportu), „Usuń” → toast `Usunięto „X”` z „Cofnij”. Klik w wiersz nic nie robi.
- Zaznaczanie: checkbox nagłówka trójstanowy (widoczne); pasek `N zaznaczony/zaznaczone`, „Odznacz”, czerwone „Usuń zaznaczone” → `Usunięto N treningi` z „Cofnij”.
- Szerokości kolumn: domyślnie [40, 314, 118, 172, 86, 134, 162, 100], minima [40, 170, 90, 110, 70, 100, 110, 100], max 600; przeciąganie krawędzi, dwuklik = domyślna, ←/→ o 10 px; `table-layout: fixed`.
- Stopka: `N treningów w historii · listopad 2026`, „Przywróć szerokości kolumn” (gdy zmienione), „Przeciągnij krawędź nagłówka, żeby zmienić szerokość kolumny.”
- Pusto: „Brak treningów dla tych filtrów” / „Zmień rodzaj, wyszukiwanie albo filtry.” / „Wyczyść filtry”. Odmiana: 1 trening, 2–4 treningi (bez 12–14), 5+ treningów.

## 8. Widok Kalendarz
- Kolumny pon.–niedz. + „Tydzień” (128 px), 6 tygodni; dni spoza miesiąca wyszarzone i bez wpisów; dziś w czarnym kółku. Źródło: zakładka + szukanie (bez filtrów z popovera), z planami.
- Chipy: zrobiony wypełniony kolorem sportu; planowany białe tło + przerywana ramka; pominięty szary, przerywany, przekreślony; trwający zielony pierścień.
- „Tydzień”: `tydz. 44`, km zrobionych biegów (`X,X km`, przyszły „—”), pasek zrobione pełne + plan kreskowany względem celu (ukryty dla przyszłych), podpis „nic w planie” / `n zrob. · m w planie` / `n treningi` / `m w planie` / „bez treningów”; bieżący podświetlony, przyszłe wyszarzone.
- Legenda: zrobiony / zaplanowany / pominięty + „Kolumna „Tydzień” sumuje kilometry biegu.”
- Klik chipu → popover (300 px; pon.–pt. w prawo, sob.–niedz. w lewo; od 4. tygodnia do góry): X, ikona, plakietka sportu, „rekord”, tytuł, `wtorek, 17 listopada · 16:00–17:00`, plakietka stanu, fakty (bieg: Dystans/„plan …”, Tempo, Czas, Kcal; siłownia: Serie, Objętość, Czas, Szablon; inny: Czas, Kcal, Dystans, Sport), pasek wysiłku, notatka jako cytat. Akcje: zrobiony „Edytuj” (siłownia „Podsumowanie”) + „Usuń”; planowany „Zapisz wynik” (siłownia „Zacznij trening”), „Zmień termin”, „Pomiń”; trwający „Oznacz jako zrobiony” (toast `„Bieg 10 km” oznaczony jako zrobiony`) + „Zapisz wynik”; pominięty „Przywróć do planu” (toast `Przywrócono „X”`).

## 9. Okna (Dialog; Esc zamyka najpierw kalendarzyk, potem okno)
Kalendarzyk: tydzień od poniedziałku (wg profilu), dziś z obrysem.

**„Nowy bieg”** — „Wpisz bieg po fakcie. Tempo i kcal policzymy z dystansu i czasu.”
- „Rodzaj biegu”: Spokojny (dom.), Długi, Interwały, Tempo, Zawody.
- Data `wt. 17.11` (skróty „Dziś”, „Wczoraj”), Start `07:30`, Dystans `km`, Czas (placeholder „g:mm:ss”).
- Błędy (najpierw czas): „Czas wpisz jako mm:ss albo g:mm:ss, np. 45:52.”, „Dystans musi być między 0,1 a 100 km.”
- Wyliczenia: Tempo `m:ss /km` + `szybciej o X s niż średnio` (zielony) / `wolniej o X s niż średnio` / `jak średnio` / `wpisz dystans i czas`; Kcal `≈ …` „z wagi 72 kg” (nasz wzór kcal z `model`); „Tydzień po zapisie” `X / 25 km` + pasek.
- „Trudność · {wybierz | lekko 1–3 | umiarkowanie 4–6 | ciężko 7–8 | maksymalnie 9–10}”: 10 przycisków, dom. 5; kolor 1–4 zielony, 5–7 bursztynowy, 8–10 pomarańczowy.
- „Notatka opcjonalnie” („trasa, pogoda, samopoczucie”). `Switch` „Pokaż w kalendarzu jako blok”: wł. `blok „Bieg 8 km” · 07:30–08:16`, wył. „bieg zostanie tylko w Sporcie”.
- Pusty czas → stopka „Bez czasu bieg zapisze się jako zaplanowany.” i przycisk „Zaplanuj bieg”; inaczej „Zapisz bieg”. „Anuluj”. Toast `Zapisano bieg 8 km · 5:44 /km` / `Zaplanowano bieg 8 km` z „Cofnij”.

**„Inny sport”** (szersze) — „Wszystko poza biegiem i siłownią: tenis, rower, joga, pole dance…”
- „Szukaj: tenis, rower, pole dance…”; siatka 4 kolumn z kropką koloru (nasze rodzaje + własne); „+ Własny sport” / `+ Dodaj „{q}”`; pusto: `Nie ma takiego sportu. Dodaj go przyciskiem „+ …”.`
- `Kolor „Tenis”`: 6 kółek + „w kalendarzu i na liście”.
- Status Zrobione / Zaplanowane, Data, Start, „Czas trwania” / „Planowany czas” (g:mm albo minuty); dla sportów z dystansem Dystans + „Śr. prędkość” `X,X km/h`.
- Kcal `≈ …` „MET × waga × czas”; „W tym tygodniu” `N inne sporty` / „po zapisie, w tym tygodniu”.
- Trudność tylko przy Zrobione („· 1 = bardzo lekko, 10 = maks”, dom. 6). Notatka (tenis „z kim, wynik, co poprawić”, reszta „jak poszło, co poprawić”). `Switch` „Pokaż w kalendarzu głównym jako blok” / `kategoria Sport · 18:00, 75 min`.
- „Anuluj”, „Zapisz trening” / „Zaplanuj”. Toast `Zapisano „Tenis” · pt. 13.11` / `Zaplanowano „…”`.

**„Zaplanuj trening”** — „Trening pojawi się w kalendarzu sportu i, jeśli chcesz, w kalendarzu głównym.”
- „Rodzaj treningu”: Siłownia / Bieg / Inny sport (zmiana ustawia Do: siłownia +55 min, inny +60 min, bieg wyliczony).
- Siłownia „Szablon”: karty radio Pusty „bez ćwiczeń” + szablony `5 ćw. · ~55 min`; wybór ustawia Do = Od + długość.
- Bieg: chipy Spokojny / Tempowy / Interwały / Długi, Dystans `km`, „Tempo docelowe” `5:45` /km, „Szacowany czas” = ceil(km·tempo/60/5)·5 min („50 min”, „1 h 5 min”) ustawia Do; błędy dystansu i „Tempo wpisz jako m:ss, np. 5:45.”
- Inny sport: chipy sportów + „Brakuje sportu? Dodasz go w „Dodaj trening → Inny sport”.”
- „Dzień”: Dziś / Jutro (dom.) / Inny dzień + przycisk daty (bez dni przeszłych).
- Od / Do (zmiana Od przesuwa Do), „Długość” 45/60/75/90 min, błąd „Koniec musi być po początku.”, poprawnie `Czas trwania: 55 min`.
- Kolizja z Kalendarzem: `Alert` „W Kalendarzu o tej porze jest już „{blok}” ({od}–{do}). Możesz zapisać mimo to.”
- `Switch` „Pokaż w kalendarzu głównym jako blok” / „kategoria Sport · przesuniesz go też z Kalendarza”. Notka „Zaplanowany trening rozpoczniesz w jego dniu. Licznik czasu ruszy dopiero wtedy.”
- Stopka: „Anuluj”, „Wpisz trening teraz” (tylko Dziś + siłownia), „Zaplanuj”. Toasty: `Zaplanowano „Push” · śr. 18.11 · 17:30–18:25` (Pusty → „Siłownia”), `Zaplanowano „Bieg spokojny” · 8 km · śr. 18.11 · 17:30` (nazwy Bieg spokojny / Bieg tempowy / Interwały / Długi bieg), inny `… · od–do`.

**„Zmień termin treningu”** — opis `Push · zaplanowany na czw. 19.11 · 16:00–17:00`; bez wyboru rodzaju; dom. Inny dzień z bieżącym terminem; po lewej czerwony ghost „Usuń trening” (toast `Usunięto zaplanowany „Push” · czw. 19.11` z „Cofnij”); „Zapisz zmiany” → `Przeniesiono „Push” na … · 16:00` z „Cofnij”.

**„Zapisz wynik: Bieg 10 km”** — podtytuł `wt. 17.11 · 16:00–17:00 · plan: 10 km w tempie 5:30`
- `Alert`: przed edycją „Wpisaliśmy wartości z planu. Zmień to, co było inaczej — tempo przeliczy się samo.”, po edycji „Tempo i kcal liczymy z Twoich wartości.”
- Tabela Plan / Wynik: Dystans (pole km), Czas (pole), Tempo wyliczone + `Badge` względem planu: „jak w planie” (żółty), „szybciej o X s” (zielony), „wolniej o X s” (czerwony). Błędy jak w „Nowy bieg” (przykład czasu „57:20”).
- Chipy „Zgodnie z planem” (wartości planu), „Skróciłem trasę” (dystans −20%, czas proporcjonalnie).
- „Jak było? · wybierz”: trudność 1–10, dom. pusta. „Samopoczucie”: Świetnie / Dobrze / Ciężko / Coś bolało (przełączane; ukryte bez kolumny `feeling`).
- „Notatka po biegu” (`Textarea`, „trasa, pogoda, co poszło dobrze, co poprawić”).
- Stopka `≈ 742 kcal · tydzień: 10 / 25 km`, „Anuluj”, „Zapisz wynik” (tryb „Oznacz…”: „Oznacz jako zrobiony”). Toast `Zapisano bieg · 10 km · 5:30 /km` / `Zrobione: Bieg 10 km · …` z „Cofnij”.

## 10. Warianty
- **Twój sport** (makieta: Pole dance): tylko wpisy wybranych sportów; cel `Pole dance 0 / 2 sesje`, „z planem 1 z 2”, „brakuje 1 sesji”; słupek `1 sesja`, bez kropek; opis karty z najbliższą sesją; karta „Twój sport: Pole dance” z linkiem „Zmień w Ustawieniach → Twój sport”, 3 kafelki i notką „Bieg i siłownia są ukryte, bo nie zaznaczono ich w „Twój sport”. Wszystkie rodzaje treningów nadal są w filtrze tabeli.”; „Następny trening” zamiast „Teraz”; zakładki tylko wybranych sportów; kolumna tygodnia `N ses.`; podtytuł `Twój sport: Pole dance · listopad · 3 sesje`. (KPI i kafelki wg specu, pkt 8.)
- **Nowe konto:** podtytuł „Jeszcze bez treningów”; `Empty`: trzy ikony, „Zacznij od pierwszego treningu”, „Zapisz bieg, trening na siłowni albo inny sport. Statystyki, rekordy i kalendarz sportu pojawią się po pierwszym wpisie.”, przyciski „Zapisz trening na siłowni” (główny), „Zapisz bieg”, „Inny sport”, link „albo najpierw przygotuj szablony treningów”; karty „Treningi i szablony” („Serie, ciężary i przerwy z licznikiem. Ulubiony plan zapiszesz jako szablon.”), „Biegi i cel tygodnia” („Dystans, czas i tempo. Ustawisz cel kilometrów, a pasek pokaże, ile zostało.”), „Rekordy” („Szacowany 1RM i najlepsze czasy liczą się same. Nowy rekord dostanie plakietkę.”) ze szkieletami; karta „Ustaw cele tygodnia” („Ile km biegu i ile treningów chcesz robić? Możesz to zmienić w Ustawieniach → Twój sport.”, plakietki z celami, „Zmień cele” → Ustawienia).

## 11. Animacje i reszta
- Wejście kart z dołu (opóźnienia: nagłówek 0, cel 60, Teraz 100, Nadchodzące 140, Rekordy 180, KPI 120+40·i, donut 280, tempo 320, tabela 360 ms); słupki rosną 0,8 s (150+60·i ms); paski celu 0,8 s; liczniki 650 ms; linia tempa rysuje się 1,4 s.
- Puls przy „Teraz” i wierszu trwającym; chipy kalendarza unoszą się o 1 px po najechaniu.
- `prefers-reduced-motion` wyłącza animacje. Widoczne focus-ringi. Poniżej 1100 px jedna kolumna, KPI po 2.
