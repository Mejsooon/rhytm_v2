# Makiety Humaday (wzorzec wyglądu)

**Od 2026-12-10 wiążąca jest kanwa „Humaday Web Design”** (dawniej „Rhytm Data Design” i „Rhytm Web Design”, artefakt `9fcc947b-68e5-40ad-ac3a-fb108e022abb`). W tym katalogu leży jej komplet: 246 plików z ekranami na laptopa (bez telefonu), skopiowanych bez zmian. Starsze serie (`S2*`, `NW*`, `C*`, stare `CM*`, telefon `M*`/`MN*`, Trener) usunięto 10.12; są w historii gita.

- Implementacja ma wyglądać i zachowywać się jak te ekrany: czytaj też skrypt na końcu pliku (klasa `Component`), nie tylko zrzut.
- Pod każdą makietą na kanwie jest notatka „… — z czego się składa” (bloki shadcn / ReUI / Kibo / Magic UI). Notatki są tylko na kanwie (`project/canvas.json`).
- Małe pliki (ok. 750 B) to warianty większej makiety: `<dc-import name="…">` z innym propsem (`open`, `mode`, `empty`…).
- `support.js` to lokalny podgląd makiet; `index.html` — lista ekranów po sekcjach kanwy.
- Odświeżenie: pobierz pliki `project/*` z artefaktu i podmień w całości razem z obrazkami z `_blob` (od 26.12: logo `d6bceafd…`, pasy na Dziś `1121927d…` dzień, `b6c55e12…` noc, `b84e0091…` świt, nagłówek maili `cd91e184…`, mała ikona aplikacji `765b2e09…` i skrypt `f99a0de1…`, który rysuje krajobraz i asystenta).
- Zrzut: `pnpm -s mockups:shots <Nazwa…>` (1440 × 900) albo `node .superpowers/shots.mjs docs/design/mockups <katalog> <Nazwa…>`.

## Ekrany według sekcji kanwy

