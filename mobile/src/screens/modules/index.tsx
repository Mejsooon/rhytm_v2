import ChevronRight from "lucide-react-native/icons/chevron-right";
import CircleQuestionMark from "lucide-react-native/icons/circle-question-mark";
import FilePlus2 from "lucide-react-native/icons/file-plus-2";
import FileText from "lucide-react-native/icons/file-text";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import type { LucideIcon } from "lucide-react-native";
import MessageCircle from "lucide-react-native/icons/message-circle";
import Plus from "lucide-react-native/icons/plus";
import SearchIcon from "lucide-react-native/icons/search";
import SlidersVertical from "lucide-react-native/icons/sliders-vertical";
import Trash2 from "lucide-react-native/icons/trash-2";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";

import type { AccountModule, TileKey } from "@/features/modules/model";
import { rowsLabel } from "@/features/pages/rows-label";
import type { PhoneModules } from "@/features/phone/contract";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { storage } from "~/auth/storage";
import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Glass } from "~/components/glass";
import { Menu } from "~/components/menu";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";
import { useScreen } from "~/data/screens";
import { type Reply, useSend } from "~/data/use-send";
import { targetOf } from "~/screens/notifications/model";
import type { AddStart } from "~/screens/today/add-sheet";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";
import { useVault } from "~/vault/vault";

import { type Held, HeldTile } from "./held-tile";
import { VAULT } from "./look";
import { type Found, HEALTH_TILES, isFull, labelOf, moved, type Tile, TILE_ACTIONS, tileOf, tilesOf, vaultText } from "./model";
import { SearchEverywhere } from "./search";
import { Setup } from "./setup";
import { editParts, Emoji, limitParts, PageForm, removeParts } from "./sheets";
import { TileBody, tileLabel } from "./tile";

// Removed with the other copies of the account when it signs out
const SKIPPED = "screen-modules-skipped";
const LOADING: Tile = { value: "…", detail: "wczytuję", bars: [[{ from: 0, width: 100, shade: "none" }]] };

type Changes = Partial<Pick<PhoneModules, "modules" | "order">>;
// `base`: the copy a saved change was made on. Until another one comes, the screen shows the change.
type Local = { waiting: number; changes: Changes; base: PhoneModules | null };
const pending = ({ waiting, changes, base }: Local, loaded: PhoneModules) => (waiting > 0 || base === loaded ? changes : {});
type OpenSheet = { name: "edit" | "limit" | "page" } | { name: "remove"; key: AccountModule; isFromEdit: boolean };

export function ModulesScreen() {
  const { data, hasFailed, refresh } = useScreen("modules");
  if (data) return <Modules data={data} refresh={refresh} />;
  return (
    <Place title="Moduły">
      {hasFailed ? (
        <Card style={styles.failed}>
          <Txt color={colors.secondary}>Nie udało się wczytać modułów. Sprawdź internet i spróbuj ponownie.</Txt>
          <Button label="Spróbuj ponownie" onPress={() => void refresh()} />
        </Card>
      ) : (
        <Txt color={colors.secondary} style={styles.text}>
          Wczytuję…
        </Txt>
      )}
    </Place>
  );
}

