"use client";

// The password dialog: new entry and edit. Plain text lives only here and in the dialog state in passwords-view.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Dice3, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { todayIso } from "@/components/controls/calendar-math";
import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DIALOG_CHIP } from "@/features/learn/genres-dialog";
import { addRow, deleteRow, updateRow } from "@/features/pages/actions";
import { ROW_CHANGED } from "@/features/pages/messages";
import { DESCRIPTION } from "@/features/projects/add-project-dialog";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, INPUT, SportDialog, SwitchRow, useSave } from "@/features/sport/sport-dialog";
import { useVault } from "@/features/vault/vault-provider";
import { cn } from "@/lib/utils";
import { logAccess } from "./access-log";
import type { Fingerprint } from "./analysis";
import { CategoryField, focusUnsavedCategory, LABEL, NEW_CATEGORY_ID } from "./category-field";
import { generatePassword } from "./generator";
import { score, SCORE_COLORS, SCORE_LABELS, type Check, type Entry, type FieldIds, type PasswordsData } from "./model";
import type { useEntryToast } from "./use-entry-toast";

export type PasswordForm = { service: string; login: string; url: string; password: string; note: string; categoryId: string; tfa: boolean };
// Decrypted values of the entry from the moment of opening: "" = none, null = cannot be read
export type Stored = { password: string | null; note: string | null };
// An entry after a save or "Cofnij", before it arrives from the server; `replaced` is the version it took the place of
export type SavedEntry = { replaced: string; entry: Entry };

export const GENERATOR = { length: 18, upper: true, digits: true, symbols: true };
const CHARACTER_SETS = [
  ["upper", "Wielkie litery"],
  ["digits", "Cyfry"],
  ["symbols", "Symbole"],
] as const;
// A new entry is added in three steps, an edit stays one dialog
const STEPS = ["Do czego to hasło?", "Jakie hasło?", "Gdzie je zapisać?"];
const UNREADABLE = "Nie da się odczytać. Wpisz nową wartość, żeby ją zastąpić.";
// Fields without autofill, spell check and the browser's translator; data-* turn off 1Password, LastPass, Bitwarden and
// others. The field ids stay Polish on purpose: managers also look for "password" in an id.
const NO_MANAGER = {
  autoComplete: "off",
  spellCheck: false,
  autoCapitalize: "off",
  autoCorrect: "off",
  translate: "no",
  "data-1p-ignore": "",
  "data-lpignore": "true",
  "data-bwignore": "",
  "data-form-type": "other",
} as const;

function withValues(e: Entry, f: FieldIds, v: Record<string, unknown>, version: string): Entry {
  const changed = (Object.keys(f) as (keyof FieldIds)[]).filter((k) => f[k] in v).map((k) => [k === "category" ? "categoryId" : k, v[f[k]]]);
  return { ...e, ...Object.fromEntries(changed), version };
}

// The undo functions are made outside the component, because the toast library keeps them long after the dialog closes
// and the vault locks, and a function from inside save() would keep the plain password and note with them. Only
// ciphertexts may be passed here.
const undoAdd = (id: string, version?: string) => () => deleteRow(id, version);
const undoEdit = (entry: Entry, f: FieldIds, previous: Record<string, unknown>, onEntry: (saved: SavedEntry) => void) => async () => {
  const result = await updateRow(entry.id, previous, { expected: entry.version, strict: true });
  if (result.ok) onEntry({ replaced: entry.version, entry: withValues(entry, f, previous, result.updatedAt) });
  return result;
};

