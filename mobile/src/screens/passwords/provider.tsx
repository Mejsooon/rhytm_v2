import { useRouter } from "expo-router";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { analyze, createFingerprint, type Fingerprint } from "@/features/passwords/analysis";
import type { Category, Entry, PasswordsData } from "@/features/passwords/model";
import type { PhonePasswords } from "@/features/phone/contract";
import { LIMIT_INFO } from "@/features/plan/limits";
import { lockTimeLabel } from "@/features/vault/settings";

import { Button } from "~/components/button";
import { Place } from "~/components/place";
import { BackPill } from "~/components/round-buttons";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useNetworkNotice } from "~/data/network";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";
import { useLatest } from "~/utils/use-latest";
import { copySecret } from "~/vault/clipboard";
import { useScreenPrivacy } from "~/vault/use-screen-privacy";
import { checkPassword, confirmWithFace, decrypt, hasDraft, isUnlocked, lockVault, logAccess, readDraft, receiveVault, saveDraft, takeDraftLoss, touchVault, useVault } from "~/vault/vault";

import { type CategoryDraft, categoryParts, type MoveDraft, moveDraft, moveParts } from "./category-sheets";
import { editDraft, type EntryDraft, entryParts, type FreshDraft, freshDraft, freshParts, newDraft, rebased, removeParts } from "./entry-sheets";
import { Locked, Setup, Unsupported } from "./locked";
import { masterPasswordParts } from "./master-password";
import { type Checks, isFull } from "./model";
import { type PasswordActions, usePasswordActions } from "./use-password-actions";

type NewSheet =
  | { name: "entry"; draft: EntryDraft }
  | { name: "fresh"; draft: FreshDraft }
  | { name: "category"; draft: CategoryDraft }
  | { name: "move"; draft: MoveDraft }
  | { name: "remove"; entry: Entry; onRemoved: () => void }
  | { name: "limit" }
  | { name: "confirm"; answer: (isConfirmed: boolean) => void };
type Open = NewSheet & { id: number };
type WithDraft = Extract<NewSheet, { draft: object }>;
const isUnsaved = (sheet: NewSheet): sheet is Extract<NewSheet, { name: "entry" | "fresh" }> => sheet.name === "entry" || sheet.name === "fresh";

type Value = {
  data: PasswordsData;
  isFree: boolean;
  // Nothing while the passwords are being looked at
  checks: Checks;
  print: Promise<Fingerprint>;
  isOffline: boolean;
  actions: PasswordActions;
  lock: () => void;
  copy: (text: string, what: "hasło" | "login") => Promise<boolean>;
  copyPassword: (entry: Entry) => Promise<void>;
  // null: refused, or it cannot be read
  readPassword: (entry: Entry) => Promise<string | null>;
  readNote: (entry: Entry) => Promise<string | null>;
  // After a refused save: the open form goes on from the newest entry
  catchUp: () => Promise<void>;
  openNew: (tab: string | null) => void;
  openEdit: (entry: Entry) => void;
  openFresh: (entry: Entry) => void;
  openRemove: (entry: Entry, onRemoved: () => void) => void;
  // null: a new one
  openCategory: (category: Category | null) => void;
};
const PasswordsContext = createContext<Value | null>(null);
export function usePasswords(): Value {
  const value = useContext(PasswordsContext);
  if (!value) throw new Error("Outside of PasswordsProvider");
  return value;
}

// Tells why the vault closed by itself, and that an unsaved form is gone
export function useVaultMessages() {
  const toast = useToast();
  const { status, lockedBy, settings } = useVault();
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && lockedBy === "idle") toast(`Sejf zablokowany po ${lockTimeLabel(settings.lockMin)} bezczynności`);
    wasOpen.current = status === "unlocked";
    if (takeDraftLoss()) toast("Sejf założono od nowa na innym urządzeniu. Niezapisanego hasła nie da się odzyskać.");
  }, [status, lockedBy, settings.lockMin, toast]);
}

// One copy of the vault for all its screens, and nothing decrypted anywhere once it is closed
export function PasswordsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("passwords");
  const { status, generation } = useVault();
  useScreenPrivacy();
  useVaultMessages();
  useEffect(() => {
    if (loaded) void receiveVault(loaded.vault, loadedAt);
  }, [loaded, loadedAt]);
  // The vault was made anew, and its entries are no longer those from before
  const isOther = loaded !== null && loaded !== undefined && status === "unlocked" && loaded.vault.vault?.generation !== generation;
  const askAgain = useLatest(refresh);
  useEffect(() => {
    if (isOther) void askAgain()();
  }, [isOther, loadedAt, askAgain]);

  if (loaded && status === "unlocked" && !isOther)
    return (
      <View style={styles.fill} onTouchStart={touchVault}>
        <Content loaded={loaded} refresh={refresh}>
          {children}
        </Content>
      </View>
    );
  return (
    <Place title="Hasła" left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}>
      {status === "unsupported" ? (
        <Unsupported />
      ) : !loaded || status === "loading" || isOther ? (
        hasFailed ? (
          <Failed what="haseł" onRetry={() => void refresh()} />
        ) : (
          <Txt color={colors.secondary}>Wczytuję hasła.</Txt>
        )
      ) : status === "none" ? (
        <Setup />
      ) : (
        <Locked data={loaded.data} onReset={() => void refresh()} />
      )}
    </Place>
  );
}

