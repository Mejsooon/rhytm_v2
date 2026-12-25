import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import Ban from "lucide-react-native/icons/ban";
import { StyleSheet, View } from "react-native";

import type { PhonePageView } from "@/features/phone/contract";
import { LIMIT_INFO } from "@/features/plan/limits";

import { ORIGIN } from "~/api/call";
import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { Press } from "~/components/press";
import { useToast } from "~/components/toast";
import { SavedToggle } from "~/components/toggle";
import { tellStale } from "~/data/changes";
import { useScreen } from "~/data/screens";
import { type Reply, useSend } from "~/data/use-send";
import { colors } from "~/theme";

import { COVERS, SLOPE } from "./covers";
import { ActionRow, GroupTitle } from "./look";
import { deleteText, movedPages, nameOf } from "./model";
import { type PagesSheet, usePages } from "./provider";

type Page = { data: PhonePageView; refresh: () => Promise<void>; onGone: () => void };
export const pageSheet = (page: Page): PagesSheet => ({ title: nameOf(page.data.page), body: <PageOptions {...page} /> });
const deleteSheet = (page: Page): PagesSheet => {
  const { databases, subpages } = page.data;
  return {
    title: `Usunąć stronę „${nameOf(page.data.page)}”?`,
    subtitle: deleteText({ rows: databases.reduce((sum, { rows }) => sum + rows.length, 0), hasSubpages: subpages.length > 0, hasCalendar: databases.some(({ fields }) => fields.some(({ type, config }) => type === "date" && config.show_in_calendar === true)) }),
    body: <DeletePage {...page} />,
  };
};
const { limit } = LIMIT_INFO.pages;
export const limitSheet = (): PagesSheet => ({ title: `Masz już ${limit} bazy danych`, subtitle: "Tyle mieści plan Free. Wszystkie zostają i nadal możesz je zmieniać. W Pro nie ma limitu.", body: <LimitBody /> });

function LimitBody() {
  const { close, notYet } = usePages();
  return (
    <Button
      label="Zobacz plany"
      onPress={() => {
        close();
        notYet("Porównanie planów");
      }}
    />
  );
}

// Opens the sheet when the plan has no place for one more database
export function useLimit() {
  const { open } = usePages();
  return (result: Reply) => {
    if (!("limit" in result) || result.limit !== "pages") return false;
    open(limitSheet());
    return true;
  };
}

function PageOptions(props: Page) {
  // What the screen passed was right when the sheet opened
  const live = useScreen("page", props.data.page.id);
  const data = live.data ?? props.data;
  const { page } = data;
  const { open, close } = usePages();
  const toast = useToast();
  const list = useScreen("pages");
  const { send, submit } = useSend(async () => void (await Promise.all([props.refresh(), live.refresh(), list.refresh()])), "Nie wiadomo, czy kopia powstała. Sprawdź na liście stron.", useLimit());
  const pages = list.data?.pages ?? [];
  const copy = () =>
    void Clipboard.setStringAsync(`${ORIGIN}/strony/${page.id}`).then(
      () => toast("Skopiowano link do strony"),
      () => toast("Nie udało się skopiować."),
    );
  const cover = (number: number | null) => {
    if (number !== page.cover) void send(() => run("updatePage", page.id, { cover: number }), undefined, { waits: true, noRetry: true });
  };
  const order = (by: -1 | 1) => {
    const ids = movedPages(pages, page.id, by);
    if (!ids) return null;
    return () => void submit(() => run("reorderPages", ids), () => toast(by < 0 ? "Przeniesiono wyżej" : "Przeniesiono niżej"), { onFresh: () => {}, noRetry: true });
  };
  const up = order(-1);
  const down = order(1);
  return (
    <>
      <GroupTitle>Okładka</GroupTitle>
      <View accessibilityRole="radiogroup" accessibilityLabel="Okładka" style={styles.covers}>
        <Press accessibilityRole="radio" accessibilityLabel="Bez okładki" accessibilityState={{ checked: page.cover === null }} onPress={() => cover(null)} containerStyle={styles.place} style={[styles.cover, styles.none, page.cover === null && styles.chosen]}>
          <Ban size={20} color={colors.secondary} />
        </Press>
        {COVERS.map(({ name, colors: tones }, i) => (
          <Press key={name} accessibilityRole="radio" accessibilityLabel={`Okładka ${name}`} accessibilityState={{ checked: page.cover === i + 1 }} onPress={() => cover(i + 1)} containerStyle={styles.place} style={[styles.cover, page.cover === i + 1 && styles.chosen]}>
            <LinearGradient colors={tones} {...SLOPE} style={[StyleSheet.absoluteFill, styles.tone]} />
          </Press>
        ))}
      </View>
      <CardList>
        <SavedToggle key="favorite" inCard label="Ulubiona" detail={() => "pierwsza na liście stron"} isOn={page.favorite} onSave={(isOn) => send(() => run("setFavorite", page.id, isOn), undefined, { waits: true, noRetry: true })} />
        <ActionRow
          key="link"
          label="Kopiuj link"
          onPress={() => {
            close();
            copy();
          }}
        />
        {up && <ActionRow key="up" label="Przenieś wyżej" onPress={up} />}
        {down && <ActionRow key="down" label="Przenieś niżej" onPress={down} />}
        <ActionRow
          key="copy"
          label="Duplikuj"
          onPress={() =>
            void submit(
              () => run("duplicatePage", page.id),
              () => {
                close();
                toast("Utworzono kopię");
              },
              { once: true },
            )
          }
        />
        <ActionRow key="delete" isDanger label="Przenieś do Kosza" onPress={() => open(deleteSheet({ ...props, data }))} />
      </CardList>
    </>
  );
}

function DeletePage({ data: { page }, onGone }: Page) {
  const { close } = usePages();
  const toast = useToast();
  // The page is left at once, so there is nothing to load again
  const { submit, undoing } = useSend(async () => {}, "Nie wiadomo, czy strona jest w Koszu. Sprawdź na liście stron.", useLimit());
  return (
    <Button
      isDanger
      label="Przenieś do Kosza"
      onPress={() =>
        void submit(
          () => run("deletePage", page.id),
          () => {
            close();
            onGone();
            toast(`„${nameOf(page)}” jest w Koszu`, () => undoing(() => run("restorePage", page.id), tellStale));
          },
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  covers: { flexDirection: "row", gap: 8 },
  place: { flex: 1 },
  cover: { height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  tone: { borderRadius: 14 },
  none: { backgroundColor: "#ffffff", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.14)" },
  chosen: { outlineWidth: 2.5, outlineColor: colors.text, outlineOffset: 2, outlineStyle: "solid" },
});
