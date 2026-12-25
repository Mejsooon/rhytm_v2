import ArrowDown from "lucide-react-native/icons/chevron-down";
import ArrowUp from "lucide-react-native/icons/chevron-up";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";

import type { DatabaseStore } from "@/features/pages/database-engine";
import { docRefs, isBlank, stamp, withOrphans } from "@/features/pages/doc-model";
import { normalizeValue } from "@/features/pages/fields";
import type { LoadedDatabase } from "@/features/pages/load-page";
import { cellValue, childrenOf, isSummed, type PageField, type PageRow, rowTitle, titleField, watching } from "@/features/pages/page-model";
import type { PhoneFiles, PhonePageView } from "@/features/phone/contract";

import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Toggle } from "~/components/toggle";
import { isOnline } from "~/data/network";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { colors, fonts } from "~/theme";

import { Blocks, Missing, WriteOn } from "./blocks";
import { withBlock } from "./blocks-model";
import { Cell, isEmpty, isPill, Square } from "./cell";
import { useEditor } from "./editor/use-editor";
import { nameOf } from "./model";
import { BigTitle } from "./page";
import { ContentContext, useDatabase, useLoadedDatabases, useLook, usePages } from "./provider";
import { newRowSheet, rowSheet, valueSheet } from "./row-sheets";
import { SelectionBar } from "./selection-bar";
import { useTree } from "./tree";

type Where = { data: PhonePageView; rowId: string; databases: LoadedDatabase[]; files: PhoneFiles; backLabel: string };

export function RowScreen() {
  // `owner`: the row whose notes hold the database of this one
  const { page: id, row, owner } = useLocalSearchParams<{ page: string; row: string; owner?: string }>();
  const { data, loadedAt, hasFailed, refresh } = useScreen("page", id);
  useLoadedDatabases(data?.databases, data?.today ?? "", loadedAt, refresh);
  if (!data) return <Waiting pageId={id} isMissing={loadedAt > 0} hasFailed={hasFailed} onRetry={() => void refresh()} />;
  return owner ? <OwnedRow data={data} rowId={row} owner={owner} /> : <OneRow data={data} rowId={row} databases={data.databases} files={data.files} backLabel={nameOf(data.page)} />;
}

function OwnedRow({ data, rowId, owner }: { data: PhonePageView; rowId: string; owner: string }) {
  const { data: content, loadedAt, hasFailed, refresh } = useScreen("rowContent", owner);
  useLoadedDatabases(content?.databases, data.today, loadedAt, refresh);
  const { engines } = usePages();
  if (!content) return <Waiting pageId={data.page.id} isMissing={loadedAt > 0} hasFailed={hasFailed} onRetry={() => void refresh()} />;
  const holder = data.databases.map(({ id }) => engines.find(id)?.get()).find((store) => store?.rows.some((one) => one.id === owner));
  const parent = holder?.rows.find((one) => one.id === owner);
  return <OneRow data={data} rowId={rowId} databases={content.databases} files={content.files} backLabel={parent ? rowTitle(parent, holder!.fields) : nameOf(data.page)} />;
}

function useBack(pageId: string) {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.dismissTo({ pathname: "/moduly/strony/[page]", params: { page: pageId } }));
}

function Waiting({ pageId, isMissing, hasFailed, onRetry }: { pageId: string; isMissing: boolean; hasFailed: boolean; onRetry: () => void }) {
  const back = useBack(pageId);
  return (
    <Place left={<BackPill label="Wróć" accessibilityLabel="Wróć" onPress={back} />}>
      {isMissing ? <Missing>Tego wiersza nie ma albo jest w Koszu.</Missing> : hasFailed ? <Failed what="wiersza" onRetry={onRetry} /> : <Txt color={colors.secondary}>Wczytuję wiersz.</Txt>}
    </Place>
  );
}

function OneRow(where: Where) {
  const { engines } = usePages();
  // Also a row added a moment ago, which the loaded copy does not have yet
  const { databases, rowId } = where;
  const find = () => databases.find(({ id }) => engines.find(id)?.get().rows.some((row) => row.id === rowId))?.id ?? "";
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = databases.map(({ id }) => engines.find(id)?.subscribe(listener));
      return () => stops.forEach((stop) => stop?.());
    },
    [databases, engines],
  );
  const databaseId = useSyncExternalStore(subscribe, find, find);
  const store = useDatabase(databaseId);
  const row = store?.rows.find(({ id }) => id === where.rowId);
  if (!row) return <Waiting pageId={where.data.page.id} isMissing hasFailed={false} onRetry={() => {}} />;
  return <Content key={row.id} {...where} databaseId={databaseId} row={row} />;
}