- **Dziś** (27): `CMTodayFlow`, `CMEmptyToday`, `CMTodayEnded`, `CMDaySummary`, `CMMoveBlock`, `CMTodayFree`, `CMTodayTemplate`, `CMTodayPole`, `CMTodayTripSoon`, `CMTodayTripFly`, `CMTodayTrip`, `CMNotifications`, `CMNotificationsEmpty`, `CMHelp`, `CMQuickAdd`, `CMCommandK`, `CMFeedback`, `CMServerError`, `CMPanelNotif`, `CMPanelHelp`, `CMPanelQuick`, `CMPanelCmd`, `CMTodayNoHealth`, `CMQuickAddNoHealth`, `CMCommandKNoHealth`, `CMTodayAdd`, `CMTodayAddNoHealth`
- **Kalendarz** (20): `CMCalendar`, `CMCalendarDay`, `CMCalendarMonth`, `CMBlockDialog`, `CMBlockProject`, `CMBlockTasks`, `CMScopeDialog`, `CMCategoryDialog`, `CMCalendarRenewal`, `CMCalendarTrip`, `CMDeleteBlockDialog`, `CMCalendarEntry`, `CMCalendarEntryNoHealth`, `CMCalendarBlock`, `CMCalendarWorkout`, `CMSlotMove`, `CMSlotDuplicate`, `CMSlotClash`, `CMSlotFull`, `CMPickSlot`
- **Sport** (27): `CMSport`, `CMSportClosed`, `CMSportCalendar`, `CMRunDialog`, `CMRunWhen`, `CMRunHow`, `CMGymLog`, `CMExerciseDetail`, `CMWorkoutTemplates`, `CMActivityDialog`, `CMActivityWhen`, `CMActivityHow`, `CMGymSummary`, `CMGymDuplicate`, `CMSportEmpty`, `CMGymPlan`, `CMGymPlanWhat`, `CMGymPlanRun`, `CMGymPlanWhen`, `CMGymPlanEdit`, `CMSportPole`, `CMRunResult`, `CMRunResultHow`, `CMRunResultEarly`, `CMRunStats`, `CMExercises`, `CMExerciseNew`
- **Nawyki i sen** (9): `CMHabits`, `CMHabitsClosed`, `CMHabitDetail`, `CMHabitDialog`, `CMHabitReading`, `CMSleepDialog`, `CMHabitsEmpty`, `CMHabitsArchive`, `CMHabitsEmptyNoHealth`
- **Pieniądze** (11): `CMMoney`, `CMMoneySubs`, `CMMoneyAdd`, `CMMoneySubsAdd`, `CMMoneySubsImport`, `CMMoneySubsCards`, `CMMoneyAccount`, `CMMoneyTransfer`, `CMMoneyCategory`, `CMMoneyImport`, `CMMoneyPrev`
- **Nauka** (13): `CMLearnBooks`, `CMLearnCourses`, `CMLearnBooksTable`, `CMLearnBooksAdd`, `CMLearnBooksFinish`, `CMLearnCourseSheet`, `CMLearnCoursesAdd`, `CMLearnCourseEdit`, `CMLearnCoursesList`, `CMLearnCoursesBlocks`, `CMLearnCoursesNoRead`, `CMLearnCourseTerm`, `CMLearnBooksGenres`
- **Projekty** (12): `CMProjects`, `CMProject`, `CMProjectsBoard`, `CMProjectsAdd`, `CMProjectsBlocks`, `CMProjectsFinish`, `CMProjectsKeep`, `CMProjectsAreas`, `CMProjectList`, `CMProjectTask`, `CMProjectEdit`, `CMProjectsLimit`
- **Hasła** (6): `CMPasswords`, `CMVaultLocked`, `CMVaultSetup`, `CMVaultReset`, `CMPasswordAdd`, `CMPasswordCategories`
- **Odżywianie** (11): `CMNutrition`, `CMNutritionClosed`, `CMNutritionPlan`, `CMNutritionRecipes`, `CMNutritionAdd`, `CMNutritionRecipe`, `CMNutritionRecipeAdd`, `CMNutritionProduct`, `CMNutritionPlanNext`, `CMNutritionPlanCopied`, `CMNutritionPending`
- **Podróże** (14): `CMTravel`, `CMTrip`, `CMTravelAdd`, `CMTripBooking`, `CMTripPacking`, `CMTripEdit`, `CMTripDeposit`, `CMTripPoint`, `CMTripPlace`, `CMTripStay`, `CMTripNew`, `CMTravelEmpty`, `CMTravelDelete`, `CMTravelLimit`
- **Strony** (30, w tym 5 komponentów; `CMDatabase`, `CMEditor`, `CMRowEditor`, `CMPage` i `CMModules` w wersji z 18.12): `CMPageNew`, `CMPageSlash`, `CMPageFormat`, `CMPageBlock`, `CMPage`, `CMPageEmpty`, `CMPageRows`, `CMPageBoard`, `CMPageCards`, `CMPageList`, `CMPageCal`, `CMPageFilms`, `CMPageWide`, `CMPageViews`, `CMPageViewSet`, `CMPageGroup`, `CMPageFilter`, `CMPageColumn`, `CMPageColumnEdit`, `CMPageNumber`, `CMPageIcon`, `CMPageBulk`, `CMPageImport`, `CMPageRow`, `CMPageRowFull`, `CMEditor`, `CMRowEditor`, `CMDatabase`, `CMIconPicker`, `CMModules`
- **Ustawienia i Kosz** (12): `CMSettings`, `CMSettingsAccount`, `CMSettingsAccountNoHealth`, `CMSettingsPlan`, `CMSettingsPlanPro`, `CMSettingsNotifications`, `CMSettingsCalendar`, `CMSettingsVault`, `CMTrash`, `CMTrashEmpty`, `CMSettingsNoHealth`, `CMSettingsNotificationsNoHealth`
- **Asystent** (24 i komponent `CMAsk`, stan z 21.12: dopasowane do aplikacji po wszystkich etapach asystenta; razem z nim `CMTodayFlow`, `CMCalendar`, `CMProjects`, `CMPanelCmd`, `CMSettings` i `CMSettingsPlanUltra`): `CMChat`, `CMChatDo`, `CMChatVoice`, `CMChatApply`, `CMChatReview`, `CMChatPlanWeek`, `CMChatPlanTraining`, `CMChatPlanMenu`, `CMChatNew`, `CMChatStart`, `CMChatRenew`, `CMChatEmpty`, `CMChatLimit`, `CMChatError`, `CMChatWeb`, `CMProjectsAsk`, `CMProjectsAskChange`, `CMProjectsAskLimit`, `CMTodayAsk`, `CMTodayAskChange`, `CMCalendarAsk`, `CMSettingsAssistant`, `CMSettingsAssistantNoHealth`, `CMSettingsAssistantUltra`
- **Logowanie i Onboarding** (20, stan z 26.12: obok formularza krajobraz z linii, `art="krajobraz"`): `CMOnboarding`, `CMOnboardingToday`, `CMOnboardingHabit`, `CMOnboardingLate`, `CMOnboardingDone`, `CMLoginBoard`, `CMLoginBoardError`, `CMLoginBoardLocked`, `CMRegisterBoard`, `CMRegisterCodeBoard`, `CMRegisterCodeExpiredBoard`, `CMLinkExpiredBoard`, `CMConfirmBoard`, `CMStartBoard`, `CMStartBoardExisting`, `CMForgotBoard`, `CMEmailConfirmedBoard`, `CMAccountDeletionBoard`, `CMOnboardingNoHealth`, `CMMailConfirm`
- **Moduły w menu** (4): `CMModulesMenu`, `CMModulesAdd`, `CMModulesRemove` (21.12), `CMModulesLimit` (24.12)
- **Aplikacja na komputer** (9, nowa 23.12): `CMDesktopOffline`, `CMDesktopReturn`, `CMDesktopReturnError` (powrót z przeglądarki po logowaniu Google), `CMDesktopTray` (menu i powiadomienie rysuje system), `CMDesktopShortcuts`, `CMDesktopSettings`, `CMDesktopNotifications`, `CMDesktopUpdate`, `CMDesktopMac` (pasek menu na macOS). Aplikacja pokazuje stronę w rozmiarze 80%, plansze są w 100%. Kopia układu w aplikacji: `desktop/assets/offline.html`

