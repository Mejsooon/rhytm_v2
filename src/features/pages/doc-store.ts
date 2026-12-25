"use client";

// State of the page document: header and content. Saves run in order; content goes 600 ms after the last change with
// its version, so a change from another tab is rejected instead of overwritten.
import { toast } from "sonner";

import { showLimit } from "@/features/plan/limits";

import { setFavorite } from "./actions";
import { savePageBody, updatePage } from "./doc-actions";
import { refTracker, stamp, type DocBlock } from "./doc-model";
import type { LoadedPage } from "./load-page";
import { SAVE_ERROR } from "./messages";
import { PAGE_EVENT, type PageEventDetail } from "./page-event";

type Header = LoadedPage["page"];
export type SaveStatus = "saved" | "saving" | "error";
export type DocState = {
  page: Header;
  status: SaveStatus;
  // The document the editor mounts with; a new `revision` = the content came from the server and the editor has to be created
  // again
  start: { revision: number; doc: DocBlock[] };
  doc: DocBlock[];
};

const SAVE_DELAY = 600;
const RETRY_DELAY = 5000;

// `beforeSave`: databases and subpages still being created must exist before a document with their ids
export function createDocStore(data: LoadedPage, beforeSave: () => Promise<unknown>) {
  const { id } = data.page;
  let source = data;
  let state: DocState = { page: data.page, status: "saved", start: { revision: 0, doc: data.doc }, doc: data.doc };
  const listeners = new Set<() => void>();
  const setState = (patch: Partial<DocState>) => {
    state = { ...state, ...patch };
    listeners.forEach((f) => f());
  };

  let version = data.version;
  let trackRefs = refTracker(data.doc);
  let draft: DocBlock[] | null = null;
  // Sent without a response, so possibly saved. It is sent again before the next one, because the database recognizes
  // the same content.
  let uncertain: { doc: DocBlock[]; version: number } | null = null;
  // The content changed in another tab: later saves must lose too until a refresh
  let conflict = false;
  let headerPatch: Partial<Pick<Header, "title" | "icon" | "cover" | "narrow">> = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let queuedCount = 0;
  let dirty = false;
  // A save in the current series failed, even if the next ones went through
  let failed = false;
  // Content too long or a plan limit: retrying the same content would not help
  let paused = false;
  // The dialog opens once: every later edit retries the save and must not interrupt typing again
  let limitShown = false;

  const showError = (message: string) => void toast.error(message, { id: "page-error" });
  function schedule(ms = SAVE_DELAY) {
    clearTimeout(timer);
    timer = setTimeout(flush, ms);
  }
  // Returns false when it should be tried again in a moment
  function enqueue(job: () => Promise<boolean>) {
    queuedCount += 1;
    setState({ status: "saving" });
    queue = queue.then(async () => {
      if (!(await job().catch(() => false))) failed = true;
      queuedCount -= 1;
      if (queuedCount > 0) return;
      const ok = !failed;
      failed = false;
      const waiting = draft !== null || Object.keys(headerPatch).length > 0;
      setState({ status: !ok || conflict || paused ? "error" : waiting ? "saving" : "saved" });
      if (!ok) schedule(RETRY_DELAY);
    });
  }

  function flush() {
    clearTimeout(timer);
    if (Object.keys(headerPatch).length) {
      const patch = headerPatch;
      headerPatch = {};
      enqueue(async () => {
        const result = await updatePage(id, patch).catch(() => null);
        if (result?.ok) return (dirty = true);
        showError(result?.message ?? SAVE_ERROR);
        // A newer change of the same field wins
        headerPatch = { ...patch, ...headerPatch };
        return false;
      });
    }
    if (!draft || conflict || paused) return;
    const doc = draft;
    draft = null;
    const { removed, restored } = trackRefs(doc);
    enqueue(async () => {
      await beforeSave();
      if (conflict) return true;
      const putBack = () => (draft ??= doc);
      if (uncertain) {
        const p = await savePageBody(id, uncertain.doc, uncertain.version, [], []).catch(() => null);
        if (p?.ok) version = p.version;
        else if (!p?.code) {
          putBack();
          showError(SAVE_ERROR);
          return false;
        }
        uncertain = null;
      }
      const sentVersion = version;
      uncertain = { doc, version: sentVersion };
      const result = await savePageBody(id, doc, sentVersion, removed, restored).catch(() => null);
      if (result?.ok) {
        uncertain = null;
        limitShown = false;
        version = result.version;
        return (dirty = true);
      }
      putBack();
      if (!limitShown && showLimit(result)) limitShown = true;
      else showError(result?.message ?? SAVE_ERROR);
      // The general error does not tell whether the database managed to save, so this tries again
      if (!result || result.message === SAVE_ERROR) return false;
      uncertain = null;
      if (result.code) conflict = true;
      else paused = true;
      return true;
    });
  }

  return {
    get: () => state,
    subscribe(f: () => void) {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    setDoc(doc: DocBlock[]) {
      if (stamp(doc) === stamp(state.doc)) return;
      draft = doc;
      // On every change, not only on save: a database inserted and undone in between must also go to the trash
      trackRefs(doc);
      paused = false;
      setState({ doc, status: conflict ? "error" : "saving" });
      schedule();
    },
    // The title is saved together with the content, the rest at once
    setPage(patch: Partial<Pick<Header, "title" | "icon" | "cover" | "narrow">>) {
      headerPatch = { ...headerPatch, ...patch };
      setState({ page: { ...state.page, ...patch }, status: "saving" });
      const { title, icon } = patch;
      if (title !== undefined || icon !== undefined) {
        const detail: PageEventDetail = { id, ...(title !== undefined && { title }), ...(icon !== undefined && { icon }) };
        window.dispatchEvent(new CustomEvent(PAGE_EVENT, { detail }));
      }
      schedule("title" in patch ? SAVE_DELAY : 0);
    },
    setFavorite(favorite: boolean) {
      setState({ page: { ...state.page, favorite } });
      window.dispatchEvent(new CustomEvent(PAGE_EVENT, { detail: { id, favorite } satisfies PageEventDetail }));
      enqueue(async () => {
        const result = await setFavorite(id, favorite).catch(() => null);
        if (result?.ok) return true;
        setState({ page: { ...state.page, favorite: !favorite } });
        window.dispatchEvent(new CustomEvent(PAGE_EVENT, { detail: { id, favorite: !favorite } satisfies PageEventDetail }));
        showError(result?.message ?? SAVE_ERROR);
        return true;
      });
    },
    flush,
    idle: () => queue,
    // The editor is created again only when nothing waits to be saved and the content differs
    adopt(next: LoadedPage) {
      if (next === source) return;
      source = next;
      if (queuedCount > 0 || draft || Object.keys(headerPatch).length) {
        // Another tab saved something under our unsaved text: the version stays old, so the save will be rejected
        return;
      }
      // The response may have left the database before our last save
      if (next.version < version) return;
      conflict = false;
      uncertain = null;
      version = next.version;
      const contentChanged = stamp(next.doc) !== stamp(state.doc);
      if (contentChanged) trackRefs = refTracker(next.doc);
      setState({ page: next.page, status: "saved", ...(contentChanged && { doc: next.doc, start: { revision: state.start.revision + 1, doc: next.doc } }) });
    },
    unsaved: () => queuedCount > 0 || draft !== null || Object.keys(headerPatch).length > 0,
    async leave(): Promise<boolean> {
      flush();
      await queue;
      const wasDirty = dirty;
      dirty = false;
      return wasDirty;
    },
  };
}
export type DocStore = ReturnType<typeof createDocStore>;
