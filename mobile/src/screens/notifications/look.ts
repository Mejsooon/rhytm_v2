import type { LucideIcon } from "lucide-react-native";
import Bell from "lucide-react-native/icons/bell";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import CreditCard from "lucide-react-native/icons/credit-card";
import Folder from "lucide-react-native/icons/folder";
import Footprints from "lucide-react-native/icons/footprints";
import ListChecks from "lucide-react-native/icons/list-checks";
import Moon from "lucide-react-native/icons/moon";
import Plane from "lucide-react-native/icons/plane";
import Sun from "lucide-react-native/icons/sun";
import Trophy from "lucide-react-native/icons/trophy";
import Utensils from "lucide-react-native/icons/utensils";
import Wallet from "lucide-react-native/icons/wallet";

type Look = { Icon: LucideIcon; background: string; color: string };

const BLUE = { background: "#eef2fd", color: "#2643a8" };
const PURPLE = { background: "#f3effe", color: "#5b21b6" };
const ORANGE = { background: "#fff1e8", color: "#9a3412" };
const GREEN = { background: "#ecf5ee", color: "#2f5239" };
const YELLOW = { background: "#fdf4d7", color: "#7a5a06" };
const LOOKS: Record<string, Look> = {
  block: { Icon: CalendarDays, ...BLUE },
  ask: { Icon: CalendarDays, ...BLUE },
  habit: { Icon: ListChecks, ...GREEN },
  streak: { Icon: ListChecks, ...GREEN },
  bedtime: { Icon: Moon, ...GREEN },
  renewal: { Icon: CreditCard, ...PURPLE },
  renewed: { Icon: CreditCard, ...PURPLE },
  payment: { Icon: CreditCard, ...PURPLE },
  flight: { Icon: Plane, ...PURPLE },
  checkin: { Icon: Plane, ...PURPLE },
  sport: { Icon: Footprints, ...ORANGE },
  week: { Icon: Footprints, ...ORANGE },
  risk: { Icon: Folder, ...ORANGE },
  meal: { Icon: Utensils, ...ORANGE },
  record: { Icon: Trophy, ...YELLOW },
  today: { Icon: Sun, ...YELLOW },
  summary: { Icon: Moon, ...BLUE },
  limit: { Icon: Wallet, ...YELLOW },
};
// A kind that only a newer server knows
const OTHER: Look = { Icon: Bell, background: "#ececeb", color: "#18181b" };

export const kindLook = (kind: string): Look => LOOKS[kind] ?? OTHER;
