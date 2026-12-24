# Instrukcja uruchomienia rhytm (krok po kroku)

Ta instrukcja jest dla Ciebie, Mejson. Każdy krok mówi, gdzie kliknąć, co skopiować i gdzie to wkleić.
Zamień `<projekt>` na nazwę projektu w Vercel (np. `rhytm`), czyli adres `https://<projekt>.vercel.app`.

Region serwera: `vercel.json` ustawia funkcje Vercela na Frankfurt (`fra1`), obok bazy Supabase (`eu-central-1`). Gdyby baza kiedyś zmieniła region, zmień też ten wpis, inaczej każde zapytanie do bazy poleci na drugi koniec świata.

Kolejność: 1 (lokalnie) możesz zrobić od razu. Kroki 2–6 to konta w zewnętrznych usługach, a 7–8 to przekazanie dostępu i sprawdzenie.

---

## 1. Lokalnie, bez żadnych kluczy

Do tego kroku nie potrzebujesz kont w internecie. Potrzebujesz Dockera (Supabase lokalnie działa w kontenerach).

1. Otwórz terminal w folderze projektu `rhytm_v2`.
2. Zainstaluj zależności: `pnpm i`
3. Uruchom lokalny Supabase: `supabase start` (pierwszy raz trwa kilka minut, bo pobiera obrazy).
4. Wypisz lokalne adresy i klucze: `supabase status`
5. Skopiuj plik z przykładem: `cp .env.example .env.local` (Windows PowerShell: `Copy-Item .env.example .env.local`).
6. Otwórz `.env.local` i uzupełnij:
   - `NEXT_PUBLIC_SUPABASE_URL` = wartość `API URL` z `supabase status` (zwykle `http://127.0.0.1:54321`),
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = `Publishable key` (starsze CLI: `anon key`),
   - `SUPABASE_SECRET_KEY` = `Secret key` (starsze CLI: `service_role key`): potrzebny tylko testom e2e (zakładają konta testowe), sama aplikacja go nie używa,
   - klucze Turnstile zostaw testowe, które już są w pliku (`1x00000000000000000000AA`; tajny testowy jest w `supabase/config.toml`): zawsze przechodzą,
   - `NEXT_PUBLIC_SITE_URL` zostaw `http://localhost:3000`.
   - `RECOVERY_COOKIE_SECRET` = losowy sekret, wygeneruj: `openssl rand -base64 32` (bez niego reset hasła nie działa).
7. Uruchom aplikację: `pnpm dev` i wejdź na http://localhost:3000.
8. Maile (potwierdzenie konta, reset hasła) nie wychodzą do internetu. Otwórz skrzynkę testową Mailpit: http://127.0.0.1:54324 i kliknij link w mailu.
9. Testy e2e z logowaniem: `E2E_SUPABASE=1 pnpm test:e2e` (Windows PowerShell: `$env:E2E_SUPABASE=1; pnpm test:e2e`). Wymagają działającego lokalnego Supabase z punktu 3 i Mailpit. Bez `E2E_SUPABASE=1` uruchamia się tylko część bez sesji (pozostałe testy są pomijane).
10. Zatrzymanie lokalnego Supabase: `supabase stop`.

Logowanie przez Google nie działa lokalnie, dopóki nie zrobisz kroku 3 (to normalne).

---

## 2. Supabase (baza i konta użytkowników)

1. Wejdź na https://supabase.com/dashboard i zaloguj się.
2. Kliknij **New project**. Wybierz organizację, wpisz nazwę `rhytm`, wymyśl **Database password** (zapisz go w menedżerze haseł, nie w czacie).
3. W polu **Region** wybierz **Frankfurt (eu-central-1)**. Kliknij **Create new project** i poczekaj, aż projekt się utworzy.
4. Skopiuj dwie wartości (zapisz je w notatniku, wkleisz je w kroku 6):
   - **Project URL**: Project Settings (ikona zębatki, lewy dolny róg) → **Data API** (albo **API**) → pole _Project URL_,
   - **Publishable key**: Project Settings → **API Keys** → zakładka _Publishable and secret API keys_ → klucz `sb_publishable_...`.

   Na tej samej stronie jest też **Secret key** (`sb_secret_...`). Aplikacja go nie potrzebuje, więc nie kopiuj go do Vercela; jest tajny, patrz krok 7.

