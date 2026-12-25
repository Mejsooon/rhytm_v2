import type { LucideIcon } from "lucide-react-native";
import Activity from "lucide-react-native/icons/activity";
import Apple from "lucide-react-native/icons/apple";
import Bed from "lucide-react-native/icons/bed";
import Bike from "lucide-react-native/icons/bike";
import Book from "lucide-react-native/icons/book";
import BookOpen from "lucide-react-native/icons/book-open";
import Bookmark from "lucide-react-native/icons/bookmark";
import Brain from "lucide-react-native/icons/brain";
import Briefcase from "lucide-react-native/icons/briefcase";
import Calendar from "lucide-react-native/icons/calendar";
import Camera from "lucide-react-native/icons/camera";
import Car from "lucide-react-native/icons/car";
import ChartColumn from "lucide-react-native/icons/chart-column";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Clapperboard from "lucide-react-native/icons/clapperboard";
import Coffee from "lucide-react-native/icons/coffee";
import Coins from "lucide-react-native/icons/coins";
import Dog from "lucide-react-native/icons/dog";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Earth from "lucide-react-native/icons/earth";
import FileText from "lucide-react-native/icons/file-text";
import Flag from "lucide-react-native/icons/flag";
import Flame from "lucide-react-native/icons/flame";
import Flower2 from "lucide-react-native/icons/flower-2";
import Folder from "lucide-react-native/icons/folder";
import FolderArchive from "lucide-react-native/icons/folder-archive";
import Footprints from "lucide-react-native/icons/footprints";
import Gamepad2 from "lucide-react-native/icons/gamepad-2";
import Gift from "lucide-react-native/icons/gift";
import Globe from "lucide-react-native/icons/globe";
import GraduationCap from "lucide-react-native/icons/graduation-cap";
import Heart from "lucide-react-native/icons/heart";
import House from "lucide-react-native/icons/house";
import Key from "lucide-react-native/icons/key";
import Laptop from "lucide-react-native/icons/laptop";
import Lightbulb from "lucide-react-native/icons/lightbulb";
import Lock from "lucide-react-native/icons/lock";
import Moon from "lucide-react-native/icons/moon";
import Music from "lucide-react-native/icons/music";
import NotebookPen from "lucide-react-native/icons/notebook-pen";
import Package from "lucide-react-native/icons/package";
import Palette from "lucide-react-native/icons/palette";
import PartyPopper from "lucide-react-native/icons/party-popper";
import Pizza from "lucide-react-native/icons/pizza";
import Plane from "lucide-react-native/icons/plane";
import Receipt from "lucide-react-native/icons/receipt";
import Rocket from "lucide-react-native/icons/rocket";
import Settings from "lucide-react-native/icons/settings";
import ShoppingCart from "lucide-react-native/icons/shopping-cart";
import Smile from "lucide-react-native/icons/smile";
import Sprout from "lucide-react-native/icons/sprout";
import Star from "lucide-react-native/icons/star";
import Sun from "lucide-react-native/icons/sun";
import Table from "lucide-react-native/icons/table";
import Target from "lucide-react-native/icons/target";
import TrendingUp from "lucide-react-native/icons/trending-up";
import Trophy from "lucide-react-native/icons/trophy";
import User from "lucide-react-native/icons/user";
import Users from "lucide-react-native/icons/users";
import Wallet from "lucide-react-native/icons/wallet";
import Wrench from "lucide-react-native/icons/wrench";
import Zap from "lucide-react-native/icons/zap";
import { Image, StyleSheet, View } from "react-native";

import { ICON_COLORS, parseIcon } from "@/features/pages/icons";
import type { PhoneFiles } from "@/features/phone/contract";

import { Txt } from "~/components/text";

// shortcut: only the recommended icons, others show as a document; a full set needs all of Lucide in the app
const ICONS: Record<string, LucideIcon> = {
  "book-open": BookOpen,
  book: Book,
  "notebook-pen": NotebookPen,
  folder: Folder,
  "folder-archive": FolderArchive,
  briefcase: Briefcase,
  laptop: Laptop,
  globe: Globe,
  rocket: Rocket,
  target: Target,
  lightbulb: Lightbulb,
  brain: Brain,
  "graduation-cap": GraduationCap,
  calendar: Calendar,
  "circle-check": CircleCheck,
  star: Star,
  heart: Heart,
  dumbbell: Dumbbell,
  footprints: Footprints,
  bike: Bike,
  "flower-2": Flower2,
  bed: Bed,
  apple: Apple,
  coffee: Coffee,
  pizza: Pizza,
  clapperboard: Clapperboard,
  music: Music,
  "gamepad-2": Gamepad2,
  camera: Camera,
  palette: Palette,
  plane: Plane,
  house: House,
  car: Car,
  sprout: Sprout,
  flame: Flame,
  zap: Zap,
  coins: Coins,
  wallet: Wallet,
  lock: Lock,
  key: Key,
  "shopping-cart": ShoppingCart,
  gift: Gift,
  users: Users,
  user: User,
  "trending-up": TrendingUp,
  "chart-column": ChartColumn,
  wrench: Wrench,
  settings: Settings,
  trophy: Trophy,
  earth: Earth,
  sun: Sun,
  moon: Moon,
  dog: Dog,
  "party-popper": PartyPopper,
  package: Package,
  receipt: Receipt,
  table: Table,
  bookmark: Bookmark,
  "file-text": FileText,
  activity: Activity,
  smile: Smile,
  flag: Flag,
};

type Props = { icon: string; color?: string; files: PhoneFiles; size: number; empty?: React.ReactNode; wrap?: (icon: React.ReactNode) => React.ReactNode };
// `empty`: in place of a missing one; `wrap`: around the others
export function PageIcon({ icon, color, files, size, empty = null, wrap = (drawn) => drawn }: Props) {
  const parsed = parseIcon(icon, color);
  if (!parsed) return empty;
  if (parsed.kind === "emoji") {
    return wrap(
      <Txt maxFontSizeMultiplier={1} style={{ fontSize: size, lineHeight: Math.round(size * 1.25), letterSpacing: 0 }}>
        {parsed.char}
      </Txt>,
    );
  }
  if (parsed.kind === "own") return files[parsed.path] ? wrap(<Image source={{ uri: files[parsed.path] }} accessible={false} resizeMode="contain" style={{ width: size, height: size }} />) : empty;
  const Icon = ICONS[parsed.name] ?? FileText;
  return wrap(<Icon size={size} color={ICON_COLORS[parsed.color].color} />);
}

// The gray square before a name
export function IconTile({ icon, color, files }: { icon: string; color?: string; files: PhoneFiles }) {
  return (
    <View style={styles.tile} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <PageIcon icon={icon} color={color} files={files} size={22} empty={<FileText size={20} color="#5f5f67" />} />
    </View>
  );
}

const styles = StyleSheet.create({ tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f1ef" } });
