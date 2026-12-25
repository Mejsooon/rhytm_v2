import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AppState, Linking } from "react-native";

import type { DatabaseStore } from "@/features/pages/database-engine";
import type { DocBlock } from "@/features/pages/doc-model";
import type { LoadedDatabase, SubpageInfo } from "@/features/pages/load-page";
import { linkHref } from "@/features/pages/page-model";
import type { PhoneFiles } from "@/features/phone/contract";

import { ORIGIN } from "~/api/call";
import { Sheet, type SheetParts } from "~/components/sheet";
import { useHideToast, useToast } from "~/components/toast";

import { createEngines, type Engines } from "./engines";

// What only the phone knows about a database: it is not saved
export type Look = {
  // null: the search field is closed
  query: string | null;
  expanded: ReadonlySet<string>;
  // null: rows are not being selected
  picked: ReadonlySet<string> | null;
  // "2026-11", and a day of it
  month: string | null;
  day: string | null;
};
const NO_ROWS: ReadonlySet<string> = new Set();
const LOOK: Look = { query: null, expanded: NO_ROWS, picked: null, month: null, day: null };

type Title = string | ((store: DatabaseStore) => string);
export type PagesSheet = Omit<SheetParts, "title"> & { title: Title; databaseId?: string };
type Value = {
  engines: Engines;
  looks: Record<string, Look>;
  changeLook: (id: string, patch: Partial<Look>) => void;
  open: (sheet: PagesSheet) => void;
  close: () => void;
  notYet: (what: string) => void;
};
const PagesContext = createContext<Value | null>(null);
export function usePages(): Value {
  const value = useContext(PagesContext);
  if (!value) throw new Error("Outside of PagesProvider");
  return value;
}

export function PagesProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const hideToast = useHideToast();
  const [engines] = useState(() => createEngines(toast, hideToast));
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const [sheet, setSheet] = useState<{ id: number; parts: PagesSheet } | null>(null);
  const [isOpen, setOpen] = useState(false);

  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => state !== "active" && engines.flush());
    return () => {
      app.remove();
      engines.flush();
    };
  }, [engines]);

  const changeLook = useCallback((id: string, patch: Partial<Look>) => setLooks((all) => ({ ...all, [id]: { ...(all[id] ?? LOOK), ...patch } })), []);
  const open = useCallback((parts: PagesSheet) => {
    setSheet((last) => ({ id: (last?.id ?? 0) + 1, parts }));
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const notYet = useCallback((what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`), [toast]);

  const value = useMemo(() => ({ engines, looks, changeLook, open, close, notYet }), [engines, looks, changeLook, open, close, notYet]);
  return (
    <PagesContext value={value}>
      {children}
      {sheet && <OpenSheet key="sheet" isOpen={isOpen} id={sheet.id} parts={sheet.parts} onClose={close} />}
    </PagesContext>
  );
}

function OpenSheet({ isOpen, id, parts, onClose }: { isOpen: boolean; id: number; parts: PagesSheet; onClose: () => void }) {
  const store = useDatabase(parts.databaseId ?? "");
  const title = typeof parts.title === "string" ? parts.title : store ? parts.title(store) : "";
  return (
    <Sheet open={isOpen} onClose={onClose} title={title} subtitle={parts.subtitle} isTall={parts.isTall}>
      <SheetBody key={id}>{parts.body}</SheetBody>
    </Sheet>
  );
}
const SheetBody = ({ children }: { children: React.ReactNode }) => children;

const nothing = () => () => {};
// null: it is not on any opened page
export function useDatabase(id: string): DatabaseStore | null {
  const engine = usePages().engines.find(id);
  return useSyncExternalStore(engine?.subscribe ?? nothing, () => engine?.get() ?? null, () => null);
}
export function useLook(id: string): [Look, (patch: Partial<Look>) => void] {
  const { looks, changeLook } = usePages();
  const change = useCallback((patch: Partial<Look>) => changeLook(id, patch), [changeLook, id]);
  return [looks[id] ?? LOOK, change];
}

const NONE: LoadedDatabase[] = [];
// Databases that came with a screen. They are ready in the same drawing.
export function useLoadedDatabases(databases: LoadedDatabase[] = NONE, today: string, loadedAt: number, refresh: () => Promise<void>) {
  const { engines } = usePages();
  const loaded = useMemo(() => {
    const how = { today, loadedAt, refresh };
    engines.prepare(databases, how);
    return how;
  }, [engines, databases, today, loadedAt, refresh]);
  useEffect(() => engines.adopt(databases, loaded), [engines, databases, loaded]);
}

// How the text around is changed. A block is found by its id, a database by what it shows.
export type TextEdit = { write: (blockId: string | null) => void; showPhoto: (blockId: string) => void; options: (test: (block: DocBlock) => boolean) => void };
// Around the content of a page or a row
type ContentValue = { pageId: string; rowId: string | null; today: string; files: PhoneFiles; subpages: SubpageInfo[]; edit?: TextEdit };
export const ContentContext = createContext<ContentValue>({ pageId: "", rowId: null, today: "", files: {}, subpages: [] });
export const useContent = () => useContext(ContentContext);

const PAGE_LINK = /^\/strony\/([0-9a-f-]{36})(?:\?(?:.*&)?wiersz=([0-9a-f-]{36}))?/;
// An address in a text or a cell: a page of rhytm opens here, the rest in the browser
export function useOpenLink() {
  const router = useRouter();
  const toast = useToast();
  return (address: string) => {
    const href = address.startsWith("/") ? ORIGIN + address : linkHref(address);
    if (!href) return toast("Ten link nie działa.");
    const [, page, row] = (href.startsWith(`${ORIGIN}/`) && PAGE_LINK.exec(href.slice(ORIGIN.length))) || [];
    if (page) return router.push({ pathname: "/moduly/strony/[page]", params: { page, ...(row && { row }) } });
    void Linking.openURL(href).catch(() => toast("Nie udało się otworzyć linku."));
  };
}
