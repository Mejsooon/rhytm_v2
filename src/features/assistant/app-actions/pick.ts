// A thing of a short list, pointed at with its reference or in words
import { plain } from "@/features/food/library";
import { Refusal } from "../changes/planned-change";
import { clean, hideAccounts } from "../context/facts";
import { hasRef } from "./core";

export const label = (text: string) => clean(hideAccounts(text));

type Named = { id: string; name: string };

// The reference, else the same name, else the only name that contains it. what: for the sentence when there is none.
export function pick<T extends Named>(list: T[], word: string, what: string, shown: (name: string) => string = clean): T {
  const wanted = plain(word.trim());
  const same = list.filter((x) => plain(x.name.trim()) === wanted);
  const found = /^#[0-9a-f]{8}$/.test(word) ? list.filter((x) => hasRef(x.id, word)) : same.length > 0 ? same : list.filter((x) => plain(x.name).includes(wanted));
  if (found.length === 1) return found[0];
  throw new Refusal(`Nie wiadomo, o co chodzi: „${shown(word)}”. ${what}: ${list.map((x) => `„${shown(x.name)}”`).join(", ") || "nie ma żadnych"}.`);
}
