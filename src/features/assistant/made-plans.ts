// The plans that the assistant can make, for the web and the phone. text: the question that asks for one
import type { ChangeModule, SourceKey } from "./sources";

export const PLANS: { module: ChangeModule; name: string; description: string; text: string; sources: SourceKey[] }[] = [
  { module: "calendar", name: "Tydzień", description: "bloki w wolnych miejscach Kalendarza", text: "Ułóż mi następny tydzień", sources: ["calendar", "projects"] },
  { module: "sport", name: "Trening", description: "4 tygodnie biegania albo siłowni", text: "Ułóż mi plan treningu na 4 tygodnie", sources: ["sport", "calendar"] },
  { module: "food", name: "Jadłospis", description: "7 dni z Twoich przepisów", text: "Ułóż mi jadłospis na przyszły tydzień", sources: ["food", "sport"] },
];
