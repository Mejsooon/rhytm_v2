import Bell from "lucide-react-native/icons/bell";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import CircleQuestionMark from "lucide-react-native/icons/circle-question-mark";
import Crown from "lucide-react-native/icons/crown";
import Footprints from "lucide-react-native/icons/footprints";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import type { LucideIcon } from "lucide-react-native";
import Palette from "lucide-react-native/icons/palette";
import Sparkles from "lucide-react-native/icons/sparkles";
import Trash2 from "lucide-react-native/icons/trash-2";
import Target from "lucide-react-native/icons/target";
import UserRound from "lucide-react-native/icons/user-round";
import { type Href, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { planLabel } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";

import { useAccount } from "~/auth/session";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useSignOut } from "~/screens/changes/sign-out";
import { colors, shadow } from "~/theme";
import { useVault } from "~/vault/vault";

import { Avatar } from "./avatar";
import { useSettings } from "./provider";
import { ButtonRow, Group, IconTile, SettingRow, type Tint } from "./rows";
import { Confirm, useSheet } from "./sheets";
import { useThisPhone } from "./this-phone";

const INSET = 66;
const PUSH_TEXT = { on: "włączone", off: "wyłączone", blocked: "zablokowane", unknown: undefined };

export function SettingsScreen() {
  const router = useRouter();
  const toast = useToast();
  const account = useAccount();
  const { data, refresh } = useSettings();
  const { signOut, question, hasUnsent } = useSignOut();
  const { show, close, sheet } = useSheet();
  const { status } = useThisPhone(data.notifications.devices, refresh);
  const vault = useVault();
  const { name } = data.profile;
  const email = account.status === "in" ? account.email : "";
  const full = data.fullLimits.length > 0 ? `${data.fullLimits.slice(0, 2).join(" i ")}${data.fullLimits.length > 2 ? ` i ${data.fullLimits.length - 2} inne` : ""} na limicie` : undefined;
  const sports = Object.values(data.sports).filter(({ on }) => on).length;

  const notYet = (what: string) => () => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);
  const row = (title: string, Icon: LucideIcon, tint: Tint, to: Href | (() => void), more: { value?: string; detail?: string } = {}) => (
    <SettingRow key={title} title={title} leading={<IconTile Icon={Icon} tint={tint} />} onPress={typeof to === "function" ? to : () => router.navigate(to)} {...more} />
  );
  // Unsent changes have a question of their own
  const askSignOut = () =>
    hasUnsent
      ? signOut()
      : show({
          title: "Wylogować się?",
          subtitle: "Dane są zapisane na koncie. Sejf zablokuje się na tym telefonie.",
          body: <Confirm label="Wyloguj" onConfirm={() => (close(), signOut())} />,
        });

  return (
    <>
      <Place title="Ustawienia" left={<BackPill label="Moduły" accessibilityLabel="Wróć: Moduły" onPress={() => router.dismissTo("/moduly")} />}>
        <Press accessibilityLabel={`Profil: ${name}`} onPress={() => router.navigate("/moduly/ustawienia/profil")} style={styles.profile}>
          <Avatar name={name} url={data.avatarUrl} size={60} />
          <View style={styles.who}>
            <Txt variant="sheetTitle" numberOfLines={1}>
              {name}
            </Txt>
            <Txt color={colors.secondary} numberOfLines={1} style={styles.email}>
              {email}
            </Txt>
          </View>
          <ChevronRight size={18} color={colors.chevron} />
        </Press>
        <Group inset={INSET}>{row("Plan", Crown, "gold", notYet("Plan"), { value: data.plan ? planLabel[data.plan] : undefined, detail: full })}</Group>
        <Group inset={INSET}>
          {row("Cele", Target, "green", "/moduly/ustawienia/cele")}
          {data.hasHealth && row("Twój sport", Footprints, "orange", "/moduly/ustawienia/sport", { value: plPlural(sports, "włączony", "włączone", "włączonych") })}
          {row("Wygląd i region", Palette, "purple", "/moduly/ustawienia/wyglad")}
        </Group>
        <Group inset={INSET}>
          {row("Powiadomienia", Bell, "pink", "/moduly/ustawienia/powiadomienia", { value: PUSH_TEXT[status] })}
          {row("Kalendarz", CalendarDays, "blue", "/moduly/ustawienia/kalendarz")}
          {data.assistant && row("Asystent", Sparkles, "gray", "/moduly/ustawienia/asystent", { value: data.assistant.hasConsent ? undefined : "bez zgody" })}
          {row("Sejf", LockKeyhole, "sea", "/moduly/ustawienia/sejf", { value: vault.status === "unlocked" ? "odblokowany" : vault.status === "locked" ? "zablokowany" : undefined })}
        </Group>
        <Group inset={INSET}>
          {row("Konto i bezpieczeństwo", UserRound, "green", "/moduly/ustawienia/konto")}
          {row("Kosz", Trash2, "gray", "/moduly/kosz", { value: data.trash ? String(data.trash) : undefined })}
        </Group>
        <Group inset={INSET}>{row("Pomoc i opinie", CircleQuestionMark, "gray", "/moduly/pomoc")}</Group>
        <Group>
          <ButtonRow isDanger label="Wyloguj" onPress={askSignOut} />
        </Group>
      </Place>
      {sheet}
      {question}
    </>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, marginBottom: 24, borderRadius: 28, backgroundColor: colors.card, boxShadow: shadow.card },
  who: { flex: 1, minWidth: 0 },
  email: { fontSize: 15, lineHeight: 20 },
});
