import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type DocBlock, docRefs, IMG, stamp } from "@/features/pages/doc-model";
import type { SubpageInfo } from "@/features/pages/load-page";
import { linkHref } from "@/features/pages/page-model";
import type { PhoneFiles } from "@/features/phone/contract";
import { EDITOR_PATH, type EditorBlock, type EditorCommand, type EditorHeader, type EditorMessage, type EditorOrder, type EditorScene, type EditorState } from "@/features/phone/editor-scene";

import { ORIGIN } from "~/api/call";
import { run } from "~/auth/session";
import { useBottomBar } from "~/components/open-sheets";
import { PageFrame, type PageFrameHandle } from "~/components/page-frame";
import { useToast } from "~/components/toast";
import { isOnline, onNetwork } from "~/data/network";
import { isSaved, SAVE_ERROR, useSend } from "~/data/use-send";
import { bottomEdge, colors, GUTTER, topEdge } from "~/theme";
import { pickPhoto } from "~/utils/pick-photo";

import { iconSheet } from "../icon-sheet";
import { useLimit } from "../page-sheets";
import { useOpenLink, usePages } from "../provider";
import { startSheet, useNewDatabase } from "../start-sheet";
import { placeOf } from "./block-place";
import { addBlockSheet, blockSheet, linkSheet } from "./block-sheets";
import { FormatBar, PickedBar } from "./format-bar";
import { PhotoView } from "./photo-view";

// The text of a page or of a row
export type Edited = {
  pageId: string;
  rowId: string | null;
  header: EditorHeader;
  files: PhoneFiles;
  subpages: SubpageInfo[];
  databases: Record<string, string>;
  // The newest one, drawn or not
  current: () => DocBlock[];
  change: (doc: DocBlock[]) => void;
  // Saves at once
  flush: () => Promise<void>;
  refresh: () => Promise<void>;
  onTitle?: (title: string) => void;
  onIcon?: () => void;
};
const NOTHING: EditorState = { block: null, styles: {}, link: null, picked: null };
const NO_NET = "Do tego potrzebujesz internetu.";
const OPEN_MS = 15_000;

