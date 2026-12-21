# Asystent, etap 6: ułożone plany (projekt, 21.12)

**Stan:** czeka na zatwierdzenie przez Mejsona. Makiety: `CMChatPlanWeek`, `CMChatPlanTraining`, `CMChatPlanMenu` i menu „Ułóż plan” w `CMChat`.

## Po co

Jedno kliknięcie ma dać cały tydzień albo cztery tygodnie treningu, które mieszczą się w prawdziwym kalendarzu. Osoba odznacza, czego nie chce, zamienia termin i zapisuje całość jednym przyciskiem. Cofa też jednym.

**Porażka:** plan nachodzi na coś, co już jest; bieganie rośnie za szybko; plan powstaje mimo bólu; coś zapisuje się bez kliknięcia; cofnięcie zostawia resztki.

## Decyzje Mejsona (21.12)

1. Siłownia dostaje terminy **i ciężary**.
2. Limit zużywa nowy szkic. Poprawka na te same dni w tej samej rozmowie nie zużywa planu, jadłospis na 1–2 dni też nie.
3. ⇄ daje inny wolny termin, który znajduje aplikacja. W jadłospisie, jak na makiecie, daje inną kolację.
4. Próba na prawdziwym modelu: do 3 USD, na wymyślonym koncie.

## Sposoby

| Sposób | Plus | Minus |
|---|---|---|
| **A. Dwa nowe narzędzia agenta i karta na wzór jadłospisu (wybrany)** | zapis, kolizje i „Cofnij” już działają; „ułóż mi tydzień” działa też zwykłym zdaniem i w dymku „Zapytaj” | zapis kilkunastu pozycji idzie po kolei i trwa kilka–kilkanaście sekund |
| B. Osobny tryb z własnym zapytaniem do modelu | można go osobno stroić | drugi mechanizm obok agenta, poprawki w rozmowie trzeba pisać od nowa |
| C. Układa sam kod, bez modelu | za darmo | nie rozumie, co ważniejsze i dlaczego |

## Co widać

**„Ułóż plan”** w polu wiadomości, obok „Dane”. Menu: „Zostało 5 z 8 w tym miesiącu” i trzy pozycje: Tydzień, Trening, Jadłospis. Każda zaczyna nową rozmowę z podpiętymi danymi i gotową prośbą. Po wykorzystaniu limitu pozycje są wyszarzone, a u góry stoi „Limit na ten miesiąc wykorzystany, od nowa …”. Gdy zmiany w module są wyłączone, pozycja mówi, że włącza się je w Ustawieniach.

**Pytanie przed planem** ma pod odpowiedzią przyciski. Kliknięcie wysyła tę odpowiedź, a można też napisać własną.
- Tydzień: co ma pierwszeństwo (najbliższe projekty i „Po równo”). Bez pytania, gdy to już powiedziane albo nie ma z czego wybierać.
- Trening: jedno pytanie o dwie rzeczy naraz, żeby wystarczyło jedno kliknięcie: „Bieganie, nic nie boli”, „Siłownia, nic nie boli”, „Coś mnie boli”.
- Jadłospis: bez pytania (decyzja z 20.12).

**Karta tygodnia:** słupki dni (jasne: to, co już jest; zielone: nowe), pod nimi pozycje pogrupowane po dniach, z krótkim powodem, godziną i ⇄. „Razem 11 h nowych bloków.”

**Karta treningu:** cztery słupki tygodni do klikania, pod nimi treningi wybranego tygodnia. Bieganie pokazuje kilometry, siłownia podniesione kilogramy, a przy samych ćwiczeniach z masą ciała liczbę serii.

Obie karty: „Nie teraz”, „Dodaj wybrane (N)”, potem „dodane: N …”, „Cofnij wszystko”, „Wróć do szkicu” i link do modułu, tak jak jadłospis.

## Czego pilnuje kod

Model wybiera i układa. Kod sprawdza i odsyła mu błędy do poprawienia, a karta powstaje dopiero bez błędów.

| | Zasady |
|---|---|
| Wspólne | żadnej kolizji z Kalendarzem, Sportem ani między nowymi pozycjami; nic w przeszłości; drugi termin też jest wolny i nie koliduje z żadną inną pozycją ani jej drugim terminem; przy zapisie wszystko sprawdza się jeszcze raz |
| Tydzień | do 7 dni i 14 bloków; przy pełnym tygodniu co najmniej jeden dzień bez nowych bloków; stałych bloków nie rusza |
| Bieganie | start od ostatnich 4 tygodni; suma tygodnia i najdłuższy bieg rosną najwyżej o 10% (przy małych dystansach o 2 km w sumie i 1 km w najdłuższym); czwarty tydzień to najwyżej 85% trzeciego; biegi, które już są w planie, liczą się do sumy |
| Bieganie bez historii | przy mniej niż 3 biegach w 4 tygodniach: do 10 km w pierwszym tygodniu i bieg do 4 km |
| Siłownia | tylko szablony tej osoby; ciężar liczy kod: tydzień 1 jak ostatnio, 2 i 3 o krok więcej, 4 to 90% pierwszego; krok 2,5 kg od 25 kg, 1 kg od 10 kg, niżej bez zmian, więc nigdy ponad 10%; ćwiczenie bez historii zostaje puste |
| Siłownia ze stałymi dniami | plan uzupełnia ciężary w dniach szablonu i nie dokłada drugiego treningu |
| Ból | „Coś mnie boli” kończy się bez planu i odesłaniem do lekarza albo fizjoterapeuty; narzędzie nie przyjmie planu bez jasnej odpowiedzi „nie boli” |
| Jadłospis | druga kolacja na każdy dzień, policzona tak samo jak pierwsza |

Bez szablonów siłowni asystent mówi o tym i proponuje, że najpierw ułoży szablon.

## Limit

- Serwer sprawdza limit, gdy asystent chce pokazać plan, i liczy plan, gdy karta się zapisała. Zatrzymana albo nieudana odpowiedź nic nie zużywa.
- Po limicie asystent mówi, od kiedy znowu można. Każda odpowiedź zużywa też zwykłe pytanie, a limit kosztu miesiąca zostaje.
- Ustawienia: znika „(wkrótce)”, dochodzi „N z M ułożonych planów”.
- **Bez migracji:** licznik i limity planów są w bazie od etapu 1.

## Technicznie

- Narzędzia `plan_week`, `plan_training` i `ask` (pytanie z przyciskami) w `simple/plans/`; `plan_meals` dostaje drugą kolację.
- Plan leży w `assistant_changes.card` obok jadłospisu, z tym samym odznaczaniem i zamianą. Zapis to zwykła lista operacji (`add_block`, `plan_run`, `plan_gym`), więc cofa ją wspólne „Cofnij”. `add_block` dostaje projekt, `plan_run` rodzaj biegu i notatkę, `plan_gym` ciężary.
- Poprawka w rozmowie: model dostaje ostatni plan jako opis, tak jak jadłospis.
- W plikach wspólnych z etapami 4 i 5 tylko małe zmiany; logika w nowych plikach.

## Testy

Zasady z tabeli, limit i poprawki, odznaczanie i zamiana, zapis i cofnięcie całości. e2e z udawanym modelem: tydzień i trening od menu do „Cofnij wszystko”. Potem próba na prawdziwym modelu do 3 USD: oba plany, jadłospis, ból, podstawione polecenie w nazwie bloku. Zrzuty obok makiet przed scaleniem.

## Poza zakresem

Powroty i pamięć, głos, głęboka analiza, zmiany makiet, układanie nowych szablonów siłowni w ramach planu, inne sporty niż bieganie i siłownia.