export function PasswordDialog({
  data,
  entry,
  stored,
  initial,
  version,
  reveal,
  asks,
  notice,
  print,
  checks,
  notify,
  onSaving,
  onClose,
  onSaved,
  onEntry,
}: {
  data: PasswordsData;
  // The entry from the moment of opening; null = new
  entry: Entry | null;
  stored: Stored;
  initial: PasswordForm;
  // The version the edit started from; in a restored draft older than `entry` when the entry changed elsewhere
  version: string | null;
  // The password is visible from the start (a new password in an edit)
  reveal: boolean;
  // Closing asks even without changes in the dialog (a restored draft)
  asks: boolean;
  notice?: string;
  // null = the report is still being computed
  print: Fingerprint | null;
  checks: Record<string, Check>;
  notify: ReturnType<typeof useEntryToast>;
  // A save in progress, also after the dialog is gone
  onSaving: (saving: Promise<unknown>) => void;
  onClose: () => void;
  onSaved: (id: string) => void;
  // Stays in "Cofnij" after the dialog closes, so it must not hold plain text
  onEntry: (saved: SavedEntry) => void;
}) {
  const router = useRouter();
  const { encrypt, draft, saveDraft, onStaleGeneration, userId } = useVault();
  const { pending, save: run } = useSave();
  const [form, setForm] = useState(initial);
  const [visible, setVisible] = useState(reveal);
  // A password shown once may already have gone to the service
  const [wasShown, setWasShown] = useState(reveal);
  const [generator, setGenerator] = useState(GENERATOR);
  const [addingCategory, setAddingCategory] = useState(false);
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  // The vault was created anew in another tab: it is locked only after the dialog closes, so that the content does not
  // disappear
  const [stale, setStale] = useState(false);
  const [fingerprint, setFingerprint] = useState<{ plainPassword: string; print: string } | null>(null);

  // A lock and leaving the screen close the dialog also during a save
  const open = useRef(false);
  useLayoutEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  // The draft starts on opening, because a generated password may already have gone to the service
  const entryId = entry?.id ?? null;
  useEffect(() => {
    void saveDraft(JSON.stringify({ entryId, version, form }));
  }, [saveDraft, entryId, version, form]);

  const plainPassword = form.password;
  useEffect(() => {
    if (!print || !plainPassword) return;
    let current = true;
    print(plainPassword).then(
      (p) => current && setFingerprint({ plainPassword, print: p }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [print, plainPassword]);
  const duplicates =
    fingerprint?.plainPassword === plainPassword ? data.entries.filter((e) => e.id !== entryId && checks[e.id]?.state === "ok" && checks[e.id].print === fingerprint.print).map((e) => e.service || "Bez nazwy") : [];

  const passwordChanged = plainPassword !== (stored.password ?? "");
  const invalid = {
    // Only what was empty or unreadable may stay empty
    service: form.service.trim() === "" && !(entry && entry.service.trim() === ""),
    login: form.login.trim() === "" && !(entry && entry.login.trim() === ""),
    password: plainPassword === "" && !(entry && !stored.password),
  };
  const strength = score(plainPassword);

  // A change during a save would be lost together with the dialog
  const change = (o: Partial<PasswordForm>) => {
    if (!pending) setForm((f) => ({ ...f, ...o }));
  };
  const show = (v: boolean) => {
    setVisible(v);
    if (v) setWasShown(true);
  };
  function generate(o: typeof GENERATOR) {
    if (pending) return;
    setGenerator(o);
    change({ password: generatePassword(o) });
    show(true);
  }
  function toggleCategoryForm(v: boolean) {
    setAddingCategory(v);
    if (!v) document.getElementById(NEW_CATEGORY_ID)?.focus();
  }

  function close() {
    void saveDraft(null);
    onClose();
    if (stale) onStaleGeneration();
  }
  // A new entry nobody touched goes away without a question
  const hasUnsaved =
    plainPassword !== "" && (entry ? passwordChanged : asks || wasShown || plainPassword !== initial.password || `${form.service}${form.login}${form.url}${form.note}`.trim() !== "");

  async function save() {
    if (pending) return;
    setTried(true);
    const firstInvalid = invalid.service ? "ph-serwis" : invalid.login ? "ph-login" : invalid.password ? "ph-haslo" : null;
    if (firstInvalid) {
      if (!entry) setStep(firstInvalid === "ph-haslo" ? 2 : 1);
      // After the step has rendered
      return void setTimeout(() => document.getElementById(firstInvalid)?.focus());
    }
    if (focusUnsavedCategory()) return;

    const { fields: f } = data;
    // New values and those that "Cofnij" restores
    const values: Record<string, unknown> = {};
    const previous: Record<string, unknown> = {};
    for (const k of ["service", "login", "url"] as const) {
      const text = form[k].trim();
      if (entry && (form[k] === entry[k] || text === entry[k])) continue;
      values[f[k]] = text;
      previous[f[k]] = entry?.[k];
    }
    if (form.categoryId !== entry?.categoryId) {
      values[f.category] = form.categoryId;
      previous[f.category] = entry?.categoryId;
    }
    if (form.tfa !== entry?.tfa) {
      values[f.tfa] = form.tfa;
      previous[f.tfa] = entry?.tfa;
    }
    const noteChanged = !entry || form.note !== (stored.note ?? "");
    if (entry && Object.keys(values).length === 0 && !passwordChanged && !noteChanged) return close();

    setError("");
    const saving = run(async () => {
      const [password, note] = await Promise.all([passwordChanged ? encrypt(plainPassword) : null, noteChanged && form.note !== "" ? encrypt(form.note) : null]);
      // A lock or leaving in the meantime: the dialog returns from the draft
      if (!open.current) return { ok: false as const, message: "" };
      if (passwordChanged) {
        values[f.password] = password;
        values[f.changed] = todayIso(data.timezone);
        // The server does not take back a value that is not a ciphertext
        if (entry && entry.password !== "broken") {
          previous[f.password] = entry.password;
          previous[f.changed] = entry.changed;
        }
      }
      if (noteChanged) {
        values[f.note] = note;
        if (entry && entry.note !== "broken") previous[f.note] = entry.note;
      }
      if (entry) {
        const result = await updateRow(entry.id, values, { expected: version ?? entry.version, strict: true });
        return result.ok ? { ok: true as const, id: entry.id, version: result.updatedAt } : result;
      }
      const result = await addRow(data.blockId, values, { strict: true });
      return result.ok ? { ok: true as const, id: result.row.id, version: result.row.updatedAt ?? undefined } : result;
    });
    onSaving(saving);
    const result = await saving;
    if (!result) return;

    if (!result.ok) {
      const code = "code" in result ? result.code : undefined;
      const changedElsewhere = code !== undefined || result.message === ROW_CHANGED;
      // The columns are fixed, so without a version conflict the server can have rejected only the category
      const categoryGone = code === undefined && result.message === ROW_CHANGED && f.category in values;
      // New data, such as the list of categories; the dialog keeps its version
      if (changedElsewhere && code !== "stale_generation") router.refresh();
      if (!open.current) {
        // The dialog is gone, so there is nothing to copy from, and reloading the page would erase the draft
        const reason = categoryGone
          ? "Nie zapisano wpisu, bo wybrana kategoria już nie istnieje."
          : changedElsewhere
            ? `Nie zapisano wpisu, bo ${code === "stale_generation" ? "sejf " : ""}zmienił się w innej karcie.`
            : result.message;
        // The new key cannot read a draft from the old vault, so the dialog's return is not promised
        if (reason) toast.error(draft.current && code !== "stale_generation" ? `${reason} Okno wróci po odblokowaniu sejfu na ekranie Hasła.` : reason);
        return;
      }
      if (code === "stale_generation") setStale(true);
      if (categoryGone) return setError("Wybrana kategoria już nie istnieje. Wybierz inną.");
      // The data has already refreshed; reloading the page would erase the draft, so it is not advised
      const toCopy = [passwordChanged && plainPassword !== "" && "nowe hasło", noteChanged && form.note !== "" && "notatkę"].filter(Boolean).join(" i ");
      if (code === "stale_generation") return setError(toCopy ? `${result.message} Najpierw skopiuj ${toCopy} z tego okna.` : result.message);
      setError(changedElsewhere ? `Ten wpis zmienił się albo zniknął w innej karcie. ${toCopy ? `Skopiuj ${toCopy}, zamknij` : "Zamknij"} okno i otwórz wpis jeszcze raz.` : result.message);
      return;
    }

    void saveDraft(null);
    const name = form.service.trim() || "Bez nazwy";
    if (entry) {
      if (passwordChanged && userId) logAccess(userId, entry.id, "changed");
      const replaced = version ?? entry.version;
      const savedEntry = withValues(entry, f, values, result.version ?? replaced);
      onEntry({ replaced, entry: savedEntry });
      notify(`Zapisano „${name}”`, "Zapisano wpis", Object.keys(previous).length === 0 ? undefined : undoEdit(savedEntry, f, previous, onEntry));
    } else {
      notify(`Dodano „${name}” do sejfu`, "Dodano wpis do sejfu", undoAdd(result.id, result.version));
    }
    onSaved(result.id);
  }

  // "Dalej" checks only the step on the screen
  function next() {
    if (pending) return;
    const firstInvalid = step === 1 ? (invalid.service ? "ph-serwis" : invalid.login ? "ph-login" : null) : invalid.password ? "ph-haslo" : null;
    if (firstInvalid) {
      setTried(true);
      return document.getElementById(firstInvalid)?.focus();
    }
    setTried(false);
    setStep(step + 1);
  }
  const goTo = (n: number) => {
    setTried(false);
    setStep(n);
  };

  // Where the browser masks a plain field, password managers do not take it over; where it does not, type="password"
  // stays
  const cssMask = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("-webkit-text-security", "disc");

  const textField = (k: "service" | "url" | "login", id: string, label: string, placeholder: string, message?: string) => {
    const fieldInvalid = tried && k !== "url" && invalid[k];
    return (
      <div className={FLD}>
        <label htmlFor={id} className={LABEL}>
          {label}
        </label>
        <Input
          {...NO_MANAGER}
          id={id}
          placeholder={placeholder}
          value={form[k]}
          aria-invalid={fieldInvalid}
          aria-describedby={fieldInvalid ? `${id}-error` : undefined}
          onChange={(e) => change({ [k]: e.target.value })}
          className={cn(INPUT, "font-sans")}
        />
        {fieldInvalid && (
          <span id={`${id}-error`} role="alert" className={FERR}>
            {message}
          </span>
        )}
      </div>
    );
  };

  const identity = (
    <>
      <div className="grid grid-cols-2 items-start gap-4">
        {textField("service", "ph-serwis", "Serwis", "np. GitHub", "Podaj nazwę serwisu.")}
        {textField("url", "ph-adres", "Adres", "np. github.com")}
      </div>
      {textField("login", "ph-login", "Login", "e-mail albo nazwa użytkownika", "Podaj login.")}
    </>
  );
  const secret = (
    <>
      <div className={FLD}>
        <label htmlFor="ph-haslo" className={LABEL}>
          Hasło
        </label>
        <div className="flex items-center gap-1.5">
          <Input
            {...NO_MANAGER}
            id="ph-haslo"
            type={cssMask || visible ? "text" : "password"}
            autoComplete={cssMask ? "off" : "new-password"}
            value={plainPassword}
            aria-invalid={tried && invalid.password}
            aria-describedby="ph-haslo-opis"
            onChange={(e) => change({ password: e.target.value })}
            // Masked text cannot be copied or cut (as in an ordinary password field)
            onCopy={(e) => !visible && e.preventDefault()}
            onCut={(e) => !visible && e.preventDefault()}
            className={cn(INPUT, "notranslate flex-1", !visible && "[-webkit-text-security:disc]")}
          />
          <Button
            variant="outline"
            size="icon"
            aria-label={visible ? "Ukryj hasło" : "Pokaż hasło"}
            className="size-9 flex-none rounded-[6px] border-black/10 bg-white hover:bg-[#f6f6f6]"
            onClick={() => show(!visible)}
          >
            {visible ? <EyeOff aria-hidden="true" className="size-[15px]" /> : <Eye aria-hidden="true" className="size-[15px]" />}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9 flex-none rounded-[6px] border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] has-[>svg]:px-3"
            onClick={() => generate(generator)}
          >
            <Dice3 aria-hidden="true" className="size-3.5" />
            Generuj
          </Button>
        </div>
        <div id="ph-haslo-opis" className="flex flex-col gap-1.5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
            <Progress
              aria-hidden="true"
              value={strength * 25}
              style={{ "--strength": SCORE_COLORS[strength] } as CSSProperties}
              className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-(--strength)"
            />
            <span className={cn("font-mono text-xs leading-4 text-muted-foreground", strength >= 3 ? "text-[#2f5239]" : strength === 2 ? "text-[#c2410c]" : strength === 1 && "text-[#b42318]")}>
              {plainPassword ? `siła: ${SCORE_LABELS[strength]} · ${plPlural([...plainPassword].length, "znak", "znaki", "znaków")}` : "siła hasła"}
            </span>
          </div>
          {stored.password === null && plainPassword === "" && <span className="text-xs leading-4 text-[#52525b]">{UNREADABLE}</span>}
          {tried && invalid.password && (
            <span role="alert" className={FERR}>
              Wpisz hasło albo je wygeneruj.
            </span>
          )}
        </div>
        {duplicates.length > 0 && (
          <span role="alert" className="flex items-start gap-1.5 text-xs leading-4 text-[#c2410c]">
            <i aria-hidden="true" className="mt-1 size-2 flex-none rounded-[2px] bg-[#c2410c]" />
            To samo hasło masz już w: {duplicates.join(", ")}.
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] px-3.5 py-3">
        <div className="flex items-center gap-3">
          <label htmlFor="ph-dlugosc" className={LABEL}>
            Długość
          </label>
          <input
            id="ph-dlugosc"
            type="range"
            min={8}
            max={32}
            aria-label="Długość hasła"
            value={generator.length}
            onChange={(e) => generate({ ...generator, length: Number(e.target.value) })}
            className="min-w-0 flex-1 accent-[#3f7350]"
          />
          <b className="w-6 text-right font-medium tabular-nums">{generator.length}</b>
        </div>
        <ToggleGroup
          type="multiple"
          aria-label="Znaki w haśle"
          spacing={1.5}
          value={CHARACTER_SETS.filter(([k]) => generator[k]).map(([k]) => k)}
          onValueChange={(v) => generate({ ...generator, upper: v.includes("upper"), digits: v.includes("digits"), symbols: v.includes("symbols") })}
          className="flex-wrap"
        >
          {CHARACTER_SETS.map(([k, name]) => (
            <ToggleGroupItem key={k} value={k} className={DIALOG_CHIP}>
              {name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </>
  );
  const place = (
    <>
      <div className="grid grid-cols-2 items-start gap-4">
        <CategoryField categories={data.categories} value={form.categoryId} onChange={(categoryId) => change({ categoryId })} adding={addingCategory} onAdding={toggleCategoryForm} />
        <div className={FLD}>
          <span className={LABEL}>2FA</span>
          <SwitchRow label="Ma logowanie 2-etapowe" checked={form.tfa} onChange={(tfa) => change({ tfa })} />
        </div>
      </div>

      <div className={FLD}>
        <label htmlFor="ph-notatka" className={LABEL}>
          Notatka · szyfrowana, opcjonalnie
        </label>
        {/* Outside editing the note is masked, as in the details */}
        <Textarea
          {...NO_MANAGER}
          id="ph-notatka"
          rows={2}
          placeholder="np. kody zapasowe są w szufladzie"
          value={form.note}
          aria-describedby={stored.note === null && form.note === "" ? "ph-notatka-opis" : undefined}
          onChange={(e) => change({ note: e.target.value })}
          className={cn(DESCRIPTION, "notranslate min-h-[54px] resize-none not-focus:[-webkit-text-security:disc]")}
        />
        {stored.note === null && form.note === "" && (
          <span id="ph-notatka-opis" className="text-xs leading-4 text-[#52525b]">
            {UNREADABLE}
          </span>
        )}
      </div>
    </>
  );
  // Enter in every single-line field goes on: to the next step or saves
  const onEnter = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
    if (!entry && step < STEPS.length) next();
    else void save();
  };
  const requestClose = () => (hasUnsaved ? setConfirming(true) : close());
  const onEscapeKeyDown = (e: globalThis.KeyboardEvent) => {
    if (!addingCategory) return;
    e.preventDefault();
    toggleCategoryForm(false);
  };

  return (
    <>
      {entry ? (
        <SportDialog
          kk=":: sejf · edycja"
          title="Edytuj hasło"
          description="Hasło i notatka zostaną zaszyfrowane przed zapisem."
          pending={pending}
          onClose={requestClose}
          onEscapeKeyDown={onEscapeKeyDown}
          info={
            (error || notice) && (
              <p role="alert" className={cn(FERR, "mr-auto max-w-[280px]", !error && "text-[#52525b]")}>
                {error || notice}
              </p>
            )
          }
          actions={
            <Button className="px-4" disabled={pending} onClick={() => void save()}>
              Zapisz
            </Button>
          }
        >
          <div role="presentation" className="flex flex-none flex-col gap-3.5" onKeyDown={onEnter}>
            {identity}
            {secret}
            {place}
          </div>
        </SportDialog>
      ) : (
        <StepDialog
          kick="nowe hasło"
          step={step}
          of={STEPS.length}
          title={STEPS[step - 1]}
          sub={notice}
          crumbs={[`${form.service.trim() || "Bez nazwy"} · ${form.login.trim()}`, `hasło, ${plPlural([...plainPassword].length, "znak", "znaki", "znaków")}`].slice(0, step - 1)}
          error={error}
          pending={pending}
          onStep={goTo}
          onClose={requestClose}
          onEscapeKeyDown={onEscapeKeyDown}
          actions={
            step < STEPS.length ? (
              <Button className="h-9 px-4" disabled={pending} onClick={next}>
                Dalej
              </Button>
            ) : (
              <Button className="h-9 px-4" disabled={pending} onClick={() => void save()}>
                Dodaj do sejfu
              </Button>
            )
          }
        >
          <div role="presentation" className="flex flex-none flex-col gap-3.5" onKeyDown={onEnter}>
            {[identity, secret, place][step - 1]}
          </div>
        </StepDialog>
      )}

      {confirming && (
        <SportDialog
          alert
          title="Odrzucić nowe hasło?"
          description="Nie jest zapisane w sejfie. Jeśli ustawiono je już w serwisie, skopiuj je przed odrzuceniem."
          cancelLabel="Wróć"
          pending={false}
          onClose={() => setConfirming(false)}
          actions={
            <Button className="bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]" onClick={close}>
              Odrzuć
            </Button>
          }
        />
      )}
    </>
  );
}
