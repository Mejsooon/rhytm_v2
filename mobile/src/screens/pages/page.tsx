import Ellipsis from "lucide-react-native/icons/ellipsis";
import FileText from "lucide-react-native/icons/file-text";
import SquareCheckBig from "lucide-react-native/icons/square-check-big";
import Table2 from "lucide-react-native/icons/table-2";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { type DocBlock, isBlank } from "@/features/pages/doc-model";
import { formatIcon, parseIcon } from "@/features/pages/icons";
import type { PhonePageView } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { CardList } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { markChanged } from "~/data/freshness";
import { isOnline } from "~/data/network";
import { useScreen } from "~/data/screens";
import { SAVE_ERROR, useSend } from "~/data/use-send";
import { Failed } from "~/screens/habits/provider";
import { colors, fonts } from "~/theme";
import { useSaveOnLeaving } from "~/utils/use-save-on-leaving";

import { Blocks, Missing } from "./blocks";
import { withBlock } from "./blocks-model";
import { COVERS, SLOPE } from "./covers";
import { iconSheet } from "./icon-sheet";
import { nameOf, NEW_PAGE } from "./model";
import { PageIcon } from "./page-icon";
import { pageSheet } from "./page-sheets";
import { ContentContext, useLoadedDatabases, usePages } from "./provider";
import { SelectionBar } from "./selection-bar";
import { startSheet, useNewDatabase } from "./start-sheet";

export function PageScreen() {
  const { page: id, row } = useLocalSearchParams<{ page: string; row?: string }>();
  return <OnePage key={id} id={id} row={row} />;
}

function OnePage({ id, row }: { id: string; row?: string }) {
  const router = useRouter();
  const { data, loadedAt, hasFailed, refresh } = useScreen("page", id);
  useLoadedDatabases(data?.databases, data?.today ?? "", loadedAt, refresh);
  useLinkedRow(id, row, data !== null);
  if (data) return <Content data={data} loadedAt={loadedAt} refresh={refresh} />;
  return (
    <Place left={<BackPill label="Strony" accessibilityLabel="Wróć: Strony" onPress={() => router.dismissTo("/moduly/strony")} />}>
      {loadedAt > 0 ? <Missing>Tej strony nie ma albo jest w Koszu.</Missing> : hasFailed ? <Failed what="strony" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję stronę.</Txt>}
    </Place>
  );
}

// A link to a row opens its page first, so that there is somewhere to go back to
function useLinkedRow(page: string, row: string | undefined, isLoaded: boolean) {
  const router = useRouter();
  const toast = useToast();
  useEffect(() => {
    if (!row || !isLoaded) return;
    let isCurrent = true;
    void run("rowPath", page, row).then((answer) => {
      if (!isCurrent) return;
      router.setParams({ row: undefined });
      if (!answer.ok || !("result" in answer)) return toast("Nie udało się otworzyć wiersza. Spróbuj ponownie.");
      const last = answer.result.at(-1);
      if (!last) return toast("Tego wiersza nie ma albo jest w Koszu.");
      const owner = answer.result.at(-2)?.rowId;
      router.push({ pathname: "/moduly/strony/[page]/[row]", params: { page, row: last.rowId, ...(owner && { owner }) } });
    });
    return () => {
      isCurrent = false;
    };
  }, [page, row, isLoaded, router, toast]);
}

// Only what can be changed without the editor: tasks. One save at a time, each with everything changed so far.
function usePageBody({ page, doc, version }: PhonePageView, loadedAt: number, refresh: () => Promise<void>) {
  const toast = useToast();
  // `at`: when it was saved; copies asked for before that come without it
  const [own, setOwn] = useState<{ doc: DocBlock[]; at: number } | null>(null);
  const latest = useRef({ doc, version, isSaving: false, isChanged: false });
  const isOwn = own !== null && loadedAt <= own.at;
  useEffect(() => {
    if (!isOwn && !latest.current.isSaving) latest.current = { ...latest.current, doc, version };
  }, [isOwn, doc, version]);

  async function save() {
    const now = latest.current;
    now.isSaving = true;
    while (now.isChanged) {
      now.isChanged = false;
      const answer = await run("savePageBody", page.id, now.doc, now.version, [], []);
      const result = answer.ok && "result" in answer ? answer.result : null;
      if (!result?.ok) {
        toast(result ? result.message : SAVE_ERROR);
        now.isChanged = false;
        now.isSaving = false;
        setOwn(null);
        return refresh();
      }
      now.version = result.version;
    }
    now.isSaving = false;
    setOwn({ doc: now.doc, at: Date.now() });
    markChanged();
  }
  const check = (blockId: string, isChecked: boolean) => {
    if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
    const now = latest.current;
    now.doc = withBlock(now.doc, blockId, { checked: isChecked });
    now.isChanged = true;
    setOwn({ doc: now.doc, at: Infinity });
    if (!now.isSaving) void save();
  };
  return { doc: isOwn ? own.doc : doc, check };
}

