"use client";

// Revealed text lives only in the state of a field. The fields are keyed by entry and version, so a change of the
// selection, of the data and a lock erase it, and hiding the screen does so separately.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Copy, Dice3, Ellipsis, ExternalLink, Eye, EyeOff, Lock } from "lucide-react";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { daysBetween } from "@/features/projects/model";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { plPlural } from "@/features/sport/model";
import { ETYKIETA, FLD } from "@/features/sport/sport-dialog";
import { useVault } from "@/features/vault/vault-provider";
import { cn } from "@/lib/utils";
import { accessTime, readAccessLog, type AccessEvent } from "./access-log";
import { INITIALS } from "./entries-table";
import { initials, issuesOf, problemOf, safeHref, SCORE_COLORS, SCORE_LABELS, type Check, type Entry, type PasswordsData, type Problem } from "./model";

const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const HEADER = "flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5";
const FRAME = "flex min-h-9 items-center gap-0.5 rounded-md border border-black/10 bg-[#fafafa] pr-0.5 pl-3 shadow-[0_1px_2px_rgba(0,0,0,.04)]";
const ICON_BUTTON = "size-[30px] flex-none rounded-md text-[#18181b]";
const META =
  "flex min-w-0 flex-col gap-1 border-l border-black/[.07] px-2.5 py-2 font-mono text-[11px] leading-5 tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase first:border-l-0";
const META_B = "truncate font-sans text-[13px] leading-5 font-medium tracking-normal text-[#18181b] normal-case";
const EVENTS: Record<AccessEvent["kind"], string> = { revealed: "Odszyfrowano tutaj", copied: "Skopiowano hasło", changed: "Zmieniono hasło" };

export function EntryDetails({
  data,
  entry,
  checks,
  logVersion,
  className,
  onCopyLogin,
  onCopyPassword,
  onRevealed,
  onEdit,
  onDelete,
}: {
  data: PasswordsData;
  entry: Entry | null;
  checks: Record<string, Check>;
  // Grows after every record in the access history
  logVersion: number;
  className: string;
  onCopyLogin: (e: Entry) => void;
  onCopyPassword: (e: Entry) => void;
  onRevealed: (e: Entry) => void;
  onEdit: (e: Entry, generate: boolean) => void;
  onDelete: (e: Entry) => void;
}) {
  const href = entry && safeHref(entry.url);
  const name = entry?.service || "Bez nazwy";
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="dt-t" className={cn(PANEL, "[animation-delay:120ms]", className)}>
        <div className={HEADER}>
          <span id="dt-t" className="kk truncate">
            {":: 03 · "}
            <b>{entry ? name : "Szczegóły"}</b>
          </span>
          {entry && (
            // modal={false}: a modal menu would block clicks in the dialog opened from it
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Akcje" className="flex-none rounded-md text-[#18181b]">
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onEdit(entry, false)}>
                  Edytuj
                </DropdownMenuItem>
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => onEdit(entry, true)}>
                  Zmień na nowe hasło
                </DropdownMenuItem>
                <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => onDelete(entry)}>
                  Usuń
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {entry ? (
          <>
            <div className="flex items-center gap-3 border-b border-black/[.07] px-6 py-4">
              <span aria-hidden="true" className={cn(INITIALS, "size-10 rounded-lg text-sm")}>
                {initials(entry.service)}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="m-0 flex items-center gap-2 font-[family-name:var(--font-dm-sans)] text-lg leading-6 font-medium tracking-[-.02em]">
                  <span className="truncate">{name}</span>
                  <span className="inline-flex h-5 flex-none items-center gap-1 rounded-[4px] bg-[#f4f4f5] px-1.5 font-mono text-[11px] tracking-[.06em] text-[#52525b] uppercase">
                    <Lock aria-hidden="true" className="size-2.5" />
                    zaszyfrowane
                  </span>
                </h2>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-fit max-w-full items-center gap-1 rounded-sm font-mono text-[12.5px] leading-5 text-[#3f7350] no-underline outline-none hover:underline focus-visible:shadow-focus"
                  >
                    <span className="truncate">{entry.url}</span>
                    <ExternalLink aria-hidden="true" className="size-[11px] flex-none" />
                  </a>
                ) : (
                  <span className="block truncate font-mono text-[12.5px] leading-5 text-muted-foreground">{entry.url || "—"}</span>
                )}
              </div>
            </div>
            <Fields
              key={`${entry.id} ${entry.version}`}
              data={data}
              entry={entry}
              checks={checks}
              onCopyLogin={() => onCopyLogin(entry)}
              onCopyPassword={() => onCopyPassword(entry)}
              onRevealed={() => onRevealed(entry)}
              onGenerate={() => onEdit(entry, true)}
            />
          </>
        ) : (
          <div className="flex flex-col items-center gap-1.5 px-6 py-12 text-center">
            <b>Wybierz hasło z listy</b>
            <span className="text-[13px] leading-[18px] text-[#52525b]">Tu zobaczysz login, hasło i notatkę.</span>
          </div>
        )}
      </section>

      {entry && (
        <section aria-labelledby="hs-t" className={cn(PANEL, "[animation-delay:150ms]", className)}>
          <AccessHistory key={`${entry.id} ${logVersion}`} entry={entry} timezone={data.timezone} />
        </section>
      )}
    </aside>
  );
}

