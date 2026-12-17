"use client";

// The root and the screen state survive a lock, but services, logins and addresses are in the DOM only with the vault
// open.
import { startTransition, useEffect, useEffectEvent, useLayoutEffect, useMemo, useOptimistic, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { MoneyReadouts } from "@/features/money/readouts";
import { deleteRow, restoreRow } from "@/features/pages/actions";
import { BLAD_ZAPISU } from "@/features/sport/sport-dialog";
import { lockTimeLabel } from "@/features/vault/settings";
import { useSecretClipboard } from "@/features/vault/use-secret-clipboard";
import { VaultBanner } from "@/features/vault/vault-banner";
import { useVault } from "@/features/vault/vault-provider";
import { VaultSetup } from "@/features/vault/vault-setup";
import { VaultUnlockCard } from "@/features/vault/vault-unlock-card";
import { cn } from "@/lib/utils";
import { logAccess } from "./access-log";
import { analyze, createFingerprint, type Fingerprint } from "./analysis";
import { CategoriesDialog } from "./categories-dialog";
import { EntriesTable, type Filter } from "./entries-table";
import { EntryDetails } from "./entry-details";
import { generatePassword } from "./generator";
import { filterEntries, newEntryCategory, readouts, type Check, type Entry, type PasswordsData } from "./model";
import { GENERATOR, PasswordDialog, type PasswordForm, type Stored, type SavedEntry } from "./password-dialog";
import { useEntryToast } from "./use-entry-toast";
import { VaultBackdrop } from "./vault-backdrop";
import { VaultBar } from "./vault-bar";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const NO_FILTER: Filter = { tab: null, issue: null, q: "" };
const NO_CHECKS: Record<string, Check> = {};

type OpenDialog =
  | { kind: "password"; entry: Entry | null; stored: Stored; initial: PasswordForm; version: string | null; reveal: boolean; asks: boolean; notice?: string }
  | { kind: "categories" };

// Outside the component: React remembers the last reducer, and an arrow function from a render would hold the plain
// password from `dialog`
const append = (list: SavedEntry[], saved: SavedEntry) => [...list, saved];

export function PasswordsView({ data: serverData }: { data: PasswordsData }) {
  const router = useRouter();
  const showToast = useEntryToast();
  const copy = useSecretClipboard((text) => showToast(text, "Skopiowano"));
  const vault = useVault();
  const { status, decrypt, userId, cancelReveal } = vault;
  const unlocked = status === "unlocked";

  // Entries saved in this window, before they arrive from the server: without them "Edytuj" right after a save would
  // take the old version. Successive saves of one entry are chained by version, and another version from the server
  // wins. A reducer, because `addSaved` goes into "Cofnij" in a toast: it is a stable React function, not an arrow
  // function from a render with the plain `dialog`.
  const [savedEntries, addSaved] = useReducer(append, []);
  const currentEntries = useMemo(
    () => (savedEntries.length === 0 ? serverData.entries : serverData.entries.map((e) => savedEntries.reduce((result, saved) => (saved.entry.id === result.id && saved.replaced === result.version ? saved.entry : result), e))),
    [savedEntries, serverData.entries],
  );
  // An entry being removed disappears at once and returns when the save fails
  const [entries, removeEntry] = useOptimistic(currentEntries, (list, id: string) => list.filter((e) => e.id !== id));
  const data: PasswordsData = { ...serverData, entries };

  const [filter, setFilter] = useState(NO_FILTER);
  const [selectedId, setSelectedId] = useState<string | null>(() => filterEntries(serverData.entries, NO_CHECKS, serverData.today, NO_FILTER)[0]?.id ?? null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  // The results fit only the entries they were made from; fingerprints are compared with the `print` function of the
  // same analysis. result null = the analysis failed
  const [analysis, setAnalysis] = useState<{ entries: Entry[]; result: { checks: Record<string, Check>; print: Fingerprint } | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  // A lock erases the results; so does unlocking, because an analysis cut off by a lock may still have managed to save
  // its own
  const [previousStatus, setPreviousStatus] = useState(status);
  if (previousStatus !== status) {
    setPreviousStatus(status);
    setAnalysis(null);
    setDialog(null);
  }
  // The vault was closed while the screen was watched: after unlocking the draft returns without a second master
  // password question
  const closedHere = useRef(false);
  // The vault was open on this screen: a lock from elsewhere is not mentioned after coming back
  const wasOpen = useRef(false);
  // A left route stays in <Activity> with its state, so the dialog is closed here
  useLayoutEffect(
    () => () => {
      setDialog(null);
      closedHere.current = false;
      wasOpen.current = false;
      cancelReveal();
    },
    [cancelReveal],
  );
  // A new number drops the opening of a dialog in progress: a lock, leaving the screen or another click
  const latestRequest = useRef(0);
  useLayoutEffect(
    () => () => {
      latestRequest.current += 1;
    },
    [status],
  );
  // Saves of the password dialog in progress, also when the dialog is already gone
  const pendingSaves = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!unlocked) return;
    let current = true;
    void (async () => {
      const print = await createFingerprint();
      const checks = await analyze(currentEntries, decrypt, print);
      if (current) setAnalysis({ entries: currentEntries, result: { checks, print } });
    })().catch(() => {
      // Without the error's content, because it could hold the entry's data
      if (current) setAnalysis({ entries: currentEntries, result: null });
    });
    return () => {
      current = false;
    };
  }, [unlocked, currentEntries, decrypt, attempt]);
  const current = analysis?.entries === currentEntries ? analysis : null;
  const checks = current?.result?.checks ?? NO_CHECKS;
  const failed = current !== null && current.result === null;

  // The selection and entries seen after an await, the dialog from before a lock
  const latest = useRef({ selectedId, entries, dialog });
  // Before `latest` is refreshed, because the lock has already closed the dialog
  const onStatusChange = useEffectEvent(() => {
    reportLoss();
    if (status === "unlocked") {
      const ask = !closedHere.current;
      closedHere.current = false;
      wasOpen.current = true;
      if (vault.draft.current) void restoreDraft(ask);
      return;
    }
    closedHere.current = true;
    const seenOpen = wasOpen.current;
    wasOpen.current = false;
    if (status !== "locked") return;
    if (latest.current.dialog?.kind === "password" && vault.draft.current) toast("Sejf się zablokował. Okno wróci po odblokowaniu.");
    else if (seenOpen && vault.idleLock.current) toast(`Sejf zablokowany po ${lockTimeLabel(vault.settings.lockMin)} bezczynności`);
  });
  useEffect(() => onStatusChange(), [status]);
  useEffect(() => {
    latest.current = { selectedId, entries, dialog };
  });

  function recordAccess(e: Entry, kind: "revealed" | "copied") {
    if (!userId) return;
    logAccess(userId, e.id, kind);
    setHistoryVersion((n) => n + 1);
  }

  async function copyPassword(e: Entry) {
    const { password } = e;
    if (!password || password === "broken") return;
    // The entry from the moment of the click: when the selection or the entry changes in the meantime, nothing reaches
    // the clipboard
    const selectedAtClick = latest.current.selectedId;
    const stillSame = () => latest.current.selectedId === selectedAtClick && latest.current.entries.some((x) => x.id === e.id && x.version === e.version);
    if (!(await vault.confirmReveal())) return;
    const copied = await copy(
      async () => {
        const text = await decrypt(password);
        if (!stillSame()) return null;
        if (text === null) throw new Error("unreadable");
        return text;
      },
      e.service ? `hasło do ${e.service}` : "hasło",
    );
    if (copied) recordAccess(e, "copied");
  }

  function deleteEntry(e: Entry) {
    startTransition(async () => {
      removeEntry(e.id);
      const result = await deleteRow(e.id, e.version).catch(() => null);
      if (result?.ok) {
        setSelectedId((id) => (id === e.id ? null : id));
        showToast(`Usunięto „${e.service || "Bez nazwy"}” z sejfu`, "Usunięto wpis z sejfu", () => restoreRow(e.id, result.updatedAt));
      } else {
        toast.error(result?.message ?? BLAD_ZAPISU);
      }
      // Still inside the transition, so the new data comes in together with the end of the optimistic change
      router.refresh();
    });
  }

  async function readSecrets(e: Entry): Promise<Stored> {
    const text = async (v: Entry["password"]) => (v === null ? "" : v === "broken" ? null : await decrypt(v).catch(() => null));
    const [password, note] = await Promise.all([text(e.password), text(e.note)]);
    return { password, note };
  }

  function reportLoss() {
    if (vault.takeDraftLoss()) toast.error("Sejf założono od nowa w innej karcie. Niezapisanego hasła nie da się odzyskać.");
  }

  // An unsaved dialog after a lock or coming back to the screen. A cancelled master password question keeps the draft.
  // true = the dialog is open.
  async function restoreDraft(ask: boolean): Promise<boolean> {
    const requestId = ++latestRequest.current;
    // A save sent before the lock may still succeed, and then the draft is gone
    await pendingSaves.current;
    if (requestId !== latestRequest.current || !vault.draft.current) return false;
    if (ask && !(await vault.confirmReveal())) return false;
    const text = await vault.readDraft();
    reportLoss();
    if (text === null || requestId !== latestRequest.current) return false;
    const draft = JSON.parse(text) as { entryId: string | null; version: string | null; form: PasswordForm };
    const entry = latest.current.entries.find((e) => e.id === draft.entryId) ?? null;
    const stored = entry ? await readSecrets(entry) : { password: "", note: "" };
    if (requestId !== latestRequest.current) return false;
    setDialog({
      kind: "password",
      entry,
      stored,
      initial: draft.form,
      version: entry && draft.version,
      reveal: false,
      asks: true,
      notice: draft.entryId !== null && !entry ? "Tego wpisu nie ma już w sejfie. Zapis doda nowy." : undefined,
    });
    return true;
  }

  // entry null = a new entry
  async function openEntry(chosen: Entry | null, generate: boolean) {
    // A new dialog would replace an unsaved draft, for example after a cancelled master password question
    if (vault.draft.current) {
      const expectedRequest = latestRequest.current + 1;
      if (await restoreDraft(true)) return void toast("Najpierw zapisz albo odrzuć to hasło.");
      // Cancelled, locked or something else was clicked; an unreadable draft is already gone and does not stop the new
      // dialog
      if (vault.draft.current || expectedRequest !== latestRequest.current) return;
    }
    const requestId = ++latestRequest.current;
    if (chosen === null) {
      const initial = { service: "", login: "", url: "", password: generatePassword(GENERATOR), note: "", categoryId: newEntryCategory(data, filter.tab), tfa: false };
      return setDialog({ kind: "password", entry: null, stored: { password: "", note: "" }, initial, version: null, reveal: false, asks: false });
    }
    if (!(await vault.confirmReveal())) return;
    // The entry may have refreshed while the question was open
    const entry = latest.current.entries.find((e) => e.id === chosen.id);
    if (!entry || requestId !== latestRequest.current) return;
    const stored = await readSecrets(entry);
    if (requestId !== latestRequest.current) return;
    const { service, login, url, categoryId, tfa } = entry;
    const password = generate ? generatePassword(GENERATOR) : (stored.password ?? "");
    setDialog({
      kind: "password",
      entry,
      stored,
      initial: { service, login, url, password, note: stored.note ?? "", categoryId, tfa },
      version: entry.version,
      reveal: generate,
      asks: false,
    });
  }
  const add = () => void openEntry(null, true);

  return (
    <div className="relative flex min-w-0 flex-1 flex-col">
      <ModuleHeader
        title="Hasła"
        webAction={
          unlocked && (
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={add}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj hasło
            </Button>
          )
        }
      />

      {status === "unsupported" && (
        <div className="px-7 pt-6">
          <VaultBanner />
        </div>
      )}

      {vault.loadFailed && (
        <div className="px-7 pt-6">
          <div role="alert" className="flex items-center justify-between gap-3 rounded-[12px] border border-black/[.07] bg-white px-6 py-4 text-sm shadow-xs">
            Nie udało się wczytać sejfu.
            <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]" onClick={vault.retry}>
              Spróbuj ponownie
            </Button>
          </div>
        </div>
      )}

      {/* The card lies in the same grid cell as the skeleton, so the page grows with it */}
      {(status === "locked" || status === "none" || (status === "loading" && !vault.loadFailed)) && (
        <div className="grid px-7 pt-6 pb-10 *:[grid-area:1/1]">
          <VaultBackdrop />
          {status === "loading" && (
            <span role="status" className="sr-only">
              Wczytywanie sejfu…
            </span>
          )}
          {status === "locked" && (
            <div className="z-[2] mt-24 w-[420px] justify-self-center">
              <VaultUnlockCard count={entries.length} />
            </div>
          )}
          {status === "none" && (
            <div className="z-[2] mt-9 w-[480px] justify-self-center">
              <VaultSetup />
            </div>
          )}
        </div>
      )}

      {unlocked && (
        <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
          <div className={ENTRANCE}>
            <span className="kk">:: 01 · Hasła · sejf zero-knowledge</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Hasła<span className="text-[#8a8a86]"> / sejf</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">Szyfrowane end-to-end. Odszyfrowujemy tylko w tej przeglądarce, po wpisaniu hasła głównego.</p>
          </div>

          <VaultBar className={cn("[animation-delay:30ms]", ENTRANCE)} />

          <div
            className={cn(
              "[animation-delay:60ms] [&_[data-slot=progress]]:mt-[7px] [&_[data-slot=progress]]:mb-[3px] [&_[data-slot=progress-indicator]]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] [&_b]:font-sans! [&_b]:text-[32px]!",
              ENTRANCE,
            )}
          >
            <MoneyReadouts
              label="Raport bezpieczeństwa"
              items={readouts(data, checks, filter.issue).map((r) => ({
                k: r.k,
                v: r.v,
                u: r.u,
                bar: r.bar ?? undefined,
                barTone: true,
                note: failed && r.v === "—" ? "nie sprawdzono" : r.d,
                noteEnd: r.dEnd,
                noteTone: r.tone ? ({ up: "up", dn: "down", rk: "warn" } as const)[r.tone] : undefined,
                sub: r.sub,
                tip: { rows: r.rows, note: r.note },
                pressed: r.issue !== null && r.issue === filter.issue,
                onClick: () => setFilter((f) => ({ ...f, tab: null, issue: r.issue === f.issue ? null : r.issue })),
              }))}
            />
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-4 max-[1340px]:grid-cols-1">
            <section aria-labelledby="pl-t" className={cn("@container/entries min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs [animation-delay:90ms]", ENTRANCE)}>
              <EntriesTable
                data={data}
                checks={checks}
                failed={failed}
                filter={filter}
                selectedId={selectedId}
                onFilter={(f) => setFilter((prev) => ({ ...prev, ...f }))}
                onSelect={setSelectedId}
                onCopy={(e) => void copyPassword(e)}
                onRetry={() => {
                  setAnalysis(null);
                  setAttempt((n) => n + 1);
                }}
                onAdd={add}
                onCategories={() => setDialog({ kind: "categories" })}
              />
            </section>
            <EntryDetails
              data={data}
              entry={entries.find((e) => e.id === selectedId) ?? null}
              checks={checks}
              logVersion={historyVersion}
              className={ENTRANCE}
              onCopyLogin={(e) => void copy(async () => e.login, "login")}
              onCopyPassword={(e) => void copyPassword(e)}
              onRevealed={(e) => recordAccess(e, "revealed")}
              onEdit={(e, generate) => void openEntry(e, generate)}
              onDelete={deleteEntry}
            />
          </div>
        </div>
      )}

      {unlocked && dialog?.kind === "password" && (
        <PasswordDialog
          data={data}
          entry={dialog.entry}
          stored={dialog.stored}
          initial={dialog.initial}
          version={dialog.version}
          reveal={dialog.reveal}
          asks={dialog.asks}
          notice={dialog.notice}
          print={current?.result?.print ?? null}
          checks={checks}
          notify={showToast}
          onSaving={(p) => {
            pendingSaves.current = Promise.all([pendingSaves.current, p]);
          }}
          onEntry={addSaved}
          onClose={() => setDialog(null)}
          onSaved={(id) => {
            setDialog(null);
            setSelectedId(id);
            setHistoryVersion((n) => n + 1);
            router.refresh();
          }}
        />
      )}

      {unlocked && dialog?.kind === "categories" && <CategoriesDialog data={data} onClose={() => setDialog(null)} />}
    </div>
  );
}