5. Adresy aplikacji: lewe menu **Authentication** → **URL Configuration**:
   - **Site URL**: `https://<projekt>.vercel.app`
   - **Redirect URLs** → **Add URL**, po jednym adresie (każdy dodaj osobno):
     - `https://<projekt>.vercel.app/auth/callback`
     - `https://<projekt>.vercel.app/auth/confirm`
     - `https://<projekt>.vercel.app/auth/desktop` (logowanie Google w aplikacji na komputer)
     - `http://localhost:3000/**`
   - Kliknij **Save changes**.
   - Wpis `http://localhost:3000/**` przydaje się tylko wtedy, gdy lokalna aplikacja łączy się z produkcyjnym Supabase. Jeśli pracujesz wyłącznie na lokalnym Supabase (krok 1), możesz go usunąć: linki z produkcyjnych maili nie będą wtedy mogły prowadzić na localhost.
6. Potwierdzanie e-maili: **Authentication** → **Sign In / Providers** (albo **Providers**) → **Email** → upewnij się, że **Enable Email provider**, **Confirm email**, **Secure email change** i **Require current password when updating** są włączone → **Save**.
7. Szablony maili: **Authentication** → **Emails** → zakładka **Templates**:
   - W każdym szablonie wpisz temat w polu _Subject_, a w polu _Message body_ skasuj całą treść i wklej zawartość pliku z `supabase/templates/`. Kliknij **Save**.

     | Szablon w Supabase | Subject | Plik |
     | --- | --- | --- |
     | Confirm sign up | `Potwierdź swój adres e-mail w Rhytm` | `confirmation.html` |
     | Reset password | `Ustaw nowe hasło w Rhytm` | `recovery.html` |
     | Change email address | `Potwierdź zmianę adresu e-mail w Rhytm` | `email_change.html` |
     | Password changed (włącz) | `Hasło do Rhytm zostało zmienione` | `password_changed_notification.html` |
     | Email address changed (włącz) | `Adres konta w Rhytm został zmieniony` | `email_changed_notification.html` |

   - Nagłówek maili to obrazek `public/landscape/mail.png` z adresu aplikacji, więc szablony wklej dopiero po wdrożeniu kodu.
   - Linki w szablonach używają `{{ .SiteURL }}`, czyli adresu z punktu 5. Dlatego Site URL musi być ustawiony wcześniej.
8. Limity wysyłki maili: `email_sent = 100` w `supabase/config.toml` działa **tylko lokalnie** (testy e2e wysyłają dużo maili). Limity produkcji ustawiasz w Supabase → **Authentication** → **Rate Limits** (np. _Rate limit for sending emails_); plik `config.toml` ich nie zmienia.

---

## 3. Logowanie przez Google

1. Wejdź na https://console.cloud.google.com i zaloguj się kontem Google.
2. U góry kliknij listę projektów → **New project** → nazwa `rhytm` → **Create**. Upewnij się, że ten projekt jest wybrany.
3. Lewe menu (trzy kreski) → **APIs & Services** → **OAuth consent screen** (czasem **Google Auth Platform**) → **Get started**:
   - _App name_: `rhytm`, _User support email_: Twój e-mail,
   - _Audience_: **External**,
   - _Contact information_: Twój e-mail → zgódź się na zasady → **Create**.
4. **APIs & Services** → **Credentials** → **Create credentials** → **OAuth client ID**:
   - _Application type_: **Web application**, nazwa `rhytm web`,
   - **Authorized redirect URIs** → **Add URI**: wklej adres callback z Supabase. Znajdziesz go tak: Supabase → **Authentication** → **Sign In / Providers** → **Google** → pole **Callback URL (for OAuth)**, przycisk kopiowania. Wygląda jak `https://<id-projektu>.supabase.co/auth/v1/callback`,
   - **Create**.
5. Pojawi się okno z **Client ID** i **Client secret**. Skopiuj oba.
6. Wróć do Supabase → **Authentication** → **Sign In / Providers** → **Google**: włącz **Enable Sign in with Google**, wklej **Client ID** i **Client Secret** → **Save**.
7. Dopóki aplikacja Google jest w trybie _Testing_, logować się mogą tylko konta dodane w **OAuth consent screen** → **Audience** → **Test users**. Dodaj tam swój adres Gmail. Publikacja aplikacji (przycisk _Publish app_) to osobna sprawa na później.

