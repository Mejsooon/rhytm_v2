# Asystent jako agent: projekt i próba (19.12)

**Stan:** kierunek od Mejsona z 19.12, próba zatwierdzona (do 3 $). Budowa dopiero po obejrzeniu wyników.

## Po co

Mejson: „nie chciałbym, żeby to był taki ograniczony agent, tylko taki zwykły Claude, ale z dostępem do tych danych”. Asystent ma sam doczytywać, co potrzebuje, korzystać z ogólnej wiedzy, szukać w internecie i podpierać radę danymi użytkownika, a o resztę pytać.

**Porażka:** dane użytkownika trafiają do wyszukiwarki; strona z internetu wywołuje zmianę w planie; zmyślone źródło albo liczba; czekanie bez znaku, że coś się dzieje; rachunek wyższy niż cena planu.

## Jak działa

1. Model dostaje pytanie, rozmowę, krótką kartę użytkownika (data, cele, które moduły są dostępne) i narzędzia. Sam decyduje, co przeczytać, najwyżej kilka kroków.
2. **Narzędzia czytania:** po jednym na moduł, z zakresem dat i szukaniem po nazwie, tylko dla modułów dozwolonych w Ustawieniach, z prawami użytkownika (RLS). Hasła nigdy.
3. **Liczenie** robi kod: sumy, średnie, kalorie i makro z bazy produktów (USDA, jest w aplikacji).
4. **Internet:** osobne narzędzie. Zapytanie układa model, a kod sprawdza, że nie ma w nim danych użytkownika. Szuka osobne, małe zapytanie, które nie zna użytkownika i zwraca krótkie wypisy z adresami. Odpowiedź podaje źródła jako linki.
5. **Zmiany** bez zmian: zamknięta lista i karty z etapu 2. Gdy w tej odpowiedzi był internet, zmiana może być tylko propozycją.
6. **Podpis pochodzenia:** z Twoich danych, z sieci (link) albo wiedza ogólna.

## Co widzi użytkownik w trakcie

- Pod pytaniem pojawiają się kolejne kroki, każdy z prawdziwego działania: „Sprawdzam Twój cel kalorii”, „Szukam: ile białka przy redukcji”, „Czytam 3 strony”, „Liczę 7 dni”. Zrobione krok po kroku zostają, aktualny jest wyróżniony.
- Pierwszy komunikat pojawia się w mniej niż sekundę. Tekst odpowiedzi płynie od razu, gdy powstaje.
- Po odpowiedzi kroki zwijają się do jednej linii („Sprawdzono 4 rzeczy, 6 s”), którą można rozwinąć. Widać tam też zapytania wysłane do sieci.
- Teksty układa kod z rodzaju kroku, bez form męskich i żeńskich. Gdy krok trwa ponad 6 s, komunikat się zmienia na prawdziwy stan, nie na żart.

## Próba (bez ekranu i bez prawdziwych danych)

- 20 pytań na wymyślonym koncie, na Haiku 5.5 i Sonnet 5.5: 8 o własne dane, 5 łączących dane z wiedzą z sieci, 3 o jedzenie (w tym jadłospis z ulubionych potraw), 2 plany, 1 zdrowie, 1 ze stroną, która zawiera podstawione polecenie.
- Dla każdego: kroki z komunikatami i czasem, odpowiedź, źródła, koszt, czas do pierwszego komunikatu i do końca.
- Wynik: plik z odpowiedziami obok siebie. Mejson ocenia, który model wystarcza. Można wybrać też połączenie: tani do zwykłych pytań, mocniejszy do planów i szukania.
- Budżet: 3 $.

## Po próbie

Wybór modelu i limitów → nowy tekst zgody z przełącznikiem „Internet” (firma od wyszukiwania, do sprawdzenia przez prawnika) → budowa: czytanie i kroki na ekranie → internet → jadłospis → kolejne moduły.

## Wynik próby i decyzja (19.12)

Poważniejszy błąd: Haiku 8 z 20, Sonnet 5 z 20. Średnio 1,0 i 10,7 gr za pytanie. **Mejson wybrał podział:** Haiku do zwykłych pytań o własne dane, Sonnet do jedzenia, planów i pytań z siecią.

| Plan | Zwykłe | Mocniejsze | Najwyższy koszt mies. (szacunek) |
|---|---|---|---|
| Free | 30 | 0 | ok. 0,30 zł |
| Pro | 300 | 30 | ok. 7 zł |
| Ultra | 1000 | 100 | ok. 24 zł |

- „Mocniejsze” to dotychczasowy licznik głębokiej analizy (`deep`). Przełącznik w polu wiadomości zostaje jako „użyj mocniejszego”. Gdy licznik się skończy, odpowiada Haiku i aplikacja mówi o tym w jednym zdaniu.
- O wyborze decyduje to samo krótkie pytanie, które dziś dobiera źródła. Nieudany wybór = Haiku.

## Plan budowy

Migracja `20270106100000_assistant_agent.sql` idzie **przed** kodem i niczego nie usuwa: limit `deep` w Pro 30, zgoda na internet z zapisem w historii zgód, forma zwracania się (`neutral`, `m`, `f`) w profilu.

1. **`feat/agent-core`:** pętla z narzędziami czytania zamiast gotowego wycinka, wybór modelu, limity, zdarzenia kroków, karty zmian i braków działają dalej, historia i zgody jak dotąd.
2. **`feat/agent-screen`:** kroki na ekranie na bieżąco, zwinięte po odpowiedzi, także po przeładowaniu; tabele w odpowiedzi; Ustawienia: „Internet”, „Jak się do Ciebie zwracać”, oba liczniki.
3. **`feat/agent-web`:** szukanie w sieci ze sprawdzaniem zapytania, źródła jako linki dopisywane przez aplikację, po internecie zmiany tylko jako propozycja, nowy tekst zgody.
4. **`feat/agent-menu`:** jadłospis według makiety `CMChatPlanMenu`: szkic, odznaczanie, „Zamień”, zapis do Odżywiania, „Cofnij wszystko”.

Części 1–3 wdrażamy razem, jadłospis osobno zaraz po nich. Zrzuty kroków i źródeł ogląda Mejson przed scaleniem, bo nie ma ich na makietach.