function Content({ data, databaseId, row, files, backLabel }: Where & { databaseId: string; row: PageRow }) {
  const router = useRouter();
  const { owner } = useLocalSearchParams<{ owner?: string }>();
  const back = useBack(data.page.id);
  const { open, looks } = usePages();
  const [look] = useLook(databaseId);
  const store = useDatabase(databaseId)!;
  const { fields, rows } = store;
  const { order } = useTree(store, look);
  const at = order.indexOf(row.id);
  const title = rowTitle(row, fields);
  const parent = rows.find(({ id }) => id === row.parentId);
  const children = childrenOf(row.id, rows);
  const summary = fields.find(({ type, config }) => type === "number" && ["pln", "eur", "usd"].includes(config.number_format ?? "")) ?? fields.find(isPill);
  const isSeries = watching(row, fields);
  const step = (by: number) => () => router.setParams({ row: order[at + by] });
  const picked = Object.keys(looks).find((id) => id !== databaseId && looks[id].picked);

  const { editor, element: notes } = useNotes({ data, row, files, title, store });

  return (
    <Place
      shortTitle={title}
      left={<BackPill isNarrow label={backLabel} accessibilityLabel={`Wróć: ${backLabel}`} onPress={() => editor.leave(back)} />}
      instead={editor.element}
      right={
        <RoundButtons
          actions={[
            ...(at >= 0 && order.length > 1
              ? [
                  { Icon: ArrowUp, label: "Poprzedni wiersz", disabled: at === 0, onPress: () => editor.leave(step(-1)) },
                  { Icon: ArrowDown, label: "Następny wiersz", disabled: at === order.length - 1, onPress: () => editor.leave(step(1)) },
                ]
              : []),
            { Icon: Ellipsis, label: "Opcje wiersza", onPress: () => editor.leave(() => open(rowSheet(databaseId, row.id, title, back))) },
          ]}
        />
      }
      overlay={picked && !editor.isWriting && <SelectionBar databaseId={picked} />}
    >
      {parent && (
        <Txt variant="secondary" color={colors.secondary} style={styles.kicker}>
          {`W: ${rowTitle(parent, fields)}`}
        </Txt>
      )}
      <BigTitle label="Nazwa wiersza" placeholder="Nazwa" maxLength={2000} value={String(row.values[titleField(fields)!.id] ?? "")} onSave={(text) => store.setCell(row.id, titleField(fields)!.id, text || null)} />
      {fields.length > 1 && (
        <CardList>
          {fields
            .filter(({ isTitle }) => !isTitle)
            .map((field) => (
              <Field key={field.id} field={field} row={row} rows={rows} onOpen={() => open(valueSheet(databaseId, row.id, field, title))} onSet={(value) => void store.setCell(row.id, field.id, value)} />
            ))}
        </CardList>
      )}
      {isSeries && (
        <View style={styles.buttons}>
          <Button label="+1 odcinek" containerStyle={styles.grow} onPress={() => void store.episode(row.id, "next")} />
          <Button kind="quiet" isGray label="Koniec sezonu" containerStyle={styles.grow} onPress={() => void store.episode(row.id, "season")} />
        </View>
      )}
      {row.parentId === null && (
        <>
          <SectionHead isSmall title="Podwiersze" count={children.length ? String(children.length) : undefined} />
          <CardList>
            {children.map((child) => (
              <Press key={child.id} accessibilityLabel={rowTitle(child, fields)} onPress={() => router.push({ pathname: "/moduly/strony/[page]/[row]", params: { page: data.page.id, row: child.id, ...(owner && { owner }) } })} style={styles.child}>
                <Txt style={[styles.grow, styles.medium]}>{rowTitle(child, fields)}</Txt>
                {summary && <Cell row={child} field={summary} rows={rows} place="props" />}
              </Press>
            ))}
            <Press key="add" onPress={() => open(newRowSheet(databaseId, { parent: { id: row.id, title } }))} style={styles.child}>
              <Txt color={colors.link} style={styles.medium}>
                Dodaj podwiersz
              </Txt>
            </Press>
          </CardList>
        </>
      )}
      <SectionHead isSmall title="Notatki" />
      {notes}
    </Place>
  );
}