---

## 4. Cloudflare Turnstile (ochrona przed botami)

1. Wejdź na https://dash.cloudflare.com (załóż darmowe konto, jeśli nie masz).
2. Lewe menu → **Turnstile** → **Add widget** (albo **Add site**).
3. Wypełnij:
   - _Widget name_: `rhytm`,
   - **Hostname**: dodaj `<projekt>.vercel.app` oraz `localhost` (każdy osobno). `localhost` jest potrzebny tylko, gdy lokalna aplikacja używa produkcyjnych kluczy Turnstile; jeśli lokalnie pracujesz wyłącznie z kluczami testowymi z `.env.example`, możesz go usunąć,
   - **Widget Mode**: **Managed**.
4. Kliknij **Create**.
5. Skopiuj **Site Key** (publiczny) i **Secret Key** (tajny, patrz krok 7). Site Key wkleisz w kroku 6.
6. W Supabase: **Authentication → Attack Protection → Enable CAPTCHA protection**, dostawca **Turnstile**, wklej Secret Key i zapisz. Bez tego aplikacja nie ma żadnej ochrony przed botami. Włączaj dopiero po wdrożeniu kodu, który przekazuje token (inaczej logowanie przestanie działać).

---

## 5. Resend (wysyłanie maili z produkcji)

Wbudowana poczta Supabase ma bardzo niski limit wysyłki, dlatego podłączamy Resend.

1. Wejdź na https://resend.com i załóż konto.
2. Lewe menu **API Keys** → **Create API Key** → nazwa `rhytm`, uprawnienie **Sending access** → **Add**. Skopiuj klucz `re_...` od razu (pokaże się tylko raz).
3. Na start nie masz własnej domeny, więc wysyłamy z adresu `onboarding@resend.dev`. **Ograniczenie: z tego adresu Resend wysyła tylko na adres e-mail, na który zarejestrowałeś konto Resend.** Maile do innych osób (np. Patrycji albo testowych kont) nie dojdą, dopóki nie zweryfikujesz własnej domeny w Resend → **Domains** → **Add Domain** (trzeba dodać rekordy DNS u rejestratora domeny). Do testów na sobie to wystarcza.
4. W Supabase: **Authentication** → **Emails** → zakładka **SMTP Settings** → włącz **Enable custom SMTP** i wpisz:
   - _Sender email_: `onboarding@resend.dev`
   - _Sender name_: `rhytm`
   - _Host_: `smtp.resend.com`
   - _Port number_: `465`
   - _Username_: `resend`
   - _Password_: klucz API z Resend (`re_...`)
5. Kliknij **Save**.

---

## 6. Vercel (publikacja aplikacji)

1. Wejdź na https://vercel.com i zaloguj się przez GitHub.
2. **Add New...** → **Project** → na liście repozytoriów znajdź `Mejsooon/rhytm_v2` → **Import**. (Jeśli go nie widać: **Adjust GitHub App Permissions** i daj Vercelowi dostęp do tego repozytorium.)
3. _Framework Preset_: Next.js (wykryje się sam). Nie zmieniaj komend budowania.
4. Rozwiń **Environment Variables** i dodaj po jednej zmiennej (Name, Value, **Add**):

   | Name                                   | Value (skąd)                                                                                        |
   | -------------------------------------- | --------------------------------------------------------------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`             | Project URL z kroku 2                                                                               |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key z kroku 2                                                                           |
   | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | Site Key z kroku 4                                                                                  |
   | `NEXT_PUBLIC_SITE_URL`                 | `https://<projekt>.vercel.app` (bez ukośnika na końcu)                                              |
   | `RECOVERY_COOKIE_SECRET`               | nowy losowy sekret: `openssl rand -base64 32` (inny niż lokalny; podpisuje ciasteczko resetu hasła) |

   `SUPABASE_SECRET_KEY` **nie dodawaj** do Vercela: aplikacja go nie używa (potrzebują go tylko lokalne testy e2e), a każdy tajny klucz mniej na serwerze to mniejsze ryzyko.

   Uwaga: zmienne zaczynające się od `NEXT_PUBLIC_` są wbudowywane w aplikację **podczas budowania**. Jeśli zmienisz którąś później, musisz zrobić **Redeploy** (Deployments → trzy kropki przy ostatnim wdrożeniu → _Redeploy_), samo zapisanie nie wystarczy.

