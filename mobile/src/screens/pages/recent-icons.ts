import { parseIcon } from "@/features/pages/icons";

import { storage } from "~/auth/storage";

type Kind = "lucide" | "emoji";
type Recent = Record<Kind, string[]>;
export const NO_RECENT: Recent = { lucide: [], emoji: [] };
const MOST = 18;
// Goes away on signing out, together with the copies of the screens
const FILE = "screen-recent-icons";

export async function readRecent(): Promise<Recent> {
  try {
    const saved = JSON.parse((await storage.getItem(FILE)) ?? "{}") as Partial<Record<Kind, unknown>>;
    const known = (kind: Kind) => {
      const list = saved[kind];
      return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string" && parseIcon(`${kind}:${id}`) !== null).slice(0, MOST) : [];
    };
    return { lucide: known("lucide"), emoji: known("emoji") };
  } catch {
    return NO_RECENT;
  }
}

export async function rememberIcon(kind: Kind, id: string): Promise<void> {
  const recent = await readRecent();
  await storage.setItem(FILE, JSON.stringify({ ...recent, [kind]: [id, ...recent[kind].filter((one) => one !== id)].slice(0, MOST) })).catch(() => {});
}
