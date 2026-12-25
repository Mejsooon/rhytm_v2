import { useIsFocused, useRouter } from "expo-router";
import Bug from "lucide-react-native/icons/bug";
import Hand from "lucide-react-native/icons/hand";
import ListChecks from "lucide-react-native/icons/list-checks";
import MessageCircle from "lucide-react-native/icons/message-circle";
import Sparkles from "lucide-react-native/icons/sparkles";
import { Linking, StyleSheet } from "react-native";

import { ORIGIN } from "~/api/call";
import { run } from "~/auth/session";
import { CardList } from "~/components/card";
import { Txt } from "~/components/text";
import { useScreen } from "~/data/screens";
import { SAVE_ERROR, useSend } from "~/data/use-send";
import { Page } from "~/screens/settings/provider";
import { SettingRow } from "~/screens/settings/rows";
import { firstStepsOf } from "~/screens/today/starts";
import { colors } from "~/theme";

import { APP_VERSION } from "./device";
import { useFeedback } from "./feedback";
import { HelpGroup, HelpRow, type Look } from "./parts";
import { useHasNews } from "./seen-news";

const LOOKS = {
  idea: { Icon: MessageCircle, background: "#ecf5ee", color: "#2f5239" },
  bug: { Icon: Bug, background: "#fff1e8", color: "#9a3412" },
  news: { Icon: Sparkles, background: "#fdf4d7", color: "#7a5a06" },
  steps: { Icon: ListChecks, background: "#eef2fd", color: "#2643a8" },
  gestures: { Icon: Hand, background: "#f3effe", color: "#5b21b6" },
} satisfies Record<string, Look>;
const DRAFT = "masz szkic wiadomości";

export function HelpScreen() {
  const router = useRouter();
  const hasNews = useHasNews(useIsFocused());
  const { draft, write, sheet } = useFeedback();
  // The same copy as on "Dziś"
  const { data: today, refresh } = useScreen("today");
  const { send } = useSend(refresh, SAVE_ERROR);
  const steps = today && firstStepsOf(today);
  const hasBugDraft = draft === "bug";

  const showSteps = () => void send(() => run("setFirstStepsHidden", false), () => router.navigate("/dzis"));
  const openPage = (path: string) => () => void Linking.openURL(`${ORIGIN}${path}`);
  return (
    <>
      <Page title="Pomoc i opinie">
        <HelpGroup title="Napisz do nas">
          <HelpRow title="Zaproponuj zmianę" detail={draft && !hasBugDraft ? DRAFT : "czytamy każdą opinię"} look={LOOKS.idea} onPress={() => write(draft === "other" ? "other" : "idea")} />
          <HelpRow title="Zgłoś błąd" detail={hasBugDraft ? DRAFT : "coś działa nie tak, jak powinno"} look={LOOKS.bug} onPress={() => write("bug")} />
        </HelpGroup>
        <HelpGroup title="Poznaj rhytm">
          <HelpRow title="Co nowego" isNew={hasNews} look={LOOKS.news} onPress={() => router.navigate("/moduly/pomoc/nowosci")} />
          <HelpRow title="Pierwsze kroki" value={steps ? `${steps.doneCount} z ${steps.steps.length}` : undefined} look={LOOKS.steps} onPress={showSteps} />
          <HelpRow title="Gesty" look={LOOKS.gestures} onPress={() => router.navigate("/moduly/pomoc/gesty")} />
        </HelpGroup>
        <CardList>
          <SettingRow key="terms" title="Regulamin" onPress={openPage("/regulamin")} />
          <SettingRow key="privacy" title="Prywatność" onPress={openPage("/prywatnosc")} />
        </CardList>
        <Txt variant="secondary" color={colors.secondary} style={styles.version}>{`Rhytm, wersja ${APP_VERSION}`}</Txt>
      </Page>
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({ version: { textAlign: "center", paddingTop: 18 } });