const NO_DATABASES: LoadedDatabase[] = [];
// Databases inside the notes come separately, also those the text does not mention: restored from the trash
function useNotes({ data, row, files, title, store }: { data: PhonePageView; row: PageRow; files: PhoneFiles; title: string; store: DatabaseStore }) {
  const toast = useToast();
  const { engines } = usePages();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("rowContent", row.id);
  const databases = loaded?.databases ?? NO_DATABASES;
  useLoadedDatabases(databases, data.today, loadedAt, refresh);
  const allFiles = useMemo(() => ({ ...files, ...loaded?.files }), [files, loaded]);
  const titles = useMemo(() => Object.fromEntries(databases.map(({ id, title }) => [id, title])), [databases]);
  // Taken out here, but the loaded copy may still have them
  const [gone, setGone] = useState<string[]>([]);
  const refs = [...databases.map(({ id }) => id), ...(loaded?.pages ?? [])];
  // Once it does not, they count again: one may come back from the trash
  if (gone.some((ref) => !refs.includes(ref))) setGone(gone.filter((ref) => refs.includes(ref)));
  const isHere = (ref: string) => !gone.includes(ref);
  const blocks = loaded ? withOrphans(row.body, databases.map(({ id }) => id).filter(isHere), loaded.pages.filter(isHere)) : row.body;
  // What has been changed since the last drawing
  const latest = useRef(blocks);
  // What the editor has
  const written = useRef(row.body);
  useEffect(() => {
    latest.current = blocks;
  });
  const editor = useEditor({
    pageId: data.page.id,
    rowId: row.id,
    header: { title, icon: "", canEdit: false },
    files: allFiles,
    subpages: data.subpages,
    databases: titles,
    current: () => latest.current,
    change: (doc) => {
      const now = docRefs(doc);
      const removed = [...docRefs(latest.current)].filter((ref) => !now.has(ref));
      if (removed.length) setGone((before) => [...before, ...removed]);
      latest.current = doc;
      written.current = doc;
      store.setBody(row.id, doc);
    },
    flush: async () => {
      store.flushBody();
      await engines.find(store.id)?.idle();
    },
    refresh,
  });
  const { isWriting, drop } = editor;
  useEffect(() => {
    if (!isWriting) written.current = row.body;
    else if (row.body !== written.current && stamp(row.body) !== stamp(written.current)) {
      drop();
      toast("Ten wiersz zmienił się na innym urządzeniu. Widzisz nowszą wersję.");
    }
  }, [isWriting, drop, toast, row.body]);
  const check = (blockId: string, isChecked: boolean) => {
    if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
    store.setBody(row.id, withBlock(row.body, blockId, { checked: isChecked }));
  };
  const isWaiting = loadedAt === 0 && docRefs(row.body).size > 0;
  const element = isWaiting ? (
    hasFailed ? (
      <Failed what="notatek" onRetry={() => void refresh()} />
    ) : (
      <Txt color={colors.secondary}>Wczytuję notatki.</Txt>
    )
  ) : (
    <ContentContext value={{ pageId: data.page.id, rowId: row.id, today: data.today, files: allFiles, subpages: data.subpages, edit: editor }}>
      {isBlank(blocks) ? (
        <WriteOn>Pisz albo dodaj blok plusem</WriteOn>
      ) : (
        <>
          <Blocks blocks={blocks} onCheck={check} />
          <WriteOn />
        </>
      )}
    </ContentContext>
  );
  return { editor, element };
}

const SCORES = [1, 2, 3, 4, 5];
function Field({ field, row, rows, onOpen, onSet }: { field: PageField; row: PageRow; rows: PageRow[]; onOpen: () => void; onSet: (value: number | boolean | null) => void }) {
  const label = (
    <Txt color={colors.secondary} style={styles.label}>
      {field.name}
    </Txt>
  );
  if (field.type === "checkbox") return <Toggle inCard label={field.name} isOn={normalizeValue(field, row.values[field.id]) === true} onChange={onSet} />;
  if (field.type === "rating") {
    const value = Number(cellValue(row, field, rows)) || 0;
    return (
      <View style={[styles.field, styles.rating]}>
        {label}
        <View accessibilityRole="radiogroup" accessibilityLabel={field.name} style={styles.scores}>
          {SCORES.map((score) => (
            <Press key={score} accessibilityRole="radio" accessibilityLabel={`Ocena ${score}`} accessibilityState={{ checked: value === score }} onPress={() => onSet(value === score ? null : score)} style={styles.score}>
              <Square isOn={score <= value} size={22} />
            </Press>
          ))}
        </View>
      </View>
    );
  }
  const body = (
    <>
      {label}
      <View style={styles.value}>{isEmpty(row, field, rows) ? <Txt color="#75757c">{isSummed(row, field, rows) ? "" : "Dodaj"}</Txt> : <Cell row={row} field={field} rows={rows} place="row" />}</View>
    </>
  );
  // A sum of the rows inside cannot be typed
  return isSummed(row, field, rows) ? (
    <View style={styles.field}>{body}</View>
  ) : (
    <Press onPress={onOpen} style={styles.field}>
      {body}
    </Press>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  kicker: { paddingTop: 4, fontSize: 15, lineHeight: 20, paddingHorizontal: 4 },
  field: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 9 },
  rating: { paddingRight: 5, paddingVertical: 5 },
  label: { fontSize: 16, lineHeight: 22, maxWidth: 130 },
  value: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 10 },
  scores: { flex: 1, flexDirection: "row", justifyContent: "flex-end" },
  score: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  buttons: { flexDirection: "row", gap: 8, marginTop: 12 },
  child: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
});