function Modules({ data: loaded, refresh }: { data: PhoneModules; refresh: () => Promise<void> }) {
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  // Changes on their way to the server, until a new copy comes
  const [local, setLocal] = useState<Local>({ waiting: 0, changes: {}, base: null });
  const [refusals, setRefusals] = useState(0);
  const data = { ...loaded, ...pending(local, loaded) };
  const keys = tilesOf(data);

  const [view, setView] = useState<OpenSheet>({ name: "edit" });
  const [formId, setFormId] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const [over, setOver] = useState<"menu" | "search" | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [isSkipped, setSkipped] = useState<boolean | null>(null);
  const closeOver = useCallback(() => setOver(null), [setOver]);
  const closeHeld = useCallback(() => setHeld(null), [setHeld]);
  useFocusEffect(
    useCallback(
      () => () => {
        closeOver();
        closeHeld();
      },
      [closeOver, closeHeld],
    ),
  );
  useEffect(() => {
    storage.getItem(SKIPPED).then((saved) => setSkipped(saved !== null), () => setSkipped(false));
  }, []);

  const show = (next: OpenSheet) => {
    setView(next);
    if (next.name === "page") setFormId((id) => id + 1);
    setOpen(true);
  };
  const { send, submit } = useSend(refresh, "Nie wiadomo, czy strona powstała. Sprawdź na liście stron.", (result) => {
    if (!("limit" in result) || result.limit !== "modules") return false;
    show({ name: "limit" });
    return true;
  });
  const vault = useVault();
  const notYet = (what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);

  async function change(next: Changes, ask: () => Promise<CallResult<Reply>>, onSaved?: () => void) {
    if (!isOnline()) {
      setRefusals((count) => count + 1);
      return send(ask);
    }
    let isSaved = false;
    const saved = () => {
      isSaved = true;
      onSaved?.();
    };
    setLocal((last) => ({ ...last, waiting: last.waiting + 1, changes: { ...pending(last, loaded), ...next } }));
    await send(ask, saved, { waits: true }).finally(() => setLocal((last) => ({ ...last, waiting: last.waiting - 1, base: isSaved ? loaded : null })));
  }
  const saveOrder = (order: TileKey[]) => void change({ order }, () => run("setModuleOrder", order));
  const add = (key: AccountModule) => {
    if (data.modules.includes(key)) return;
    if (isFull(data)) return show({ name: "limit" });
    void change({ modules: [...data.modules, key] }, () => run("setModule", key, true));
  };
  const remove = (key: AccountModule) => {
    setOpen(false);
    const modules = data.modules.filter((other) => other !== key);
    // Above the limit of the plan it cannot come back
    const canUndo = !isFull({ plan: data.plan, modules });
    const undo = () => void change({ modules: data.modules }, () => run("setModule", key, true));
    void change({ modules }, () => run("setModule", key, false), () => toast(`Usunięto z konta: ${labelOf(key)}`, canUndo ? undo : undefined));
  };
  const addAll = (chosen: AccountModule[]) =>
    void change({ modules: chosen }, async () => {
      let answer = await run("setModule", chosen[0], true);
      for (const key of chosen.slice(1)) if (answer.ok && "result" in answer && answer.result.ok) answer = await run("setModule", key, true);
      return answer;
    });
  const skip = () => {
    setSkipped(true);
    void storage.setItem(SKIPPED, "1").catch(() => {});
  };

  const addToday = (start: AddStart) => router.navigate({ pathname: "/dzis", params: { dodaj: start, link: String(Date.now()) } });
  const addTransaction = () => router.navigate({ pathname: "/moduly/pieniadze", params: { add: "1", link: String(Date.now()) } });
  const addBook = () => router.navigate({ pathname: "/moduly/nauka", params: { add: "1", link: String(Date.now()) } });
  const addProject = () => router.navigate({ pathname: "/moduly/projekty", params: { add: "1", link: String(Date.now()) } });
  const addMeal = () => router.navigate({ pathname: "/moduly/odzywianie", params: { add: "1", link: String(Date.now()) } });
  const addTrip = () => router.navigate({ pathname: "/moduly/podroze", params: { add: "1", link: String(Date.now()) } });
  const openPage = (page: string) => router.navigate({ pathname: "/moduly/strony/[page]", params: { page } });
  // Sport and Food ask for the consent themselves
  const openTile = (key: TileKey) =>
    key === "sport" ? router.navigate("/moduly/sport") : key === "pieniadze" ? router.navigate("/moduly/pieniadze") : key === "nauka" ? router.navigate("/moduly/nauka") : key === "projekty" ? router.navigate("/moduly/projekty") : key === "odzywianie" ? router.navigate("/moduly/odzywianie") : router.navigate("/moduly/podroze");
  const openFound = (item: Found) => {
    const target = targetOf({ url: item.href }, null);
    if ("day" in target) return router.navigate({ pathname: "/kalendarz", params: { data: target.day, link: String(Date.now()) } });
    if ("conversation" in target) return;
    if ("habitId" in target) return router.navigate({ pathname: "/nawyki/[id]", params: { id: target.habitId } });
    if ("workout" in target) return router.navigate({ pathname: "/moduly/sport", params: { workout: target.workout, link: String(Date.now()) } });
    if ("month" in target) return router.navigate({ pathname: "/moduly/pieniadze", params: { ...(target.month && { month: target.month }), link: String(Date.now()) } });
    if ("planWeek" in target) return router.navigate({ pathname: "/moduly/odzywianie/plan", params: { week: String(target.planWeek), link: String(Date.now()) } });
    router.navigate(target.path);
  };
  const tile = (key: TileKey) => (key === "sport" || loaded.modules.includes(key) ? tileOf(key, data, now) : LOADING);
  const isSetup = data.modules.length === 0 && isSkipped === false;

  const parts: SheetParts =
    view.name === "limit"
      ? limitParts({ ...data, onPlans: () => { setOpen(false); notYet("Porównanie planów"); }, onFree: () => show({ name: "edit" }) })
      : view.name === "remove"
        ? removeParts({ ...data, tileKey: view.key, onRemove: () => remove(view.key), onKeep: () => (view.isFromEdit ? show({ name: "edit" }) : setOpen(false)) })
        : view.name === "page"
          ? { title: "Nowa strona", body: <PageForm key={formId} onCreate={(page) => void submit(() => run("createPage", page), ({ id }) => { setOpen(false); toast(`Utworzono stronę: ${page.title}`); openPage(id); }, { once: true })} /> }
          : editParts({ ...data, keys, refusals, onMove: (key, to) => saveOrder(moved(keys, key, to)), onRemove: (key) => key !== "sport" && show({ name: "remove", key, isFromEdit: true }), onAdd: add });

  return (
    <>
      <Place
        title="Moduły"
        left={
          isSetup ? (
            <View />
          ) : (
            <Press onPress={() => show({ name: "edit" })}>
              <Glass radius={22} style={styles.edit}>
                <Txt variant="bodyStrong">Edytuj</Txt>
              </Glass>
            </Press>
          )
        }
        right={
          <RoundButtons
            actions={[
              { Icon: SearchIcon, label: "Szukaj wszędzie", onPress: () => setOver("search") },
              { Icon: Plus, label: "Dodaj", onPress: () => setOver("menu") },
            ]}
          />
        }
        overlay={
          over === "menu" ? (
            <Menu
              label="Dodaj"
              width={230}
              items={[
                { label: "Dodaj moduł", Icon: LayoutGrid, onPress: () => show({ name: "edit" }) },
                { label: "Nowa strona", Icon: FilePlus2, onPress: () => show({ name: "page" }) },
              ]}
              onClose={closeOver}
            />
          ) : over === "search" ? (
            <SearchEverywhere
              account={data}
              onClose={closeOver}
              onOpen={openFound}
              onAction={(action) => {
                if ("add" in action) return addToday(action.add);
                if ("needs" in action && action.needs === "odzywianie") return addMeal();
                if ("needs" in action && action.needs === "podroze") return addTrip();
                closeOver();
                show({ name: "page" });
              }}
            />
          ) : (
            held && (
              <HeldTile
                held={held}
                tile={tile(held.key)}
                canAdd={data.hasHealth || !HEALTH_TILES.includes(held.key)}
                onOpen={() => openTile(held.key)}
                onAdd={() => {
                  const { add: start } = TILE_ACTIONS[held.key];
                  if (start) addToday(start);
                  else if (held.key === "pieniadze") addTransaction();
                  else if (held.key === "nauka") addBook();
                  else if (held.key === "projekty") addProject();
                  else if (held.key === "odzywianie") addMeal();
                  else if (held.key === "podroze") addTrip();
                }}
                onOrder={() => show({ name: "edit" })}
                onRemove={() => held.key !== "sport" && show({ name: "remove", key: held.key, isFromEdit: false })}
                onClose={closeHeld}
              />
            )
          )
        }
      >
        {isSetup ? <Setup isLimited={data.plan === "free"} onAdd={addAll} onSkip={skip} /> : <Tiles keys={keys} tile={tile} hidden={held?.key ?? null} onOpen={openTile} onHold={setHeld} />}
        {!isSetup && (
          <CardListSpaced>
            <Row
              title="Hasła"
              detail={vaultText(data.vault, vault.status === "unlocked")}
              leading={
                <View style={[styles.icon, { backgroundColor: VAULT.background }]}>
                  <LockKeyhole size={20} color={VAULT.color} />
                </View>
              }
              trailing={<Chevron />}
              onPress={() => router.navigate("/moduly/hasla")}
            />
          </CardListSpaced>
        )}
        <SectionHead title="Strony" link="Nowa strona" onLink={() => show({ name: "page" })} />
        {data.pages.length > 0 ? (
          <CardList inset={66}>
            {data.pages.map((page) => (
              <Row
                key={page.id}
                title={page.title.trim() || "Nowa strona"}
                detail={page.rows > 0 ? `baza danych, ${rowsLabel(page.rows)}` : "strona"}
                leading={
                  page.emoji ? (
                    <Emoji emoji={page.emoji} />
                  ) : (
                    <View style={[styles.icon, styles.page]}>
                      <FileText size={20} color={page.color ?? colors.secondary} />
                    </View>
                  )
                }
                trailing={<Chevron />}
                onPress={() => openPage(page.id)}
              />
            ))}
          </CardList>
        ) : (
          <Txt color={colors.secondary} style={styles.text}>
            Notatki, listy i bazy danych na wszystko, co nie ma swojego modułu.
          </Txt>
        )}
        <SectionHead title="Pozostałe" />
        <CardList inset={48}>
          {data.conversations && <More label="Rozmowy" Icon={MessageCircle} note={data.conversations.hasNew ? "nowa odpowiedź" : ""} onPress={() => router.navigate({ pathname: "/asystent", params: { view: "list" } })} />}
          <More label="Ustawienia" Icon={SlidersVertical} onPress={() => router.navigate("/moduly/ustawienia")} />
          <More label="Kosz" Icon={Trash2} note={data.trash ? String(data.trash) : ""} onPress={() => router.navigate("/moduly/kosz")} />
          <More label="Pomoc i opinie" Icon={CircleQuestionMark} onPress={() => router.navigate("/moduly/pomoc")} />
        </CardList>
      </Place>
      <Sheet open={isOpen} onClose={() => setOpen(false)} title={parts.title} subtitle={parts.subtitle}>
        {parts.body}
      </Sheet>
    </>
  );
}

