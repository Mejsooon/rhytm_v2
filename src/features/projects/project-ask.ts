import { refOf } from "@/features/assistant/app-actions/core";

// What the "Zapytaj" mode says about a project in the list or on the board
export const projectAsk = (p: { id: string; title: string }, due: string | null, done: number, total: number) => ({
  "data-ask": "project",
  "data-ask-module": "projects",
  "data-ask-label": p.title,
  "data-ask-detail": `${due ? `termin ${due}` : "bez terminu"} · postęp ${done}/${total}`,
  "data-ask-ref": refOf(p.id),
});