function Fields({
  data,
  entry,
  checks,
  onCopyLogin,
  onCopyPassword,
  onRevealed,
  onGenerate,
}: {
  data: PasswordsData;
  entry: Entry;
  checks: Record<string, Check>;
  onCopyLogin: () => void;
  onCopyPassword: () => void;
  onRevealed: () => void;
  onGenerate: () => void;
}) {
  const c = checks[entry.id];
  const problem = problemOf(entry, checks, data.today);
  const missing = entry.password === null || c?.state === "none";
  const broken = entry.password === "broken" || c?.state === "broken";
  const duplicates = data.entries.filter((e) => e.id !== entry.id && checks[e.id]?.state === "ok" && checks[e.id].print === c?.print);
  const WARNINGS: Record<Problem, [title: string, description: string]> = {
    missing: ["Brak hasła", "Ten wpis nie ma hasła. Ustaw nowe."],
    broken: ["Nieczytelne hasło", "Nie da się go odczytać — ustaw nowe hasło."],
    weak: ["Słabe hasło", "Jest za krótkie albo za proste."],
    reuse: ["Powtórzone hasło", `To samo hasło masz w: ${duplicates.map((e) => e.service || "Bez nazwy").join(", ")}.`],
    old: ["Stare hasło", `Nie zmieniane od ${plPlural(Math.floor(daysBetween(entry.changed, data.today) / 365), "roku", "lat", "lat")}.`],
  };

  return (
    <div className="flex flex-col gap-3.5 px-6 pt-4 pb-5">
      <div className={FLD}>
        <span className={cn(ETYKIETA, "leading-5")}>Login</span>
        <div className={FRAME}>
          <span title={entry.login} className="min-w-0 flex-1 truncate text-sm">
            {entry.login || "—"}
          </span>
          <Button variant="ghost" size="icon-sm" aria-label="Kopiuj login" disabled={!entry.login} className={ICON_BUTTON} onClick={onCopyLogin}>
            <Copy aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className={FLD}>
        <Secret
          label="Hasło"
          accusative="hasło"
          mono
          value={missing ? null : broken ? "broken" : entry.password}
          emptyText="—"
          mask={"•".repeat(Math.min(14, c?.length ?? 14))}
          onRevealed={onRevealed}
        >
          <Button variant="ghost" size="icon-sm" aria-label="Kopiuj hasło" disabled={missing || broken} className={ICON_BUTTON} onClick={onCopyPassword}>
            <Copy aria-hidden="true" className="size-3.5" />
          </Button>
        </Secret>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
          <Progress
            aria-hidden="true"
            value={(c?.score ?? 0) * 25}
            style={{ "--strength": SCORE_COLORS[c?.score ?? 0] } as CSSProperties}
            className="bg-black/[.06] *:data-[slot=progress-indicator]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-(--strength)"
          />
          <span
            className={cn(
              "font-mono text-[11.5px] leading-4 text-muted-foreground",
              c?.state === "ok" && (c.score >= 3 ? "text-[#2f5239]" : c.score === 2 ? "text-[#c2410c]" : "text-[#b42318]"),
              missing && "text-[#b42318]",
            )}
          >
            {missing ? "brak hasła" : c?.state === "ok" ? `siła: ${SCORE_LABELS[c.score]} · ${c.length} zn.` : "siła: —"}
          </span>
        </div>
      </div>

      {problem && (
        <div
          className={cn(
            "flex flex-col items-start gap-1 rounded-md border px-3 py-2.5",
            problem === "reuse" || problem === "old" ? "border-[#fbd9bd] bg-[#fff7ed] text-[#7c2d12]" : "border-[#f6d6d2] bg-[#fff7f6] text-[#7a271a]",
          )}
        >
          <b className="text-[13px] leading-[18px]">{WARNINGS[problem][0]}</b>
          <span className="text-xs leading-4">{WARNINGS[problem][1]}</span>
          <Button size="sm" variant="outline" className="mt-1.5 border-black/10 bg-white text-[13.5px] text-[#18181b] hover:bg-[#f6f6f6] has-[>svg]:px-3" onClick={onGenerate}>
            <Dice3 aria-hidden="true" className="size-3.5" />
            Wygeneruj nowe
          </Button>
        </div>
      )}

      <div className={FLD}>
        <Secret label="Notatka" accusative="notatkę" value={entry.note} emptyText="brak" mask="•••••••••••••••" />
      </div>

      <div className="grid grid-cols-3 rounded-md border border-black/[.07]">
        <span className={META}>
          kategoria
          <b className={META_B}>{data.categories.find((k) => k.id === entry.categoryId)?.name}</b>
        </span>
        <span className={META}>
          zmienione
          <b className={cn(META_B, "font-mono text-[12.5px] leading-5 tabular-nums", issuesOf(entry, checks, data.today).old && "text-[#c2410c]")}>{formatDatePl(entry.changed)}</b>
        </span>
        <span className={META}>
          2FA
          <b className={cn(META_B, entry.tfa ? "text-[#2f5239]" : "text-[#c2410c]")}>{entry.tfa ? "włączone" : "wyłączone"}</b>
        </span>
      </div>
    </div>
  );
}