5. Kliknij **Deploy** i poczekaj na zielony ekran. Adres projektu (np. `rhytm-xxxx.vercel.app`) widać na górze. Jeśli różni się od `<projekt>.vercel.app`, popraw go w Site URL / Redirect URLs (krok 2), w domenach Turnstile (krok 4) i w `NEXT_PUBLIC_SITE_URL`, a potem zrób Redeploy.
6. Dopiero teraz (po pierwszym wdrożeniu) połącz bazę. W terminalu w folderze projektu:
   - `supabase login` (otworzy przeglądarkę),
   - `supabase link --project-ref <ref>`: `<ref>` to ciąg liter z adresu projektu w Supabase (`https://supabase.com/dashboard/project/<ref>`); poprosi o Database password z kroku 2,
   - `supabase db push --remote` (nowsze CLI bez `--remote` celuje w lokalną bazę): wgrywa tabele i zabezpieczenia (migracje) do bazy produkcyjnej.

### Nowa migracja (Etap 1: onboarding i profil)

**Przed** scaleniem Etapu 1 do `main` uruchom u siebie, w folderze projektu:

```
pnpm exec supabase db push --remote
```

Vercel wdraża nową wersję zaraz po scaleniu, a nowy kod potrzebuje nowych kolumn i tabel. Migracje `20261117000001` i `20261117000002` muszą więc trafić do bazy w chmurze **przed** merge'em. Inaczej onboarding i Ustawienia będą pisać do kolumn, których w produkcji jeszcze nie ma.

Uwaga: migracja cofa istniejące konta z Etapu 0 na początek onboardingu (`onboarded_at = null`, krok 1), bo nie mają kategorii ani ustawień powiadomień. Po wdrożeniu każde z nich przejdzie kreator jeszcze raz.

---

### Nowa migracja (Etap 2: kalendarz i zadania)

**Przed** scaleniem Etapu 2 do `main` uruchom u siebie, w folderze projektu:

```
pnpm exec supabase db push --remote
```

Migracja `20261118000001_calendar.sql` dodaje tabele `blocks`, `block_exceptions` i `tasks` wraz z zabezpieczeniami oraz funkcje `move_category` i podziału serii. Vercel wdraża nową wersję zaraz po scaleniu, a kalendarz czyta te tabele, więc migracja musi trafić do bazy w chmurze **przed** merge'em. Inaczej `/kalendarz` zwróci błąd zapytania do nieistniejących tabel.

### Nowa migracja (Etap 3: nawyki i sen)

**Przed** scaleniem Etapu 3 do `main` uruchom u siebie, w folderze projektu:

```
pnpm exec supabase db push --remote
```

Migracja `20261118120000_habits_sleep.sql` dodaje tabele `habits`, `habit_schedules`, `habit_checks`, `habit_notes` i `sleep_logs` wraz z zabezpieczeniami (RLS i uprawnienia). Vercel wdraża nową wersję zaraz po scaleniu, a `/nawyki` i licznik pierwszych kroków na `/dzis` czytają te tabele, więc migracja musi trafić do bazy w chmurze **przed** merge'em. Inaczej `/nawyki` zwróci błąd zapytania do nieistniejących tabel, a `/dzis` nie pokaże błędu, tylko po cichu wyświetli zera w licznikach nawyków i snu.

### Nowa migracja (Etap 4: sport)

**Przed** scaleniem Etapu 4 do `main` uruchom u siebie, w folderze projektu:

```
pnpm exec supabase db push --remote
```

