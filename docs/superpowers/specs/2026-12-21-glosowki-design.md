# Asystent, etap 5: głosówki (projekt, 21.12)

**Stan:** zatwierdzony przez Mejsona 21.12 i zbudowany. Dostawca: Microsoft MAI-Transcribe 2.5 przez Vercel AI Gateway. Próbę na swoich nagraniach Mejson robi już w działającej aplikacji (jego decyzja z 21.12); model zmienia się jedną linią w `voice/transcribe.ts`. Ustalone 21.12: próba Microsoft i OpenAI do 1 $; gdy w treningu brakuje kilogramów, asystent najpierw pyta, potem zapisuje.

Makiety: `CMChatVoice` i stany nagrywania w skrypcie `CMChat`.

## Po co

Po treningu łatwiej powiedzieć, co się zrobiło, niż wpisywać serie. **Porażka:** zapisany zły ciężar albo ćwiczenie, nagranie, które gdzieś zostaje, albo koszt poza limitem.

## Co widzi osoba

1. W polu Rozmów, przed „Wyślij”, jest **mikrofon** (`Nagraj głosówkę`). Od 22.12 jest też w dymku „Zapytaj” (decyzja Mejsona). Jest nieaktywny, gdy limit się skończył albo trwa odpowiedź.
2. **Nagrywanie** zastępuje pole: kropka, czas, fala z prawdziwej głośności, „Anuluj” i „Gotowe”, pod spodem „Do 2 minut. Nagranie zamieniamy na tekst i od razu usuwamy.” `Esc` anuluje. Po 2:00 nagrywanie kończy się samo i przechodzi do przepisywania.
3. **Przepisywanie:** „Zamieniam na tekst…” i „Anuluj”.
4. **Tekst trafia do pola**, za tym, co już tam było. Można go poprawić i wysłać. Makieta wysyła od razu; poprawianie wynika ze specu z 18.12 i chroni przed źle usłyszaną liczbą.
5. Wysłana wiadomość ma dopisek **„Głosówka · 0:21”**. Wyczyszczenie pola usuwa dopisek.
6. **Błędy** po polsku, a napisany wcześniej tekst zostaje: brak zgody na mikrofon, brak mikrofonu, nic nie słychać, dostawca nie działa („Spróbuj ponownie” wysyła to samo nagranie, dopóki karta jest otwarta), skończony limit.

## Trening

Bez nowej akcji: zapisuje go obecne `log_workout`. Do instrukcji agenta dochodzi zasada: gdy brakuje powtórzeń albo ciężaru przy ćwiczeniu z obciążeniem, najpierw zadaj jedno pytanie o wszystkie braki, niczego nie zapisując; masa ciała nie wymaga kilogramów. Zasada działa też dla treningu wpisanego ręcznie.

**Różnice karty wobec makiety:**

| Makieta | Będzie |
|---|---|
| Karta od razu, z „brak kg” i pytaniem | Najpierw samo pytanie, karta po odpowiedzi |
| „Zapisz trening” | Zapis od razu, z „Cofnij” |
| „60 kg jak ostatnio” | Bez przycisku; można odpisać „jak ostatnio” |
| Każde ćwiczenie w osobnym wierszu | Tak samo (Mejson, 21.12), pod wierszem z nazwą treningu i dniem |
| „Popraw w formularzu” | „Pokaż w Sporcie” |

## Sposoby

| Sposób | Plus | Minus |
|---|---|---|
| **A. Przeglądarka zamienia nagranie na WAV 16 kHz, nasz serwer wysyła je do dostawcy (rekomendowany)** | jeden format z każdej przeglądarki; serwer sam liczy długość i koszt z pliku; 2 minuty to 3,84 MB, poniżej limitu Vercel 4,5 MB | przy wolnym łączu wysyłka trwa kilka sekund |
| B. Wysłanie oryginału (WebM albo MP4) | mniejszy plik | Microsoft nie wymienia tych formatów, a długości nie da się łatwo sprawdzić |
| C. Tekst na żywo w trakcie mówienia | widać słowa od razu | połączenie na żywo, wyższa cena, dużo więcej kodu |

## Jak to działa