const CardListSpaced = ({ children }: { children: React.ReactNode }) => (
  <View style={styles.vault}>
    <CardList>{children}</CardList>
  </View>
);
const Chevron = () => <ChevronRight size={18} color={colors.chevron} />;

const More = ({ label, Icon, note, onPress }: { label: string; Icon: LucideIcon; note?: string; onPress: () => void }) => (
  <Row
    isPlain
    title={label}
    accessibilityLabel={note ? `${label}, ${note}` : label}
    leading={<Icon size={20} color={colors.text} />}
    trailing={
      <>
        {note ? (
          <Txt variant="secondary" color={colors.secondary}>
            {note}
          </Txt>
        ) : null}
        <Chevron />
      </>
    }
    onPress={onPress}
  />
);

type TilesProps = { keys: TileKey[]; tile: (key: TileKey) => Tile; hidden: TileKey | null; onOpen: (key: TileKey) => void; onHold: (held: Held) => void };

// Two in a row; an odd one at the end takes the whole width
function Tiles({ keys, tile, hidden, onOpen, onHold }: TilesProps) {
  const rows = Array.from({ length: Math.ceil(keys.length / 2) }, (_, i) => keys.slice(i * 2, i * 2 + 2));
  return (
    <View style={styles.tiles}>
      {rows.map((row) => (
        <View key={row.join()} style={styles.pair}>
          {row.map((key) => (
            <TileCard key={key} tileKey={key} tile={tile(key)} isHidden={hidden === key} onOpen={() => onOpen(key)} onHold={onHold} />
          ))}
        </View>
      ))}
    </View>
  );
}

