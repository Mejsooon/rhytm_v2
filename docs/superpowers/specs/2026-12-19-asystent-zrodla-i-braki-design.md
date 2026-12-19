# Asystent: sam dobiera źródła i uzupełnia braki (19.12)

Poprawka po pierwszym dniu używania, przed etapem 3. Uwagi Mejsona: denerwuje wskazywanie źródeł przez „@”, skoro dostęp jest w Ustawieniach; gdy asystent zauważa braki, ma od razu pytać, czy i co dopisać.

## Decyzje Mejsona (19.12)

1. Asystent korzysta ze wszystkiego, na co pozwalają Ustawienia. Zastępuje to decyzję 1 ze specu wdrożenia („dane tylko z dołączonych źródeł”).
2. Braki uzupełnia się na **karcie z polami**: „Zapisz (N)”, „Nie teraz”, całość cofa jeden klik, kliknięcia nie zużywają pytań.
3. Braki: terminy w Projektach, niepotwierdzone bloki, nieodhaczone nawyki, brakujące noce snu.

## Część 1: dobór źródeł

| Sposób | Plus | Minus |
|---|---|---|
| **A. Kod po słowach, a gdy nie wie, jedno krótkie pytanie do modelu bez danych (wybrany)** | do dostawcy trafia tylko to, co potrzebne, tak jak mówi zgoda; pełne szczegóły | czasem ok. 0,7 s dłużej, ułamek grosza |
| B. Zawsze wszystkie źródła | najprościej | dane o zdrowiu i pieniądzach przy każdym pytaniu, po kilka linijek z każdego |
| C. Model doczytuje w trakcie | najswobodniej | kilka zapytań na pytanie, wolniej |

- Kolejność: przypięte przez „@” → słowa w pytaniu („w kalendarzu”, „bieg”, „wydatki”) → źródła poprzedniej odpowiedzi przy dopytaniu → krótkie pytanie do Haiku, które źródła są potrzebne. Najwyżej 4, przy głębokiej analizie 6. Awaria doboru: Kalendarz i Projekty oraz poprzednie.
- Do doboru idzie tylko pytanie, poprzednie pytanie użytkownika i nazwy źródeł. Te same warunki: Unia, bez przechowywania.
- Zawsze tylko źródła dozwolone w Ustawieniach. Działania z etapu 2 biorą rzeczy z dobranych źródeł.
- **„@” zostaje** jako przypięcie: „zawsze uwzględnij”. Bez przypięcia pole pokazuje „Dane dobiorę sam” (bez form męskich: „Dane: dobierane automatycznie”). Pod odpowiedzią dalej widać, czego użyto.
- Asystent nie prosi już o dodanie źródła przez „@”. Gdy moduł jest wyłączony, mówi to i daje link do Ustawień.
- **Przesunięcia:** do faktów Kalendarza dochodzi, które bloki były najczęściej przekładane w ostatnich 30 dniach (aplikacja już to liczy), a do Projektów zadania po terminie i bez terminu.

## Część 2: karta „Uzupełnij”

- Kod liczy braki z dobranych źródeł i podaje je modelowi jako fakty. Gdy odpowiedź powołuje się na brak, **kod** dokłada kartę; model nie decyduje o jej treści. Jedna karta na odpowiedź, do 10 wierszy; nie razem z kartą zmiany.

| Brak | Wiersz | Pole |
|---|---|---|
| Zadania i projekty w toku bez terminu albo po terminie | nazwa, projekt, obecny termin | data, „zostaw” |
| Minione bloki bez decyzji (7 dni) | nazwa, dzień, godziny | zrobione / częściowo / niezrobione |
| Nawyki zaplanowane na dziś i wczoraj, nieodhaczone | nazwa, dzień | odhacz |
| Noce bez wpisu (7 ostatnich) | noc | zaśnięcie i pobudka |

- Puste wiersze zostają bez zmian. „Zapisz (N)” wykonuje wszystko istniejącymi akcjami, z tym samym stanem karty, „Cofnij”, „Ostatnimi zmianami” i sprawdzaniem późniejszych zmian co w etapie 2.
- „Nie teraz”: ten sam rodzaj braków nie wraca w tej rozmowie.
- Karta wymaga zgody na zmiany w danym module. Bez zgody asystent tylko mówi o braku i daje link do Ustawień.
- Nawyk z dzisiaj jest „jeszcze nieodhaczony”, nie „zaniedbany”. Przy śnie i zdrowiu bez ocen.

Bez migracji: karta mieści się w `assistant_changes` jako propozycja.

## Plan

1. `feat/assistant-auto-sources`: dobór źródeł, fakty o przesunięciach i terminach, pole wiadomości, instrukcja; test doboru na ok. 40 pytaniach.
2. `feat/assistant-fill-gaps`: braki, karta, zapis i cofanie, e2e. Zrzuty do obejrzenia przez Mejsona **przed** scaleniem, bo karty nie ma na makietach.

Testy płatne: do 0,20 $ razem.

## Do decyzji

| # | Decyzja Claude | Koszt pomyłki |
|---|---|---|
| 1 | Asystent wysyła tylko dobrane źródła, nie wszystkie | mały: czasem trzeba dopowiedzieć |
| 2 | Karta pojawia się przy pytaniu, którego brak dotyczy, nie przy każdym | mały |