Wieczorem 21.12 w 33 makietach stare logo zastąpiło nowe (pikselowe słońce za wzgórzem i napis „rhytm”).

22.12 poprawki UX w sekcji Dziś (`CMTodayFlow`, `CMEmptyToday`; drobne teksty w `CMAsk` i `CMCalendar`). Lista zmian: `docs/superpowers/dziennik/2026-12-22.md`.

Tego samego dnia „Zapytaj” i nowy pasek boczny trafiły do pozostałych modułów (29 plansz). Wspólne komponenty: `CMPins` (przypięte nawyki w pasku) i `CMAskSwitch` (przełącznik w górnym pasku).

23.12 zgoda na dane o zdrowiu: ekran „Zanim zaczniesz” (`CMStartBoard`, `CMStartBoardExisting`), karta w Ustawieniach → Konto ze zgodą i bez, zamknięte części Sportu, Nawyków i Odżywiania (`…Closed`) oraz pamięć asystenta bez zgody (`CMSettingsAssistantNoHealth`). Pozostałe ekrany bez zgody mają plansze `…NoHealth` (Dziś, szybkie dodawanie, wyszukiwarka, Ustawienia ogólne i powiadomienia, onboarding, pusty stan nawyków). Menu przy „Dodaj blok” na Dziś i okienko „Nowy wpis” w Kalendarzu mają plansze ze zgodą i bez (`CMTodayAdd`, `CMCalendarEntry` i ich `…NoHealth`). Rejestracja: „Akceptuję regulamin” i osobne zdanie z linkiem do polityki prywatności.

23.12 porównanie wszystkich makiet z aplikacją: około 250 poprawek w 44 plikach i osiem nowych plansz (`CMRunResultEarly`, `CMTodayTemplate`, `CMGymDuplicate`, `CMMoneyImport`, `CMMoneySubsImport`, `CMLearnCourseEdit`, `CMLinkExpiredBoard`, `CMConfirmBoard`). Plansze planów Pro i Ultra pokazują stan po uruchomieniu płatności. Lista i świadome uproszczenia: `docs/superpowers/makiety-porownanie-2026-12-23.md`.

24.12 limit planu Free: wspólne okno `CMLimit` (komponent, te same teksty co `src/features/plan/limits.ts`) i plansze `CMModulesLimit`, `CMProjectsLimit`, `CMTravelLimit`.

26.12 nowa marka: nazwa „Humaday”, okrągłe logo oraz krajobraz i asystent z linii zamiast pikseli (59 plansz) i nowa plansza maila `CMMailConfirm`.

26.12 wspólne okno „Wybierz termin” (`CMPickSlot`) do przenoszenia i duplikowania w Kalendarzu, Sporcie i na Dziś, z planszami `CMCalendarBlock`, `CMCalendarWorkout`, `CMSlotMove`, `CMSlotDuplicate`, `CMSlotClash`, `CMSlotFull` (kopia, gdy w tygodniu nie ma wolnej godziny); zmienione `CMSport`, `CMGymSummary` i `CMTodayFlow`.
