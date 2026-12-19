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
