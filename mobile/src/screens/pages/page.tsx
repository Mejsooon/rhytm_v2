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
import { isOnline } from "~/data/network";
import { useScreen } from "~/data/screens";
import { useSend } from "~/data/use-send";
import { Failed } from "~/screens/habits/provider";
import { colors, fonts } from "~/theme";
import { useSaveOnLeaving } from "~/utils/use-save-on-leaving";

import { Blocks, Missing, WriteOn } from "./blocks";
import { withBlock } from "./blocks-model";
import { COVERS, SLOPE } from "./covers";
import { useEditor } from "./editor/use-editor";
import { iconSheet } from "./icon-sheet";
import { nameOf, NEW_PAGE } from "./model";
import { PageIcon } from "./page-icon";
import { pageSheet, useLimit } from "./page-sheets";
import { ContentContext, useLoadedDatabases, usePages } from "./provider";
import { SelectionBar } from "./selection-bar";
import { startSheet, useNewDatabase } from "./start-sheet";
import { usePageDoc } from "./use-page-doc";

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

function Content({ data, loadedAt, refresh }: { data: PhonePageView; loadedAt: number; refresh: () => Promise<void> }) {
  const router = useRouter();
  const { open, looks } = usePages();
  const toast = useToast();
  const { page, files, subpages, today, databases } = data;
  const onLimit = useLimit();
  const { doc, current, change, flush, hold, lost } = usePageDoc(data, loadedAt, refresh, onLimit);
  const check = (blockId: string, isChecked: boolean) => (isOnline() ? change(withBlock(current(), blockId, { checked: isChecked }), 0) : toast("Do tego potrzebujesz internetu."));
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
  const startTasks = () => {
    if (isOnline()) change([{ id: crypto.randomUUID(), type: "checkListItem", props: { checked: false }, content: [], children: [] } as DocBlock]);
    editor.write(null);
  };
  const { parent } = page;
  const back = () => {
    if (!parent) router.dismissTo("/moduly/strony");
    else if (router.canGoBack()) router.back();
    else router.dismissTo({ pathname: "/moduly/strony/[page]", params: { page: parent.id } });
  };
  const rename = (title: string) => submit(() => run("updatePage", page.id, { title }));
  const titles = useMemo(() => Object.fromEntries(databases.map(({ id, title }) => [id, title])), [databases]);
  const editor = useEditor({ pageId: page.id, rowId: null, header: { title: page.title, icon: pageIcon, canEdit: true }, files, subpages, databases: titles, current, change, flush, refresh, onTitle: (title) => void rename(title), onIcon: pickIcon });
  const { isWriting, drop } = editor;
  useEffect(() => hold(isWriting), [hold, isWriting]);
  useEffect(() => {
    if (lost) drop();
  }, [lost, drop]);
  const content = { pageId: page.id, rowId: null, today, files, subpages, edit: editor };
  const cover = page.cover ? COVERS[page.cover - 1] : undefined;
  const picked = databases.find(({ id }) => looks[id]?.picked);
  const label = parent ? nameOf(parent) : "Strony";

  return (
    <Place
      shortTitle={nameOf(page)}
      left={<BackPill label={label} accessibilityLabel={`Wróć: ${label}`} onPress={() => editor.leave(back)} />}
      right={<RoundButtons actions={[{ Icon: Ellipsis, label: "Opcje strony", onPress: () => editor.leave(() => open(pageSheet({ data, refresh, onGone: back }))) }]} />}
      instead={editor.element}
      overlay={picked && !isWriting && <SelectionBar databaseId={picked.id} />}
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
      <BigTitle label="Tytuł strony" placeholder={NEW_PAGE} value={page.title} onSave={rename} />
      <ContentContext value={content}>
        {isBlank(doc) ? (
          <>
            <WriteOn>Pisz albo dodaj blok plusem</WriteOn>
            <SectionHead isSmall title="Zacznij od" />
            <CardList inset={48}>
              <Start key="database" Icon={Table2} label="Baza danych" onPress={() => open(startSheet(addDatabase))} />
              <Start key="tasks" Icon={SquareCheckBig} label="Lista zadań" onPress={startTasks} />
              <Start key="page" Icon={FileText} label="Podstrona" onPress={() => void submit(() => run("createSubpage", page.id, null), ({ id }) => router.push({ pathname: "/moduly/strony/[page]", params: { page: id } }), { once: true })} />
            </CardList>
          </>
        ) : (
          <>
            <Blocks blocks={doc} onCheck={check} />
            <WriteOn />
          </>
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
