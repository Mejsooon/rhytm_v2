import type { LucideIcon } from "lucide-react-native";
import Apple from "lucide-react-native/icons/apple";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Folder from "lucide-react-native/icons/folder";
import GraduationCap from "lucide-react-native/icons/graduation-cap";
import Plane from "lucide-react-native/icons/plane";
import Wallet from "lucide-react-native/icons/wallet";

import type { TileKey } from "@/features/modules/model";

import type { Shade } from "./model";

type Look = { Icon: LucideIcon; background: string; color: string; shades: Record<Exclude<Shade, "risk" | "none">, string> };

export const LOOKS: Record<TileKey, Look> = {
  sport: { Icon: Dumbbell, background: "#fbe9df", color: "#8a3f16", shades: { strong: "#8a3f16", main: "#e09a72", light: "#f6d9c8" } },
  pieniadze: { Icon: Wallet, background: "#e4efe6", color: "#2f5239", shades: { strong: "#2f5239", main: "#6b9a78", light: "#dbe8de" } },
  nauka: { Icon: GraduationCap, background: "#e2e8f7", color: "#2b437f", shades: { strong: "#2b437f", main: "#7b93d6", light: "#dfe5f5" } },
  projekty: { Icon: Folder, background: "#e9e9ea", color: "#3f3f46", shades: { strong: "#3f3f46", main: "#8b8b94", light: "#c9c9cd" } },
  podroze: { Icon: Plane, background: "#dfeeee", color: "#235a61", shades: { strong: "#235a61", main: "#6ba3a9", light: "#a9cbce" } },
  odzywianie: { Icon: Apple, background: "#eaf1d9", color: "#4a5d1c", shades: { strong: "#4a5d1c", main: "#8aa05a", light: "#c3d1a1" } },
};
export const VAULT = { background: "#efece6", color: "#5d5347" };
export const shadeOf = (key: TileKey, shade: Shade) => (shade === "none" ? "#ececeb" : shade === "risk" ? "#d98a3d" : LOOKS[key].shades[shade]);
export const TONES = { now: "#b54708", risk: "#a34a07" };