function TileCard({ tileKey, tile, isHidden, onOpen, onHold }: { tileKey: TileKey; tile: Tile; isHidden: boolean; onOpen: () => void; onHold: (held: Held) => void }) {
  const card = useRef<ViewInstance>(null);
  const hold = () => {
    impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
    card.current?.measureInWindow((x, y, width, height) => onHold({ key: tileKey, x, y, width, height }));
  };
  return (
    <View ref={card} collapsable={false} style={[styles.place, isHidden && styles.hidden]}>
      <Press
        accessibilityLabel={tileLabel(tileKey, tile)}
        accessibilityActions={[{ name: "longpress", label: "Więcej" }]}
        onAccessibilityAction={hold}
        delayLongPress={420}
        onLongPress={hold}
        onPress={onOpen}
        containerStyle={styles.fill}
        style={styles.fill}
      >
        <Card style={styles.tile}>
          <TileBody tileKey={tileKey} tile={tile} />
        </Card>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  failed: { padding: 20, gap: 14 },
  text: { paddingHorizontal: 4 },
  edit: { height: 44, paddingHorizontal: 18, justifyContent: "center" },
  tiles: { gap: 12 },
  pair: { flexDirection: "row", gap: 12 },
  place: { flex: 1, minWidth: 0 },
  hidden: { opacity: 0 },
  fill: { flexGrow: 1 },
  tile: { flexGrow: 1, minHeight: 148, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 13 },
  vault: { marginTop: 12 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  page: { backgroundColor: "#f0f0ef" },
});