let nextId = 1;
const READ_ONLY = "Offline sejf jest tylko do odczytu";

function Content({ loaded: { data, plan }, refresh, children }: { loaded: PhonePasswords; refresh: () => Promise<void>; children: React.ReactNode }) {
  const toast = useToast();
  const { settings, face } = useVault();
  const isOffline = useNetworkNotice() === "offline";
  const [print] = useState(createFingerprint);
  const [checks, setChecks] = useState<Checks>({});
  const { entries } = data;
  useEffect(() => {
    let isCurrent = true;
    void print
      .then((make) => analyze(entries, decrypt, make))
      // A lock in the meantime makes every password look unreadable
      .then((result) => isCurrent && isUnlocked() && setChecks(result))
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [entries, print]);

  const [sheet, setSheet] = useState<Open | null>(null);
  const [openId, setOpenId] = useState(0);
  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  // By the user, or after a save: nothing is left to come back to
  const finish = () => {
    if (sheet?.name === "confirm") sheet.answer(false);
    if (sheet && isUnsaved(sheet)) void saveDraft(null);
    close();
  };
  const isOpen = openId !== 0 && openId === sheet?.id;
  useEffect(() => {
    if (isOpen && sheet && isUnsaved(sheet)) void saveDraft(JSON.stringify({ name: sheet.name, draft: sheet.draft }));
  }, [isOpen, sheet]);

  const latestData = useLatest(data);
  const decryptEntry = async (entry: Entry): Promise<EntryDraft["stored"]> => {
    const plain = async (secret: Entry["password"]) => (secret === null ? "" : secret === "broken" ? null : decrypt(secret));
    const [password, note] = await Promise.all([plain(entry.password), plain(entry.note)]);
    return { password, note };
  };
  // What both forms need when their entry has changed elsewhere
  const newerFor = async (entry: Entry | null) => {
    const now = entry && latestData().entries.find(({ id }) => id === entry.id);
    if (!now || now.version === entry.version) return null;
    const stored = await decryptEntry(now);
    return isUnlocked() ? { entry: now, stored } : null;
  };
  type Newer = NonNullable<Awaited<ReturnType<typeof newerFor>>>;
  const moveOn = <Any extends Extract<NewSheet, { name: "entry" | "fresh" }>>(form: Any, { entry, stored }: Newer): Any => ({ ...form, draft: form.name === "entry" ? rebased(form.draft, entry, stored) : { ...form.draft, entry } });
  const CHANGED = "Ten wpis zmienił się w międzyczasie. Sprawdź go i zapisz jeszcze raz.";
  const catchUp = async () => {
    if (!sheet || !isUnsaved(sheet)) return;
    const { id } = sheet;
    const newer = await newerFor(sheet.draft.entry);
    if (!newer) return;
    setSheet((now) => (now?.id === id && isUnsaved(now) ? moveOn(now, newer) : now));
    toast(CHANGED);
  };
  // The form from before a lock
  const restore = async () => {
    const text = await readDraft();
    if (!text) return;
    const { name, draft } = JSON.parse(text) as { name: "entry"; draft: EntryDraft } | { name: "fresh"; draft: FreshDraft };
    const newer = await newerFor(draft.entry);
    if (newer) {
      toast(CHANGED);
      return show(moveOn({ name, draft } as Extract<NewSheet, { name: "entry" | "fresh" }>, newer));
    }
    const isThere = !draft.entry || latestData().entries.some(({ id }) => id === draft.entry?.id);
    if (name === "fresh") return isThere ? show({ name, draft }) : void saveDraft(null);
    if (!isThere) toast("Tego wpisu nie ma już w sejfie. Zapis doda nowy.");
    show({ name, draft: isThere ? draft : { ...draft, entry: null, stored: { password: "", note: "" } } });
  };
  const restoreOnce = useLatest(restore);
  useEffect(() => {
    if (hasDraft()) void restoreOnce()().catch(() => {});
  }, [restoreOnce]);

  const actions = usePasswordActions(data, refresh, () => show({ name: "limit" }));

  const confirmReveal = async (): Promise<boolean> => {
    if (!settings.askOnReveal) return true;
    if (face.isReady && (await confirmWithFace())) return true;
    if (!isUnlocked()) return false;
    return new Promise((answer) => show({ name: "confirm", answer }));
  };
  const copy = async (text: string, what: "hasło" | "login") => {
    const isCopied = await copySecret(text, settings.clearClipboard, () => toast("Schowek wyczyszczony"));
    toast(!isCopied ? "Nie udało się skopiować." : `Skopiowano ${what}${settings.clearClipboard ? ", schowek wyczyścimy za 30 s" : ""}`);
    return isCopied;
  };
  const read = async (secret: Entry["password"]): Promise<string | null> => {
    if (!secret) return null;
    if (!(await confirmReveal())) return null;
    const text = secret === "broken" ? null : await decrypt(secret);
    if (text === null && isUnlocked()) toast("Nie udało się tego odszyfrować.");
    return text;
  };
  const readPassword = async (entry: Entry) => {
    const text = await read(entry.password);
    if (text !== null) logAccess(entry.id, "revealed");
    return text;
  };
  const open = (action: () => void) => (isOffline ? toast(READ_ONLY) : actions.whenFresh(action));
  // As it is in the newest copy
  const withFresh = (entry: Entry, action: (now: Entry) => void) =>
    open(() => {
      const now = latestData().entries.find(({ id }) => id === entry.id);
      if (now) action(now);
    });

  const value: Value = {
    data,
    isFree: plan === "free",
    checks,
    print,
    isOffline,
    actions,
    lock: () => {
      lockVault("button");
      toast("Sejf zablokowany");
    },
    copy,
    copyPassword: async (entry) => {
      const text = await read(entry.password);
      if (text !== null && (await copy(text, "hasło"))) logAccess(entry.id, "copied");
    },
    readPassword,
    readNote: (entry) => read(entry.note),
    catchUp,
    openNew: (tab) => open(() => show(isFull(latestData(), plan) ? { name: "limit" } : { name: "entry", draft: newDraft(latestData(), tab) })),
    openEdit: (entry) =>
      withFresh(entry, async (now) => {
        if (!(await confirmReveal())) return;
        const stored = await decryptEntry(now);
        if (isUnlocked()) show({ name: "entry", draft: editDraft(now, stored) });
      }),
    openFresh: (entry) => withFresh(entry, (now) => show({ name: "fresh", draft: freshDraft(now) })),
    openRemove: (entry, onRemoved) => withFresh(entry, (now) => show({ name: "remove", entry: now, onRemoved })),
    openCategory: (category) => open(() => show({ name: "category", draft: { category, name: category?.name ?? "" } })),
  };

  const partsOf = (current: Open): SheetParts => {
    const { id } = current;
    const changer =
      <Name extends WithDraft["name"]>(name: Name) =>
      (next: Partial<Extract<WithDraft, { name: Name }>["draft"]>) => {
        touchVault();
        setSheet((now) => (now?.id === id && now.name === name && "draft" in now ? ({ ...now, draft: { ...now.draft, ...next } } as Open) : now));
      };
    switch (current.name) {
      case "entry":
        return entryParts({ draft: current.draft, change: changer("entry"), close: finish });
      case "fresh":
        return freshParts({ draft: current.draft, change: changer("fresh"), close: finish });
      case "category":
        return categoryParts({ draft: current.draft, change: changer("category"), close, onMove: () => current.draft.category && show({ name: "move", draft: moveDraft(current.draft.category, data.categories) }) });
      case "move":
        return moveParts({ draft: current.draft, count: entries.filter(({ categoryId }) => categoryId === current.draft.category.id).length, change: changer("move"), close });
      case "remove":
        return removeParts(current.entry, () =>
          void actions.remove(current.entry, () => {
            close();
            current.onRemoved();
          }),
        );
      case "limit":
        return {
          title: `Masz już ${LIMIT_INFO.passwords.limit} haseł`,
          subtitle: "Tyle mieści plan Free. Wszystkie zostają i nadal możesz je zmieniać. W Pro nie ma limitu.",
          body: (
            <Button
              label="Zobacz plany"
              onPress={() => {
                close();
                toast("Porównanie planów: jeszcze nie działa w tej wersji aplikacji.");
              }}
            />
          ),
        };
      case "confirm":
        return masterPasswordParts({
          subtitle: "Podaj je przed pokazaniem albo skopiowaniem.",
          label: "Potwierdź",
          onSubmit: async (password) => {
            const result = await checkPassword(password);
            if (result.ok) {
              close();
              current.answer(isUnlocked());
            }
            return result;
          },
        });
    }
  };
  const parts = sheet && partsOf(sheet);
  return (
    <PasswordsContext value={value}>
      {children}
      {parts && (
        <Sheet open={isOpen} onClose={finish} title={parts.title} subtitle={parts.subtitle} isTall={parts.isTall}>
          <View key={sheet.id} onTouchStart={touchVault} style={parts.isTall ? styles.shrink : styles.body}>
            {parts.body}
          </View>
        </Sheet>
      )}
    </PasswordsContext>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, shrink: { flexShrink: 1, minHeight: 0 }, body: { gap: 14 } });