// The editor is a page of the rhytm server in a web view. It waits hidden, so that a tap on the text opens it at once.
// The page only knows the text: files, databases and saving are here.
export function useEditor(edited: Edited) {
  const { pageId, rowId, files, subpages, databases, current, change, flush, refresh } = edited;
  const router = useRouter();
  const toast = useToast();
  const openLink = useOpenLink();
  const { open, close: closeSheet } = usePages();
  const onLimit = useLimit();
  const insets = useSafeAreaInsets();
  const hasNetwork = useSyncExternalStore(onNetwork, isOnline, isOnline);
  const isFocused = useIsFocused();
  const frame = useRef<PageFrameHandle>(null);
  const isReady = useRef(false);
  const isBroken = useRef(false);
  // A new one loads the page again
  const [attempt, setAttempt] = useState(0);
  // `isShown`: on the screen; otherwise it only takes orders
  const [scene, setScene] = useState<{ key: number; isShown: boolean; isDrawn: boolean } | null>(null);
  // Said before the page was ready
  const waiting = useRef<EditorOrder[]>([]);
  const [state, setState] = useState(NOTHING);
  const [isFormat, setFormat] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  // What the loaded screen does not have yet
  const [more, setMore] = useState<{ files: PhoneFiles; pages: Record<string, { title: string; icon: string }> }>({ files: {}, pages: {} });
  const allFiles = useMemo(() => ({ ...files, ...more.files }), [files, more.files]);
  const allPages = useMemo(() => ({ ...more.pages, ...Object.fromEntries(subpages.map(({ id, title, icon }) => [id, { title, icon }])) }), [subpages, more.pages]);
  // Copies of databases have to be there before a text with them is saved
  const copies = useRef<Promise<unknown>>(Promise.resolve());
  const refused = useRef(new Set<string>());
  const afterEnd = useRef<(() => void) | null>(null);
  const insertAt = useRef("");
  const key = scene?.key ?? 0;
  // The same for what ends after another opening
  const lastKey = useRef(0);
  // What the page has. null: nothing that can still be written into.
  const base = useRef<DocBlock[] | null>(null);
  const isWriting = scene?.isShown === true;
  useBottomBar(isWriting);

  // Without a network nothing new opens, but what is being written stays
  const isMounted = isFocused && (hasNetwork || isWriting);
  useEffect(() => {
    if (!isMounted) isReady.current = false;
  }, [isMounted]);

  const tell = (order: EditorOrder) => {
    if (isReady.current && frame.current) frame.current.send(JSON.stringify(order));
    else waiting.current.push(order);
  };
  const give = (command: EditorCommand) => tell({ type: "do", key: lastKey.current, command });

  function reload() {
    isBroken.current = false;
    isReady.current = false;
    setAttempt((n) => n + 1);
  }
  // Loading it again and again would not help when the server is down, so the next opening does
  function fail() {
    isReady.current = false;
    isBroken.current = true;
    if (!isWriting && waiting.current.length === 0) return;
    waiting.current = [];
    afterEnd.current = null;
    setScene((now) => now && { ...now, isShown: false, isDrawn: true });
    toast("Nie udało się otworzyć edytora. Spróbuj ponownie.");
  }

  function start(focus: string | null, isShown: boolean) {
    if (!isOnline()) {
      toast(NO_NET);
      return null;
    }
    if (isBroken.current) reload();
    lastKey.current += 1;
    base.current = current();
    const next: EditorScene = { type: "open", key: lastKey.current, doc: base.current, header: edited.header, files: allFiles, pages: allPages, databases, focus, isWriting: isShown };
    setScene({ key: next.key, isShown, isDrawn: false });
    setState(NOTHING);
    setFormat(false);
    waiting.current = [];
    if (isShown && isReady.current) frame.current?.focus();
    else if (isShown) toast("Otwieram edytor.");
    tell(next);
    return next.key;
  }

  // Its text is older than what is saved; late words of it are dropped too
  const drop = useCallback(() => {
    lastKey.current += 1;
    base.current = null;
    const next = lastKey.current;
    setScene((now) => now && { ...now, key: next, isShown: false, isDrawn: true });
  }, []);

  const { icon } = edited.header;
  useEffect(() => {
    if (key) tell({ type: "files", key, files: allFiles, pages: allPages, databases, icon });
  }, [key, allFiles, allPages, databases, icon]);

  const { submit } = useSend(refresh, "Nie wiadomo, czy podstrona powstała. Sprawdź na tej stronie.");
  const addDatabase = useNewDatabase({ pageId, refresh, onMade: (id) => give({ do: "insert", at: insertAt.current, item: "database", newRef: id }) });

  // Saves what is there, then `then`
  const finish = (then?: () => void) => {
    afterEnd.current = then ?? null;
    if (isReady.current) give({ do: "done" });
    else close();
  };
  const close = () => {
    setScene((now) => now && { ...now, isShown: false, isDrawn: true });
    waiting.current = [];
    const then = afterEnd.current;
    afterEnd.current = null;
    then?.();
    // New databases, subpages and photos come with the page
    void copies.current.then(flush).then(refresh);
  };

  async function addPhoto(blockId: string) {
    if (!isOnline()) return toast(NO_NET);
    const added = await pickPhoto(() => toast("Wgrywam zdjęcie."));
    if (!added) return;
    if (typeof added === "string") return toast(added);
    if (!base.current || !placeOf(current(), ({ id }) => id === blockId)) return toast("Tego bloku już nie ma, więc zdjęcie nie zostało dodane.");
    setMore((now) => ({ ...now, files: { ...now.files, [added.path]: added.url } }));
    give({ do: "set", id: blockId, props: { url: IMG + added.path, name: added.name } });
    toast("Dodano zdjęcie");
  }
  async function addLink(blockId: string, address: string) {
    give({ do: "set", id: blockId, props: { url: address } });
    // The title comes a moment later; without it the card shows the domain
    const answer = await run("linkTitles", [address]);
    const title = answer.ok && "result" in answer && answer.result.ok ? answer.result.titles[0] : "";
    if (title) give({ do: "set", id: blockId, props: { title } });
  }
  function add(at: string, item: string) {
    insertAt.current = at;
    if (item === "database") return rowId ? toast("Bazę dodasz na stronie, nie w wierszu") : open(startSheet(addDatabase));
    if (item === "page" && rowId) return toast("Podstronę dodasz na stronie, nie w wierszu");
    closeSheet();
    if (item === "bookmark") return open(linkSheet(true, (address) => give({ do: "insert", at, item, props: { url: address } })));
    if (item !== "page") return give({ do: "insert", at, item });
    void submit(
      () => run("createSubpage", pageId, null),
      ({ id }) => {
        setMore((now) => ({ ...now, pages: { ...now.pages, [id]: { title: "", icon: "" } } }));
        give({ do: "insert", at, item, newRef: id });
        finish(() => router.push({ pathname: "/moduly/strony/[page]", params: { page: id } }));
      },
      { once: true },
    );
  }
  const showOptions = (block: EditorBlock, by: (command: EditorCommand) => void = give) =>
    open(
      blockSheet({
        block,
        give: by,
        onCopyLink: () =>
          void Clipboard.setStringAsync(`${ORIGIN}/strony/${pageId}${rowId ? `?wiersz=${rowId}` : ""}#${block.id}`).then(
            () => toast("Skopiowano link do bloku"),
            () => toast("Nie udało się skopiować linku."),
          ),
      }),
    );
  function tapped({ what, block }: Extract<EditorMessage, { type: "tap" }>) {
    if (what === "icon") return edited.onIcon?.();
    if (!block) return;
    const { id, props } = block;
    if (what === "options") showOptions(block);
    else if (what === "photo") void addPhoto(id);
    else if (what === "view") setPhoto(id);
    else if (what === "page") finish(() => router.push({ pathname: "/moduly/strony/[page]", params: { page: String(props.ref) } }));
    else if (what === "link") {
      if (linkHref(String(props.url))) finish(() => openLink(String(props.url)));
      else open(linkSheet(true, (address) => void addLink(id, address)));
    } else
      open(
        iconSheet({
          icon: String(props.icon),
          onSave: async (chosen) => {
            give({ do: "set", id, props: { icon: chosen || "emoji:💡" } });
            if (!chosen.startsWith("own:")) return;
            const answer = await run("pageIcons");
            if (answer.ok && "result" in answer) setMore((now) => ({ ...now, files: { ...now.files, ...Object.fromEntries(answer.result.map(({ path, url }) => [path, url])) } }));
          },
        }),
      );
  }

  function hear(text: string) {
    const message = JSON.parse(text) as EditorMessage;
    if (message.type === "ready") {
      isReady.current = true;
      // Loaded again while it was open: from what it said last
      isBroken.current = false;
      const orders = waiting.current;
      waiting.current = [];
      if (isWriting && !orders.some(({ type }) => type === "open")) tell({ type: "open", key, doc: (base.current = current()), header: edited.header, files: allFiles, pages: allPages, databases, focus: null, isWriting });
      orders.forEach(tell);
      return;
    }
    // Said by the one closed before, but its last words still count
    if (message.key !== lastKey.current) return;
    switch (message.type) {
      case "state":
        setState(message.state);
        if (!scene?.isDrawn) setScene((now) => now && { ...now, isDrawn: true });
        return;
      case "doc": {
        const { doc } = message;
        void copies.current.then(() => {
          // The page takes this copy out and says so again
          if ([...docRefs(doc)].some((ref) => refused.current.has(ref))) return;
          // Late words (an undo, a photo) after a newer copy came: they would take it back
          if (!base.current || stamp(base.current) !== stamp(current())) {
            drop();
            return toast("Tekst zmienił się w międzyczasie. Otwórz go jeszcze raz.");
          }
          base.current = doc;
          change(doc);
        });
        return;
      }
      case "clone": {
        const { from, id } = message;
        copies.current = copies.current
          .then(() => run("cloneDatabase", { from, id, pageId, rowId }))
          .then((answer) => {
            if (isSaved(answer)) {
              // Its rows come with the next copy of the page
              setTimeout(() => void copies.current.then(flush).then(refresh), 1000);
              return;
            }
            refused.current.add(id);
            const result = answer.ok && "result" in answer ? answer.result : null;
            if (!result || result.ok || !onLimit(result)) toast(result && !result.ok ? result.message : SAVE_ERROR);
            tell({ type: "do", key, command: { do: "dropDatabase", ref: id } });
          });
        return;
      }
      case "said":
        return toast(message.text, () => give({ do: "undo" }));
      case "title":
        return edited.onTitle?.(message.title);
      case "tap":
        return tapped(message);
      case "closed":
        return close();
    }
  }

  const latestFinish = useRef(finish);
  useEffect(() => {
    latestFinish.current = finish;
  });
  useEffect(() => {
    if (!isWriting || !isFocused) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      latestFinish.current();
      return true;
    });
    return () => back.remove();
  }, [isWriting, isFocused]);
  const latestFail = useRef(fail);
  useEffect(() => {
    latestFail.current = fail;
  });
  const isOpening = scene !== null && !scene.isDrawn;
  useEffect(() => {
    if (!isOpening) return;
    const timer = setTimeout(() => latestFail.current(), OPEN_MS);
    return () => clearTimeout(timer);
  }, [isOpening, key]);

  const element = (
    <>
      {isMounted && (
        <View key="editor" pointerEvents={isWriting ? "auto" : "none"} accessibilityElementsHidden={!isWriting} importantForAccessibility={isWriting ? "auto" : "no-hide-descendants"} style={[styles.place, { paddingTop: topEdge(insets.top) }, (!isWriting || !scene?.isDrawn) && styles.hidden]}>
          <KeyboardAvoidingView behavior="padding" style={styles.fill}>
            <View style={styles.fill}>
              <PageFrame
                key={attempt}
                ref={frame}
                scrolls
                path={EDITOR_PATH}
                onMessage={hear}
                onFail={fail}
                onLink={(url) => finish(() => openLink(url))}
              />
              <LinearGradient pointerEvents="none" colors={[colors.background, colors.background, "rgba(244,244,243,0)"]} locations={[0, 0.6, 1]} style={styles.top} />
            </View>
            <View pointerEvents="box-none" style={[styles.bar, { bottom: bottomEdge(insets.bottom) }]}>
              {state.picked ? (
                <PickedBar ids={state.picked} give={give} />
              ) : (
                <FormatBar
                  state={state}
                  isFormat={isFormat}
                  onFormat={() => setFormat(!isFormat)}
                  onAdd={() => state.block && open(addBlockSheet((item) => add(state.block!.id, item)))}
                  onLink={() => open(linkSheet(false, (href) => give({ do: "link", href })))}
                  onOptions={() => state.block && showOptions(state.block)}
                  onDone={() => finish()}
                  give={give}
                />
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      )}
      {photo && <PhotoView key="photo" doc={current()} files={allFiles} at={photo} onMove={setPhoto} onClose={() => setPhoto(null)} />}
    </>
  );

  return {
    element,
    isWriting,
    drop,
    // Before leaving the screen
    leave: (then: () => void) => (isWriting ? finish(then) : then()),
    // null: at the end
    write: (blockId: string | null) => void start(blockId, true),
    showPhoto: setPhoto,
    // Options of a block outside the open editor
    options: (test: (block: DocBlock) => boolean) => {
      const block = placeOf(current(), test);
      if (!block) return;
      const opened = start(block.id, false);
      if (opened === null) return;
      showOptions(block, (command) => {
        if (command.do === "pick") setScene((now) => now && { ...now, isShown: true });
        tell({ type: "do", key: opened, command });
      });
    },
  };
}

const styles = StyleSheet.create({
  place: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background },
  hidden: { opacity: 0 },
  fill: { flex: 1 },
  top: { position: "absolute", top: 0, left: 0, right: 0, height: 60 },
  bar: { position: "absolute", left: GUTTER, right: GUTTER },
});