Migracja `20261119120000_sport.sql` dodaje tabele `sport_sessions`, `runs`, `exercises`, `gym_sets`, `workout_templates`, `workout_template_items` i `template_skips` wraz z zabezpieczeniami (RLS i uprawnienia) oraz usuwa nieużywaną kolumnę `profiles.weekly_goal_type`. Vercel wdraża nową wersję zaraz po scaleniu, a `/sport`, `/kalendarz` (podgląd treningów) i licznik pierwszych kroków na `/dzis` czytają te tabele, więc migracja musi trafić do bazy w chmurze **przed** merge'em. Inaczej `/sport` i `/kalendarz` zwrócą błąd zapytania do nieistniejących tabel, a `/dzis` po cichu pokaże zero treningów.

---

### Aplikacja na telefon (Expo)

Kod jest w `mobile/` i ma własne zależności. Potrzebne jest konto na expo.dev i zalogowanie na nie aplikacji Expo Go.

```bash
cd mobile
pnpm install
pnpm dlx eas-cli login      # raz, hasło wpisujesz sam
pnpm start                  # iPhone: ta sama sieć Wi-Fi, kod QR otwiera aparat
```

Plik APK na Androida: pierwszy raz `pnpm dlx eas-cli init`, potem `pnpm dlx eas-cli build -p android --profile preview`. Expo zapyta o klucz podpisu, wybierz utworzenie nowego. Po budowie pokaże link do pobrania na telefonie.

## 7. Przekazanie dostępu Claude'owi: co wolno wkleić, czego nie

**Możesz wkleić w czacie** (są publiczne albo bezpieczne):

- Project URL Supabase, Publishable key (`sb_publishable_...`), Site Key Turnstile, adres `https://<projekt>.vercel.app`, Callback URL z Supabase.

**Nigdy nie wklejaj w czacie** (wpisz je tylko sam w Vercel / Supabase / `.env.local`):

- **Secret key Supabase** (`sb_secret_...`) i Database password,
- **Secret Key Turnstile**,
- **`RECOVERY_COOKIE_SECRET`**,
- **API key Resend** (`re_...`) i **Client secret Google**,
- zawartość `.env.local` w całości.

Jeśli taki klucz przypadkiem trafi do czatu lub na GitHub, uznaj go za ujawniony: wygeneruj nowy w danej usłudze, wpisz go w Vercel i zrób Redeploy.

Plik `.env.local` jest ignorowany przez git i nie trafia do repozytorium. Nie zmieniaj tego.

---

## 8. Sprawdzenie na produkcji: co powinieneś zobaczyć

Otwórz `https://<projekt>.vercel.app` w oknie incognito.

- [ ] Strona główna przenosi Cię na **/logowanie** (ekran „Zaloguj się do rhytm”).
- [ ] **Rejestracja**: /rejestracja → imię, e-mail (ten, na który masz konto Resend, patrz krok 5), hasło min. 10 znaków z literami i cyframi, zgoda na regulamin → „Utwórz konto” → ekran **„Sprawdź skrzynkę”**.
- [ ] W skrzynce jest mail „Potwierdź swój adres e-mail w Rhytm”. Przycisk w mailu prowadzi na **„E-mail potwierdzony”**, a „Dalej” na tymczasowy ekran onboardingu, potem na **/dzis** z sidebarem (komputer) albo dolnym paskiem (telefon).
- [ ] **Wylogowanie**: u dołu sidebara kliknij swoje imię → „Wyloguj się” → wracasz na /logowanie.
- [ ] **Google**: na /logowanie „Zaloguj się przez Google” → wybór konta (musi być na liście Test users, krok 3.7) → lądujesz w aplikacji.
- [ ] **Reset hasła**: /logowanie → „Nie pamiętasz hasła?” → e-mail → „Sprawdź skrzynkę” → mail „Ustaw nowe hasło w Rhytm” → link → „Ustaw nowe hasło” → „Zapisz i zaloguj się” → /dzis.
- [ ] Ten sam link z maila kliknięty drugi raz pokazuje **„Link wygasł”** i przycisk „Wyślij nowy link”.
- [ ] Zły adres, np. `/xyz`, pokazuje **„Tej strony nie ma”**.
- [ ] **/regulamin** i **/prywatnosc** otwierają się bez logowania (na razie z napisem „[TREŚĆ DO UZUPEŁNIENIA]”).

Jeśli coś się nie zgadza, wklej Claude'owi dokładny komunikat i adres strony (bez kluczy, patrz krok 7).