function Content({ data, loadedAt, refresh }: { data: PhonePageView; loadedAt: number; refresh: () => Promise<void> }) {
  const router = useRouter();
  const { open, looks, notYet } = usePages();
  const toast = useToast();
  const { page, files, subpages, today, databases } = data;
  const { doc, check } = usePageBody(data, loadedAt, refresh);
  const { send, submit, undoing } = useSend(refresh, "Nie wiadomo, czy podstrona powstała. Sprawdź na tej stronie.");
  const setIcon = (icon: string) => () => run("updatePage", page.id, { icon });
  // The last one sent, newer than the loaded page. An old icon has the color of its page.
  const pageIcon = formatIcon(parseIcon(page.icon, page.color));
  const lastIcon = useRef(pageIcon);
  useEffect(() => {
    lastIcon.current = pageIcon;
  }, [pageIcon]);
  const pickIcon = () =>
    open(
      iconSheet({
        icon: lastIcon.current,
        onSave: async (icon, isQuiet) => {
          const before = lastIcon.current;
          if (icon === before) return;
          lastIcon.current = icon;
          const undo = () => {
            lastIcon.current = before;
            undoing(setIcon(before));
          };
          const isDone = await send(setIcon(icon), () => void (!isQuiet && toast(icon ? "Zmieniono ikonę" : "Usunięto ikonę", undo)), { waits: true, noRetry: true });
          if (!isDone && lastIcon.current === icon) lastIcon.current = before;
        },
      }),
    );
  const addDatabase = useNewDatabase({ pageId: page.id, refresh });
  const { parent } = page;
  const back = () => {
    if (!parent) router.dismissTo("/moduly/strony");
    else if (router.canGoBack()) router.back();
    else router.dismissTo({ pathname: "/moduly/strony/[page]", params: { page: parent.id } });
  };
  const content = useMemo(() => ({ pageId: page.id, rowId: null, today, files, subpages }), [page.id, today, files, subpages]);
  const cover = page.cover ? COVERS[page.cover - 1] : undefined;
  const picked = databases.find(({ id }) => looks[id]?.picked);
  const label = parent ? nameOf(parent) : "Strony";

  return (
    <Place
      shortTitle={nameOf(page)}
      left={<BackPill label={label} accessibilityLabel={`Wróć: ${label}`} onPress={back} />}
      right={<RoundButtons actions={[{ Icon: Ellipsis, label: "Opcje strony", onPress: () => open(pageSheet({ data, refresh, onGone: back })) }]} />}
      overlay={picked && <SelectionBar databaseId={picked.id} />}
    >
      {cover && (
        <>
          <LinearGradient colors={cover.colors} {...SLOPE} style={styles.cover} />
          <View style={styles.underCover} />
        </>
      )}
      <PageIcon
        icon={page.icon}
        color={page.color}
        files={files}
        size={44}
        empty={
          <Press onPress={pickIcon} containerStyle={styles.iconLink} style={styles.addIcon}>
            <Txt color={colors.link} style={styles.medium}>
              Dodaj ikonę
            </Txt>
          </Press>
        }
        wrap={(icon) => (
          <Press accessibilityLabel="Zmień ikonę strony" onPress={pickIcon} containerStyle={styles.iconLink} style={styles.icon}>
            {icon}
          </Press>
        )}
      />
      <BigTitle label="Tytuł strony" placeholder={NEW_PAGE} value={page.title} onSave={(title) => submit(() => run("updatePage", page.id, { title }))} />
      <ContentContext value={content}>
        {isBlank(doc) ? (
          <>
            <SectionHead isSmall title="Zacznij od" />
            <CardList inset={48}>
              <Start key="database" Icon={Table2} label="Baza danych" onPress={() => open(startSheet(addDatabase))} />
              <Start key="tasks" Icon={SquareCheckBig} label="Lista zadań" onPress={() => notYet("Lista zadań na stronie")} />
              <Start key="page" Icon={FileText} label="Podstrona" onPress={() => void submit(() => run("createSubpage", page.id, null), ({ id }) => router.push({ pathname: "/moduly/strony/[page]", params: { page: id } }), { once: true })} />
            </CardList>
          </>
        ) : (
          <Blocks blocks={doc} onCheck={check} />
        )}
      </ContentContext>
    </Place>
  );
}

const Start = ({ Icon, label, onPress }: { Icon: typeof Table2; label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.start}>
    <Icon size={20} color={colors.secondary} />
    <Txt>{label}</Txt>
  </Press>
);

// The title of a page and of a row: saved after leaving it
export function BigTitle({ label, placeholder, value, maxLength = 200, onSave }: { label: string; placeholder: string; value: string; maxLength?: number; onSave: (text: string) => Promise<unknown> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const sent = useRef<string | null>(null);
  const save = () => {
    const text = draft?.replace(/\s+/g, " ").trim();
    if (text === undefined || text === value) return setDraft(null);
    if (text === sent.current) return;
    sent.current = text;
    // The new one stays until the saved copy is here
    void onSave(text).finally(() => {
      sent.current = null;
      setDraft((now) => (now === draft ? null : now));
    });
  };
  useSaveOnLeaving(save);
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={placeholder}
      placeholderTextColor="#8b8b92"
      multiline
      scrollEnabled={false}
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      maxLength={maxLength}
      value={draft ?? value}
      onChangeText={setDraft}
      onBlur={save}
      style={styles.title}
    />
  );
}

const styles = StyleSheet.create({
  medium: { fontFamily: fonts.medium },
  cover: { position: "absolute", top: 0, left: 0, right: 0, height: 150 },
  underCover: { height: 62 },
  iconLink: { alignSelf: "flex-start" },
  icon: { width: 64, height: 64, justifyContent: "center", marginLeft: -2 },
  addIcon: { height: 44, justifyContent: "center", paddingHorizontal: 4 },
  title: { paddingVertical: 4, paddingHorizontal: 4, marginBottom: 4, fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.75, color: colors.text, outlineWidth: 0 },
  start: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
});