- **Nowy adres `/api/rozmowy/glosowka`** przyjmuje sam plik `audio/wav`. Kolejno: sesja, konto z asystentem, zgoda, typ, rozmiar (też gdy nagłówek kłamie), nagłówek WAV (PCM, mono, 16 bitów, 16 kHz), długość do 2 minut, rezerwacja, dostawca, tekst.
- **Podpowiedzi:** do dostawcy idzie stała lista ćwiczeń z aplikacji, jeśli próba pokaże, że pomaga. Na razie jej nie wysyłamy. Własne nazwy ćwiczeń nie, bo to dane osoby.
- **Nic nie zostaje:** nagranie jest tylko w pamięci przeglądarki i serwera. W logach długość, czas i kod błędu, nigdy treść.
- **Tekst** jest zwykłą wiadomością osoby. Nie daje asystentowi nowych praw.
- **Dłuższa wiadomość:** limit znaków rośnie z 2000 do 3000, bo dwie minuty szybkiego mówienia mogą przekroczyć 2000.
- **Dopisek** zapisuje się w `details.voice` (liczba sekund) przy wiadomości. To tylko ozdoba, więc wystarczy sprawdzić zakres.

## Limit i koszt

- Pytanie z limitu schodzi przy wysłaniu, nie przy przepisywaniu. Głosówka wyrzucona bez wysłania nie zabiera pytania.
- Koszt przepisania liczy serwer z długości pliku i wpisuje w chwili rezerwacji, więc wchodzi do miesięcznego limitu. Gdy dostawca odmówi (odpowiedź z błędem), koszt jest zdejmowany. Przy przekroczonym czasie albo nieczytelnej odpowiedzi zostaje, bo mógł zostać policzony.
- Żeby nikt nie przepisywał bez końca, przepisań w miesiącu jest najwyżej tyle, ile pytań w planie, po jednym naraz.
- **Migracja `20270111100000_assistant_voice.sql`:** nowy rodzaj `voice` w `assistant_requests` (obok `return` z etapu 4) i funkcja `reserve_assistant_voice`, tylko dla serwera. Niczego nie usuwa, idzie **przed** kodem.

## Zgoda

`CONSENT_VERSION` = 7. Nowe zdanie: do kogo trafia nagranie, gdzie jest przetwarzane, że nie jest przechowywane, i że zapisujemy tylko tekst. Treść jest w `sources.ts` (`DATA_DESTINATION`, `CONSENT_NEWS`). Każde wywołanie wymaga trybu bez przechowywania i bez uczenia modeli; przez AI Gateway nie da się wymusić serwerów w Unii i zgoda mówi to wprost. Każde konto wyraża zgodę od nowa.

## Klucz

Mejson dodaje klucz dostawcy w Vercel. Bez niego mikrofonu nie widać, a reszta Rozmów działa.

## Testy

- Logika: nagłówek WAV (zły typ, za długi, ucięty, fałszywa długość), koszt, kolejność odmów, brak zapisu treści w logach.
- pgTAP: limit, koszt, jedno naraz, zwykły użytkownik nie wywoła funkcji.
- Zachowanie: anulowanie nic nie wysyła, tekst dopisuje się do napisanego, błąd nie kasuje tekstu, mikrofon gaśnie po wyjściu z ekranu.
- e2e z podstawionym mikrofonem i przepisywaniem: nagranie → poprawka → wysłanie → dopisek.
- Zrzuty z CI obok makiet przed scaleniem.

## Poza zakresem

Głos w innych miejscach, odczytywanie odpowiedzi na głos, tekst na żywo, karta treningu z makiety, etapy 4 i 6.

## Do decyzji

| # | Propozycja | Koszt pomyłki |
|---|---|---|
| 1 | Tekst do poprawienia zamiast wysłania od razu | mały: jedno kliknięcie więcej |
| 2 | Pytanie o braki zamiast karty z makiety | mały: kartę można dodać później |
| 3 | Przepisań najwyżej tyle, ile pytań w planie | mały: jedna funkcja w bazie |
| 4 | Wiadomość do 3000 znaków, także pisana | mały: jedna liczba |
| 5 | Do dostawcy idzie tylko stała lista ćwiczeń, bez własnych nazw | średni: własne nazwy mogą być częściej mylone |
