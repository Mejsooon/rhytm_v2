# Makiety rhytm (wzorzec wyglądu)

**Od 2026-12-10 wiążąca jest kanwa „Rhytm Data Design”** (artefakt `9fcc947b-68e5-40ad-ac3a-fb108e022abb`). W tym katalogu leży jej komplet: 126 ekranów na laptopa (bez telefonu), skopiowanych bez zmian. Starsze serie (`S2*`, `NW*`, `C*`, stare `CM*`, telefon `M*`/`MN*`, Trener) usunięto 10.12; są w historii gita.

- Implementacja ma wyglądać i zachowywać się jak te ekrany: czytaj też skrypt na końcu pliku (klasa `Component`), nie tylko zrzut.
- Pod każdą makietą na kanwie jest notatka „… — z czego się składa” (bloki shadcn / ReUI / Kibo / Magic UI). Notatki są tylko na kanwie (`project/canvas.json`).
- Małe pliki (ok. 750 B) to warianty większej makiety: `<dc-import name="…">` z innym propsem (`open`, `mode`, `empty`…).
- `support.js` to lokalny podgląd makiet; `index.html` — lista ekranów po sekcjach kanwy.
- Odświeżenie: pobierz pliki `project/*` z artefaktu i podmień w całości (makiety nie odwołują się już do `/_blob/` ani do `coss/`).
- Zrzut: `pnpm -s mockups:shots <Nazwa…>` (1440 × 900) albo `node .superpowers/shots.mjs docs/design/mockups <katalog> <Nazwa…>`.

## Ekrany według sekcji kanwy

- **Dziś** (18): `CMTodayFlow`, `CMEmptyToday`, `CMTodayEnded`, `CMDaySummary`, `CMMoveBlock`, `CMTodayFree`, `CMTodayPole`, `CMNotifications`, `CMNotificationsEmpty`, `CMHelp`, `CMQuickAdd`, `CMCommandK`, `CMFeedback`, `CMServerError`, `CMPanelNotif`, `CMPanelHelp`, `CMPanelQuick`, `CMPanelCmd`
- **Kalendarz** (8): `CMCalendar`, `CMCalendarDay`, `CMCalendarMonth`, `CMBlockDialog`, `CMScopeDialog`, `CMCategoryDialog`, `CMCalendarRenewal`, `CMDeleteBlockDialog`
- **Sport** (14): `CMSport`, `CMSportCalendar`, `CMRunDialog`, `CMGymLog`, `CMExerciseDetail`, `CMWorkoutTemplates`, `CMActivityDialog`, `CMGymSummary`, `CMSportEmpty`, `CMGymPlan`, `CMGymPlanEdit`, `CMSportPole`, `CMRunResult`, `CMRunStats`
- **Nawyki i sen** (7): `CMHabits`, `CMHabitDetail`, `CMHabitDialog`, `CMHabitReading`, `CMSleepDialog`, `CMHabitsEmpty`, `CMHabitsArchive`
- **Pieniądze** (9): `CMMoney`, `CMMoneyPrev`, `CMMoneySubs`, `CMMoneyAdd`, `CMMoneyTransfer`, `CMMoneyAccount`, `CMMoneyCategory`, `CMMoneySubsAdd`, `CMMoneySubsCards`
- **Nauka** (12): `CMLearnBooks`, `CMLearnCourses`, `CMLearnBooksTable`, `CMLearnBooksAdd`, `CMLearnBooksFinish`, `CMLearnBooksGenres`, `CMLearnCourseSheet`, `CMLearnCourseTerm`, `CMLearnCoursesAdd`, `CMLearnCoursesBlocks`, `CMLearnCoursesList`, `CMLearnCoursesNoRead`
- **Projekty** (7): `CMProjects`, `CMProject`, `CMProjectsBoard`, `CMProjectsAdd`, `CMProjectList`, `CMProjectTask`, `CMProjectEdit`
- **Hasła** (5): `CMPasswords`, `CMVaultLocked`, `CMVaultSetup`, `CMVaultReset`, `CMPasswordAdd`
- **Odżywianie** (7): `CMNutrition`, `CMNutritionPlan`, `CMNutritionRecipes`, `CMNutritionAdd`, `CMNutritionRecipe`, `CMNutritionRecipeAdd`, `CMNutritionProduct`
- **Podróże** (6): `CMTravel`, `CMTrip`, `CMTravelAdd`, `CMTripBooking`, `CMTripPacking`, `CMTripEdit`
- **Strony** (7): `CMPage`, `CMPageCards`, `CMPageBoard`, `CMPageFilms`, `CMPageEmpty`, `CMPageNew`, `CMPageColumn`
- **Ustawienia i Kosz** (9): `CMSettings`, `CMSettingsAccount`, `CMSettingsPlan`, `CMSettingsPlanPro`, `CMSettingsNotifications`, `CMSettingsCalendar`, `CMSettingsVault`, `CMTrash`, `CMTrashEmpty`
- **Logowanie i Onboarding** (17): `CMOnboarding`, `CMOnboardingModules`, `CMOnboardingCalendar`, `CMOnboardingToday`, `CMOnboardingNotify`, `CMOnboardingDone`, `CMLoginBoard`, `CMLoginBoardError`, `CMLoginBoardLocked`, `CMLoginRunner`, `CMRegisterRunner`, `CMRegisterBoard`, `CMRegisterCodeBoard`, `CMRegisterCodeExpiredBoard`, `CMForgotBoard`, `CMEmailConfirmedBoard`, `CMAccountDeletionBoard`
