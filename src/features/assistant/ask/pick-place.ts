import type { AskAbout } from "../store-question";
import { SOURCES, type SourceKey } from "../sources";

export type PlaceKind = "block" | "free" | "task" | "habit" | "project" | "row" | "section";
export type Place = AskAbout & { kind: PlaceKind };

const KINDS: PlaceKind[] = ["block", "free", "task", "habit", "project", "row", "section"];
// The page header (data-ask-keep), dialogs and the "Zapytaj" bar and bubble keep working in the mode. A header inside a
// section is part of the section.
export const KEPT = "[data-ask-keep], [role=dialog], [role=alertdialog], [role=menu], [data-ask-ui]";
const ROW = "main tbody tr, main ul > li, main ol > li";
const SECTION = "main section[aria-labelledby], main section[aria-label]";
const LABEL_CHARS = 48;
const DETAIL_CHARS = 200;
const MODULE_OF_PATH: Record<string, SourceKey> = {
  dzis: "calendar",
  kalendarz: "calendar",
  projekty: "projects",
  sport: "sport",
  nawyki: "habits",
  pieniadze: "money",
  nauka: "learn",
  odzywianie: "food",
  podroze: "travel",
};

// In the mode a press there does nothing of its own
export const isAskable = (target: Element) => !!target.closest("main") && !target.closest(KEPT);

// A row of a table or a list says more than the whole section
export function pickPlace(target: Element): Element | null {
  if (!isAskable(target)) return null;
  return target.closest("main [data-ask]") ?? target.closest(ROW) ?? target.closest(SECTION);
}

// What can be read in the element, piece by piece
function texts(el: Element): string[] {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const found: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.replace(/\s+/g, " ").trim();
    if (text) found.push(text);
  }
  return found;
}

const isSource = (key: string | null | undefined): key is SourceKey => !!key && key in SOURCES;

function sectionLabel(el: Element): string {
  const heading = el.ownerDocument.getElementById(el.getAttribute("aria-labelledby") ?? "");
  const text = heading?.querySelector("b")?.textContent ?? heading?.textContent ?? el.getAttribute("aria-label") ?? "";
  // ":: 02 · Przebieg dnia" in the headings of the mockups
  return text.replace(/^\s*::\s*\d+\s*·\s*/, "").replace(/\s+/g, " ").trim();
}

export function describePlace(el: Element): Place {
  const marked = el.getAttribute("data-ask") as PlaceKind | null;
  const kind: PlaceKind = marked && KINDS.includes(marked) ? marked : el.matches("tr, li") ? "row" : "section";
  const fromMark = el.closest("[data-ask-module]")?.getAttribute("data-ask-module");
  const fromPath = MODULE_OF_PATH[el.ownerDocument.defaultView?.location.pathname.split("/")[1] ?? ""];
  const source = isSource(fromMark) ? fromMark : (fromPath ?? "calendar");
  const [first = "", ...rest] = kind === "section" && !marked ? [sectionLabel(el)] : texts(el);
  const label = (el.getAttribute("data-ask-label")?.trim() || first || "To miejsce").slice(0, LABEL_CHARS);
  const detail = (el.getAttribute("data-ask-detail") ?? (marked ? "" : rest.join(" · "))).trim().slice(0, DETAIL_CHARS);
  const ref = el.getAttribute("data-ask-ref");
  return { kind, module: source, label, ...(detail && { detail }), ...(ref && /^#[0-9a-f]{4,12}$/.test(ref) && { ref }) };
}