// A password or note: a mask and an eye that decrypts on demand
function Secret({
  label,
  accusative,
  mono = false,
  value,
  emptyText,
  mask,
  onRevealed,
  children,
}: {
  label: string;
  // "Pokaż …"
  accusative: string;
  // A password: characters colored by kind
  mono?: boolean;
  value: Entry["password"];
  emptyText: string;
  mask: string;
  onRevealed?: () => void;
  children?: ReactNode;
}) {
  const { confirmReveal, decrypt } = useVault();
  // false = it cannot be read
  const [plain, setPlain] = useState<string | false | null>(null);
  // Next hides a left route in <Activity> with its state and DOM, so the revealed text is erased here. A new number
  // also drops decryption in progress.
  const latestRequest = useRef(0);
  useLayoutEffect(
    () => () => {
      latestRequest.current += 1;
      setPlain(null);
    },
    [],
  );
  const visible = typeof plain === "string";
  const unreadable = value === "broken" || plain === false;
  const FONT = mono && "font-mono text-[13.5px] tracking-[.03em]";

  async function toggle() {
    if (visible) return setPlain(null);
    const requestId = latestRequest.current;
    if (value === null || value === "broken" || !(await confirmReveal())) return;
    const text = await decrypt(value).catch(() => null);
    // Another entry, new data, a lock or leaving the screen in the meantime
    if (requestId !== latestRequest.current) return;
    setPlain(text ?? false);
    if (text !== null) onRevealed?.();
  }

  return (
    <>
      <span className={cn(ETYKIETA, "leading-5")}>{label}</span>
      <div className={FRAME}>
        {visible ? (
          // Long text wraps and spaces stay; translate="no" keeps it away from the browser's translator
          <span translate="no" className={cn("notranslate max-h-60 min-w-0 flex-1 overflow-y-auto py-1.5 text-sm wrap-anywhere whitespace-pre-wrap", FONT)}>
            {mono
              ? [...plain].map((char, i) => (
                  <span key={i} className={/\d/.test(char) ? "text-[#2643a8]" : !/\p{L}/u.test(char) ? "text-[#b42318]" : char === char.toLowerCase() ? "text-[#3f3f46]" : undefined}>
                    {char}
                  </span>
                ))
              : plain}
          </span>
        ) : (
          <span className={cn("min-w-0 flex-1 truncate text-sm", unreadable ? "text-[#b42318]" : FONT)}>
            {unreadable ? "nie da się odczytać" : value === null ? emptyText : mask}
          </span>
        )}
        {/* An empty note has no eye, an empty password has a disabled one */}
        {(mono || value !== null) && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${visible ? "Ukryj" : "Pokaż"} ${accusative}`}
            disabled={value === null || unreadable}
            className={ICON_BUTTON}
            onClick={() => void toggle()}
          >
            {visible ? <EyeOff aria-hidden="true" className="size-[15px]" /> : <Eye aria-hidden="true" className="size-[15px]" />}
          </Button>
        )}
        {children}
      </div>
    </>
  );
}

const HTH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] text-muted-foreground uppercase first:pl-6 last:pr-6";
const HTD = "h-10 truncate border-t border-black/[.07] px-3 py-0 text-[13.5px] group-first/h:border-t-0 first:pl-6 last:pr-6";

// The events are read once: a new entry and a new record in the history change the key
function AccessHistory({ entry, timezone }: { entry: Entry; timezone: string }) {
  const { userId } = useVault();
  const [events] = useState(() => {
    const now = Date.now();
    return (userId ? readAccessLog(userId, entry.id) : []).map((item) => ({ label: EVENTS[item.kind], when: accessTime(item.at, now, timezone) }));
  });
  const rows = [...events, { label: EVENTS.changed, when: formatDatePl(entry.changed) }];
  return (
    <>
      <div className={HEADER}>
        <span id="hs-t" className="kk">
          {":: 04 · "}
          <b>Historia dostępu</b>
        </span>
        <span className="kk">{rows.length}</span>
      </div>
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            <th scope="col" className={HTH}>Zdarzenie</th>
            <th scope="col" className={cn(HTH, "w-[152px] text-right")}>Kiedy</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item, i) => (
            <tr key={i} className="group/h hover:bg-[#fcfcfb]">
              <td className={HTD}>
                <i aria-hidden="true" className="mr-2.5 inline-block size-2 rounded-[2px] bg-[#d4d4d8] align-[1px] group-first/h:bg-[#3f7350]" />
                {item.label}
              </td>
              <td className={cn(HTD, "text-right font-mono text-[12.5px] text-muted-foreground tabular-nums")}>{item.when}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">tylko to urządzenie · zapis lokalny</p>
    </>
  );
}
