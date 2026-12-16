# Makiety rhytm (wzorzec wyglądu)

**Od 2026-12-10 wiążąca jest kanwa „Rhytm Data Design”** (artefakt `9fcc947b-68e5-40ad-ac3a-fb108e022abb`). W tym katalogu leży jej komplet: 175 plansz na laptopa (stan z 16.12; 9 plansz logowania sprzed 13.12) (bez telefonu), skopiowanych bez zmian. Starsze serie (`S2*`, `NW*`, `C*`, stare `CM*`, telefon `M*`/`MN*`, Trener) usunięto 10.12; są w historii gita.

- Implementacja ma wyglądać i zachowywać się jak te ekrany: czytaj też skrypt na końcu pliku (klasa `Component`), nie tylko zrzut.
- Pod każdą makietą na kanwie jest notatka „… — z czego się składa” (bloki shadcn / ReUI / Kibo / Magic UI). Notatki są tylko na kanwie (`project/canvas.json`).
- Małe pliki (ok. 750 B) to warianty większej makiety: `<dc-import name="…">` z innym propsem (`open`, `mode`, `empty`…).
- `support.js` to lokalny podgląd makiet; `index.html` — lista ekranów po sekcjach kanwy.
- Odświeżenie: pobierz pliki `project/*` z artefaktu i podmień w całości (makiety nie odwołują się już do `/_blob/` ani do `coss/`).
- Zrzut: `pnpm -s mockups:shots <Nazwa…>` (1440 × 900) albo `node .superpowers/shots.mjs docs/design/mockups <katalog> <Nazwa…>`.

## Ekrany według sekcji kanwy

- **Dziś** (18): `CMTodayFlow`, `CMEmptyToday`, `CMTodayEnded`, `CMDaySummary`, `CMMoveBlock`, `CMTodayFree`, `CMTodayPole`, `CMNotifications`, `CMNotificationsEmpty`, `CMHelp`, `CMQuickAdd`, `CMCommandK`, `CMFeedback`, `CMServerError`, `CMPanelNotif`, `CMPanelHelp`, `CMPanelQuick`, `CMPanelCmd`
- **Kalendarz** (10): `CMBlockDialog`, `CMBlockTasks`, `CMCalendar`, `CMCalendarDay`, `CMCalendarMonth`, `CMCalendarRenewal`, `CMCategoryDialog`, `CMDeleteBlockDialog`, `CMScopeDialog`, `CMBlockProject`
- **Sport** (24): `CMActivityWhen`, `CMActivityHow`, `CMGymPlanWhat`, `CMGymPlanRun`, `CMGymPlanWhen`, `CMRunWhen`, `CMRunHow`, `CMRunResultHow`, `CMActivityDialog`, `CMExerciseDetail`, `CMGymLog`, `CMGymPlan`, `CMGymPlanEdit`, `CMGymSummary`, `CMRunDialog`, `CMRunResult`, `CMSport`, `CMSportCalendar`, `CMSportEmpty`, `CMSportPole`, `CMWorkoutTemplates`, `CMRunStats`, `CMExercises`, `CMExerciseNew`
- **Nawyki i sen** (7): `CMHabits`, `CMHabitDetail`, `CMHabitDialog`, `CMSleepDialog`, `CMHabitsEmpty`, `CMHabitsArchive`, `CMHabitReading`
- **Pieniądze** (9): `CMMoney`, `CMMoneySubs`, `CMMoneyAdd`, `CMMoneySubsAdd`, `CMMoneySubsCards`, `CMMoneyAccount`, `CMMoneyTransfer`, `CMMoneyCategory`, `CMMoneyPrev`
- **Nauka** (12): `CMLearnBooks`, `CMLearnCourses`, `CMLearnBooksTable`, `CMLearnBooksAdd`, `CMLearnBooksFinish`, `CMLearnCourseSheet`, `CMLearnCoursesAdd`, `CMLearnCoursesList`, `CMLearnCoursesBlocks`, `CMLearnCoursesNoRead`, `CMLearnCourseTerm`, `CMLearnBooksGenres`
- **Projekty** (11): `CMProjects`, `CMProject`, `CMProjectsBoard`, `CMProjectsAdd`, `CMProjectList`, `CMProjectTask`, `CMProjectEdit`, `CMProjectsBlocks`, `CMProjectsFinish`, `CMProjectsKeep`, `CMProjectsAreas`
- **Hasła** (6): `CMPasswords`, `CMVaultLocked`, `CMVaultSetup`, `CMVaultReset`, `CMPasswordAdd`, `CMPasswordCategories`
- **Odżywianie** (10): `CMNutrition`, `CMNutritionPlan`, `CMNutritionRecipes`, `CMNutritionAdd`, `CMNutritionRecipe`, `CMNutritionRecipeAdd`, `CMNutritionProduct`, `CMNutritionPending`, `CMNutritionPlanNext`, `CMNutritionPlanCopied`
- **Podróże** (12): `CMTravel`, `CMTravelAdd`, `CMTravelEmpty`, `CMTravelDelete`, `CMTrip`, `CMTripNew`, `CMTripEdit`, `CMTripBooking`, `CMTripDeposit`, `CMTripPoint`, `CMTripPlace`, `CMTripPacking`; ślady wyjazdu: `CMCalendarTrip`, `CMTodayTripSoon`, `CMTodayTripFly`, `CMTodayTrip`
- **Strony** (24 i 4 osadzane komponenty: `CMEditor`, `CMRowEditor`, `CMDatabase`, `CMIconPicker`): `CMPage`, `CMPageRows`, `CMPageRow`, `CMPageRowFull`, `CMPageColumn`, `CMPageColumnEdit`, `CMPageNumber`, `CMPageWide`, `CMPageFilter`, `CMPageViews`, `CMPageBulk`, `CMPageImport`, `CMPageCards`, `CMPageBoard`, `CMPageFilms`, `CMPageEmpty`, `CMPageNew`, `CMPageSlash`, `CMPageFormat`, `CMPageBlock`, `CMPageIcon`, `CMPageList`, `CMPageCal`, `CMPageViewSet`
- **Ustawienia i Kosz** (9): `CMSettings`, `CMSettingsAccount`, `CMSettingsPlan`, `CMSettingsPlanPro`, `CMSettingsNotifications`, `CMSettingsCalendar`, `CMSettingsVault`, `CMTrash`, `CMTrashEmpty`
- **Logowanie i Onboarding** (22): `CMOnboarding`, `CMOnboardingModules`, `CMOnboardingCalendar`, `CMOnboardingToday`, `CMOnboardingNotify`, `CMOnboardingDone`, `CMLoginBoard`, `CMLoginBoardError`, `CMLoginBoardLocked`, `CMRegisterBoard`, `CMRegisterCodeBoard`, `CMRegisterCodeExpiredBoard`, `CMForgotBoard`, `CMEmailConfirmedBoard`, `CMAccountDeletionBoard`, `CMLoginRunner`, `CMRegisterRunner`, `CMRegisterCodeRunner`, `CMRegisterCodeExpiredRunner`, `CMForgotRunner`, `CMEmailConfirmedRunner`, `CMAccountDeletionRunner`
