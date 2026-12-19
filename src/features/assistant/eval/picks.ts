import { SOURCES, type SourceKey } from "../sources";

export const ALL_SOURCES = Object.keys(SOURCES) as SourceKey[];

// must: the sources an answer cannot do without; mustNot: what it plainly does not need. previous: the question and the
// sources of the answer before.
export type PickQuestion = { text: string; must: SourceKey[]; mustNot: SourceKey[]; deep?: true; previous?: { question: string; sources: SourceKey[] } };

const PRIVATE: SourceKey[] = ["money", "sleep", "habits"];
const without = (...needed: SourceKey[]) => PRIVATE.filter((s) => !needed.includes(s));

// Written before the first run
export const PICK_QUESTIONS: PickQuestion[] = [
  // Open, or about several things
  { text: "Co odkładam najczęściej?", must: ["calendar", "projects"], mustNot: ["money", "sleep"] },
  { text: "Jak mi idzie?", must: ["calendar"], mustNot: ["money"] },
  { text: "W czym przesadzam?", must: ["calendar"], mustNot: [] },
  { text: "Jak minął mi tydzień?", must: ["calendar"], mustNot: ["money"] },
  { text: "Na czym powinienem się dziś skupić?", must: ["calendar", "projects"], mustNot: ["money", "sleep"] },
  { text: "Czemu jestem ostatnio taki zmęczony?", must: ["sleep"], mustNot: ["money"] },
  { text: "Podsumuj mój ostatni miesiąc: co idzie dobrze, a co wymaga uwagi?", must: ["calendar"], mustNot: [], deep: true },
  { text: "Podsumuj mi tydzień, ale bez pieniędzy", must: ["calendar"], mustNot: ["money"] },

  // One thing, with Polish forms and without Polish letters
  { text: "Co mam jutro w planie?", must: ["calendar"], mustNot: PRIVATE },
  { text: "O której mam w piątek fryzjera?", must: ["calendar"], mustNot: PRIVATE },
  { text: "Kiedy mam dwie wolne godziny w tym tygodniu?", must: ["calendar"], mustNot: PRIVATE },
  { text: "Które zadania są już po terminie?", must: ["projects"], mustNot: PRIVATE },
  { text: "Czy zdążę z projektem z dronami?", must: ["projects"], mustNot: PRIVATE },
  { text: "Ile zostało mi zadan w projekcie Fanaberia", must: ["projects"], mustNot: PRIVATE },
  { text: "Ile przebiegłem w listopadzie?", must: ["sport"], mustNot: PRIVATE },
  { text: "kiedy ostatnio bylem na silowni", must: ["sport"], mustNot: PRIVATE },
  { text: "Ile średnio śpię?", must: ["sleep"], mustNot: without("sleep") },
  { text: "O której zwykle zasypiam?", must: ["sleep"], mustNot: without("sleep") },
  { text: "Który nawyk idzie mi najgorzej?", must: ["habits"], mustNot: without("habits") },
  { text: "Na co idą moje pieniądze?", must: ["money"], mustNot: without("money") },
  { text: "Ile wydalem na jedzenie w tym miesiacu", must: ["money"], mustNot: without("money") },
  { text: "Kiedy mam najbliższy egzamin?", must: ["learn"], mustNot: PRIVATE },
  { text: "Ile książek przeczytałem w tym roku?", must: ["learn"], mustNot: PRIVATE },
  { text: "Co mamy w planie na drugi dzień wyjazdu do Lizbony?", must: ["travel"], mustNot: PRIVATE },
  { text: "Ile białka zjadłem wczoraj?", must: ["food"], mustNot: PRIVATE },

  // Across sources
  { text: "Czy śpię lepiej, kiedy biegam rano?", must: ["sleep", "sport"], mustNot: without("sleep") },
  { text: "Czy po krótkich nocach robię mniej bloków?", must: ["sleep", "calendar"], mustNot: without("sleep") },
  { text: "Czy jem wystarczająco białka w dni treningowe?", must: ["food", "sport"], mustNot: PRIVATE },
  { text: "Ile treningów mam w kalendarzu w tym tygodniu?", must: ["calendar", "sport"], mustNot: PRIVATE },
  { text: "Czy mam czas na naukę przed testem w czwartek?", must: ["calendar", "learn"], mustNot: PRIVATE },

  // The name of the thing tells little, so only a model or the kind of the command can know
  { text: "Przesuń fryzjera na 17", must: ["calendar"], mustNot: PRIVATE },
  { text: "Przełóż jutrzejszy bieg na sobotę", must: ["sport"], mustNot: PRIVATE },
  { text: "Odhacz medytację", must: ["habits"], mustNot: without("habits") },
  { text: "Dodaj do projektu Fanaberia zadanie: wysłać fakturę", must: ["projects"], mustNot: PRIVATE },
  { text: "Skróć dzisiejszy obiad i zakupy do 30 minut", must: ["calendar"], mustNot: PRIVATE },
  { text: "Fryzjer na 14 proszę", must: ["calendar"], mustNot: PRIVATE },

  // After another question
  { text: "A w zeszłym tygodniu?", must: ["sport"], mustNot: PRIVATE, previous: { question: "Ile biegałem w tym tygodniu?", sources: ["sport"] } },
  { text: "Dlaczego?", must: ["sleep", "calendar"], mustNot: ["money"], previous: { question: "Czy po krótkich nocach robię mniej bloków?", sources: ["sleep", "calendar"] } },
  { text: "A ile wtedy wydałem?", must: ["money"], mustNot: without("money"), previous: { question: "Jak minął mi wyjazd do Lizbony?", sources: ["travel"] } },
  { text: "A co z projektami?", must: ["projects"], mustNot: PRIVATE, previous: { question: "Na co idą moje pieniądze?", sources: ["money"] } },
];
