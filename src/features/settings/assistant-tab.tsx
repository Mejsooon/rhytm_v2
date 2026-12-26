"use client";

// The assistant settings tab: who answers, the limit, what it may read and change, what it changed, how it talks, what it
// remembers, and the history.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { CONSENT_VERSION } from "@/features/assistant/access";
import { deleteAllConversations, saveAddressForm, saveChangeModules, saveConsent, saveWebSearch, withdrawConsent } from "@/features/assistant/actions";
import type { AddressForm } from "@/features/assistant/instructions";
import { ASSISTANT_LIMITS, COST_LIMITS, usdText } from "@/features/assistant/limits";
import type { AssistantUsage, HistorySummary } from "@/features/assistant/load-conversations";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { MemoryView } from "@/features/assistant/memory/memory-store";
import type { ChatClock } from "@/features/assistant/conversation-groups";
import { ADDRESS_FORMS, changeableModules, CHANGES, CONSENT_NEWS, DATA_DESTINATION, MODULES, WEB_SEARCH, type ChangeModule, type ReadModule } from "@/features/assistant/sources";
import { planLabel, PRICE, type Plan } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { RecentChanges } from "./assistant-changes";
import { AssistantMemory } from "./assistant-memory";
import { TalkSwitches, type TalkSettings } from "./assistant-talk";
import { useAutosave, useTrackSave } from "./autosave";
import { BTN_DNG, BTN_S, Foot, Pick, Pill, Row, RowError, RowIcon, Section, Toggle } from "./section";

const { free, pro, ultra } = ASSISTANT_LIMITS;
const LINE = "border-t border-black/[.07]";
const TH = "kk-12 px-6 py-2 text-left font-medium";
const TD = "px-6 py-2.5 align-top text-[13px] leading-5 text-[#3f3f46]";

const LATER = [
  { name: "ChatGPT", short: "GP", color: "#10694f", background: "#e7f3ee", description: "Plus albo Pro. Pytania liczą się w Twoim planie ChatGPT." },
  { name: "Claude", short: "CL", color: "#8a4b22", background: "#f6ece4", description: "Konto Claude Platform, płatne za zużycie. Plan Pro albo Max z claude.ai nie działa w innych aplikacjach." },
  { name: "Gemini", short: "GE", color: "#2643a8", background: "#e8eefc", description: "Klucz API z Google AI Studio, z darmowym progiem Google." },
];

const PLANS: { plan: Plan; price: string; includes: string }[] = [
  { plan: "free", price: "0 zł", includes: `${free.question} pytań i ${free.plan} ułożony plan w miesiącu, do ${COST_LIMITS.free} USD zużycia` },
  { plan: "pro", price: `${PRICE.pro.month} / mies.`, includes: `${pro.question} pytań i ${pro.plan} ułożonych planów w miesiącu, do ${COST_LIMITS.pro} USD zużycia` },
  { plan: "ultra", price: `${PRICE.ultra.month} / mies.`, includes: `${ultra.question} pytań i ${ultra.plan} ułożonych planów w miesiącu, do ${COST_LIMITS.ultra} USD zużycia` },
];

// Only looks like a choice: there is one provider so far
const ProviderDot = ({ on }: { on: boolean }) => (
  <span aria-hidden="true" className={cn("grid size-[18px] flex-none place-items-center rounded-full border bg-white", on ? "border-brand" : "border-[#8a8a86] opacity-40")}>
    {on && <i className="size-2 rounded-full bg-brand" />}
  </span>
);

function Providers() {
  return (
    <Section
      testId="provider-card"
      nr="02"
      title="Dostawca"
      description={`Kto odpowiada na pytania. Instrukcje ${APP_NAME} i wycinek danych dokładamy zawsze my, więc asystent zachowuje się tak samo u każdego dostawcy.`}
      meta={`używasz: Model ${APP_NAME}`}
    >
      <Row
        icon={
          <>
            <ProviderDot on />
            <RowIcon color="#fff" background="#18181b">
              RH
            </RowIcon>
          </>
        }
        title={
          <span className="flex items-center gap-2">
            Model {APP_NAME}
            <Pill tone="gray" dot>
              wbudowany
            </Pill>
          </span>
        }
        description={`W miesiącu: Free ${free.question} pytań, Pro ${pro.question}, Ultra ${ultra.question}.`}
      />
      {LATER.map(({ name, short, color, background, description }) => (
        <Row
          key={name}
          muted
          icon={
            <>
              <ProviderDot on={false} />
              <span className="flex-none opacity-50">
                <RowIcon color={color} background={background}>
                  {short}
                </RowIcon>
              </span>
            </>
          }
          title={name}
          description={description}
        >
          <Pill tone="gray">wkrótce</Pill>
        </Row>
      ))}
    </Section>
  );
}

function Used({ used, text = String(used), max, what }: { used: number; text?: string; max: number; what: string }) {
  return (
    <div className="flex flex-col gap-2.5 px-6 pb-4">
      <p className="m-0">
        <b className="font-mono text-[30px] leading-[34px] font-semibold tracking-[-.03em] tabular-nums">{text}</b>
        <small className="ml-1.5 text-[13px] text-muted-foreground">{`/ ${max} ${what} w tym miesiącu`}</small>
      </p>
      <span aria-hidden="true" className="block h-1.5 rounded-[2px] bg-brand/15">
        <i className="block h-full rounded-[2px] bg-brand" style={{ width: `${Math.min(100, (used / max) * 100)}%` }} />
      </span>
    </div>
  );
}

function Limit({ plan, usage }: { plan: Plan; usage: AssistantUsage }) {
  const limits = ASSISTANT_LIMITS[plan];
  return (
    <Section
      testId="assistant-limit-card"
      nr="03"
      title="Limit"
      name={`Limit · plan ${planLabel[plan]}`}
      description="Edycja wiadomości i ponowna odpowiedź liczą się jak nowe pytanie."
      meta={`od ${shortDay(usage.resetsOn)} od nowa`}
    >
      <div className={cn(LINE, "pt-4")}>
        <Used used={usage.question} max={limits.question} what="pytań" />
        <Used used={usage.plan} max={limits.plan} what="ułożonych planów" />
        <Used used={usage.spent} text={usdText(usage.spent)} max={COST_LIMITS[plan]} what="USD zużycia" />
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className={LINE}>
            <th scope="col" className={TH}>
              Plan
            </th>
            <th scope="col" className={TH}>
              Model {APP_NAME}
            </th>
          </tr>
        </thead>
        <tbody>
          {PLANS.map((row) => (
            <tr key={row.plan} aria-current={row.plan === plan || undefined} className={cn(LINE, row.plan === plan && "bg-[#f6f9f6]")}>
              <th scope="row" className={cn(TD, "w-[160px] text-left font-normal")}>
                <b className="block font-medium text-foreground">{planLabel[row.plan]}</b>
                <span className="text-xs text-muted-foreground">{row.price}</span>
              </th>
              <td className={TD}>{row.includes}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={cn(LINE, "m-0 px-6 py-3.5 text-[13px] leading-5 text-[#52525b] [&>b]:font-medium [&>b]:text-foreground")}>
        <b>Zużycie</b> to koszt pracy modelu, który pokrywa {APP_NAME}. Zwykła odpowiedź to około 0,03 USD, a jadłospis na tydzień około 0,09 USD. Liczy się też nieudana odpowiedź, nawet gdy pytanie wraca. Gdy skończą się pytania albo
        zużycie, asystent wraca pierwszego dnia następnego miesiąca.
      </p>
      <Foot text="Rocznie płacisz za 10 miesięcy">
        <Button asChild variant="outline" className={BTN_S}>
          <Link href="/ustawienia/plan">Plan i płatności</Link>
        </Button>
      </Foot>
    </Section>
  );
}

type Clicks = { before: ReadModule[] | null; changesBefore: ChangeModule[]; webBefore: boolean; withdraw: boolean };

// Reading, the web and changing. allowed: null = there is no valid consent; isOutdated: there is one to an older text. One
// autosave for all of them, so a withdrawal and the switches pressed just before it are saved in their order.
function Permissions({ offered, allowed, changes, web, isOutdated }: { offered: ReadModule[]; allowed: ReadModule[] | null; changes: ChangeModule[]; web: boolean; isOutdated: boolean }) {
  const { refresh } = useRouter();
  // Clicks waiting for one save. before, changesBefore: what the screen showed at the first of them, so the action can
  // refuse when another window has changed it. During a save that is what is being saved, so the next save builds on it.
  const waiting = React.useRef<Clicks | null>(null);
  const { value, set, error } = useAutosave<{ allowed: ReadModule[] | null; changes: ChangeModule[]; web: boolean }>({ allowed, changes, web }, async (patch) => {
    const clicks = waiting.current;
    waiting.current = null;
    if (!clicks) return { ok: true };
    // No consent, then a module on and straight off again
    if (patch.allowed === null && !clicks.withdraw) return { ok: true };
    const { allowed: next } = patch;
    // A confirmed withdrawal always reaches the server, also when a switch was pressed right after it
    let result = clicks.withdraw ? await withdrawConsent().catch(() => null) : null;
    const withdrawn = result?.ok === true;
    if (next && (withdrawn || !clicks.withdraw)) result = await saveConsent(next, withdrawn ? null : clicks.before, CONSENT_VERSION).catch(() => null);
    // The consent first: only what may be read may be changed. It has also ended the changes of modules that are not read.
    if (patch.changes && next !== null && (next === undefined || result?.ok)) {
      const stored = withdrawn || clicks.before === null ? [] : clicks.changesBefore.filter((key) => !next || next.includes(key));
      result = await saveChangeModules(patch.changes, stored).catch(() => null);
    }
    // A new consent starts without the web
    if (patch.web !== undefined && next !== null && (result === null ? next === undefined && !patch.changes : result.ok)) {
      const stored = !withdrawn && clicks.before !== null && clicks.webBefore;
      // On and straight off again: nothing to save
      result = patch.web === stored ? { ok: true } : await saveWebSearch(patch.web, stored).catch(() => null);
    }
    if (result?.ok) return result;
    // Clicks made during this save must try it again (waiting is set by them, which TypeScript cannot see)
    const later = waiting.current as Clicks | null;
    if (clicks.withdraw && !withdrawn && later) later.withdraw = true;
    // The reply could have been lost, or another window has changed the consent
    refresh();
    return result ?? { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
  });
  // The error belongs to the list that was clicked last
  const [clicked, setClicked] = React.useState<"read" | "change">("read");
  function wait(withdraw: boolean) {
    const { before, changesBefore, webBefore, withdraw: earlier } = waiting.current ?? { before: value.allowed, changesBefore: value.changes, webBefore: value.web, withdraw: false };
    waiting.current = { before, changesBefore, webBefore, withdraw: earlier || withdraw };
    return { before, earlier };
  }
  function change(next: ReadModule[] | null) {
    setClicked("read");
    const { before, earlier } = wait(next === null);
    const left = value.changes.filter((key) => next?.includes(key));
    set({
      // Nothing on, and no consent before this click: there is still none
      allowed: next?.length === 0 && (before === null || earlier) ? null : next,
      // Without a consent on the screen always: a withdrawal that is still being saved can fail and bring the old list back
      ...((before === null || earlier || left.length < value.changes.length) && { changes: left }),
      ...((before === null || earlier || next === null) && { web: next !== null && next.length > 0 && value.allowed !== null && value.web }),
    });
  }
  function allowWeb(on: boolean) {
    setClicked("read");
    wait(false);
    set({ web: on });
  }
  function allowChange(key: ChangeModule, on: boolean) {
    setClicked("change");
    wait(false);
    set({ changes: changeable.filter((k) => (k === key ? on : value.changes.includes(k))) });
  }
  const [withdrawing, setWithdrawing] = React.useState(false);
  // Next hides the left route with its state, and the dialog lies above it
  React.useLayoutEffect(() => () => setWithdrawing(false), []);
  const chosen = value.allowed ?? [];
  const changeable = changeableModules(offered);

  return (
    <>
      <Section
        testId="assistant-data-card"
        nr="04"
        title="Co asystent może czytać"
        name="Dane"
        description="Do dostawcy trafia tylko wycinek danych potrzebny do pytania, nigdy całe konto. Przy każdej odpowiedzi widać, z czego korzystała. Wyłączenie działa od następnego pytania, także w starych rozmowach."
        meta={`${chosen.length} z ${offered.length} modułów`}
      >
        {value.allowed === null && (
          <p className={cn(LINE, "m-0 bg-[#fafaf9] px-6 py-3.5 text-[13px] leading-5 text-[#52525b]")}>{`${DATA_DESTINATION} Włączając pierwszy moduł, zgadzasz się na to.${isOutdated ? ` ${CONSENT_NEWS} Dlatego wszystko jest wyłączone i trzeba wybrać jeszcze raz. Rozmowy i zmiany w planie zostają.` : ""}`}</p>
        )}
        <RowError>{clicked === "read" && error}</RowError>
        {offered.map((key) => (
          <Row key={key} title={MODULES[key].label} description={MODULES[key].description}>
            <Toggle
              label={`Może czytać: ${MODULES[key].label}`}
              checked={chosen.includes(key)}
              onChange={(on) => change(offered.filter((k) => (k === key ? on : chosen.includes(k))))}
            />
          </Row>
        ))}
        {/* A consent has to be read to its end, and a row cuts long texts */}
        <Row title={WEB_SEARCH.label} description={<span className="whitespace-normal">{WEB_SEARCH.description}</span>}>
          <Toggle label={WEB_SEARCH.label} checked={value.web} disabled={value.allowed === null} onChange={allowWeb} />
        </Row>
        <Row muted title="Strony" description="Twoje tabele i notatki">
          <Pill tone="gray">wkrótce</Pill>
        </Row>
        <Row
          title={
            <span className="flex items-center gap-2">
              <Lock aria-hidden="true" className="size-3.5 text-muted-foreground" />
              Hasła
            </span>
          }
          description="Nigdy. Sejf jest szyfrowany na Twoim urządzeniu i asystent go nie widzi, nawet nazw wpisów."
        />
        {(value.allowed !== null || isOutdated) && (
          <Foot text="Bez zgody asystent nie odpowiada">
            <Button variant="outline" className={BTN_DNG} onClick={() => setWithdrawing(true)}>
              Wycofaj zgodę
            </Button>
          </Foot>
        )}
        <ConfirmDialog
          open={withdrawing}
          onOpenChange={setWithdrawing}
          title="Wycofać zgodę?"
          description="Asystent przestanie odpowiadać i czytać Twoje dane. Historia rozmów, zapamiętane rzeczy i ustalenia zostaną, ale asystent nie będzie z nich korzystać."
          destructive={false}
          confirmLabel="Wycofaj zgodę"
          onConfirm={() => {
            change(null);
            setWithdrawing(false);
          }}
        />
      </Section>
      <Section
        testId="assistant-changes-card"
        nr="05"
        title="Co asystent może zmieniać"
        name="Zmiany"
        description="Gdy prosisz wprost, robi od razu i daje „Cofnij”. Na Twoje kliknięcie czeka między innymi każde usunięcie, jadłospis, więcej niż 5 zmian naraz i zmiana po szukaniu w internecie."
        meta={`${value.changes.length} z ${changeable.length}`}
      >
        <RowError>{clicked === "change" && error}</RowError>
        {changeable.map((key) => (
          <Row key={key} title={MODULES[key].label} description={chosen.includes(key) ? CHANGES[key] : "Najpierw pozwól mu czytać te dane"}>
            <Toggle
              label={`Może zmieniać: ${MODULES[key].label}`}
              checked={value.changes.includes(key)}
              disabled={!chosen.includes(key)}
              onChange={(on) => allowChange(key, on)}
            />
          </Row>
        ))}
        <Row title="Hasła, konto i płatności" description="Nigdy, nawet gdy poprosisz." />
      </Section>
    </>
  );
}

function Talk({ addressForm, children }: { addressForm: AddressForm; children: React.ReactNode }) {
  const { value, set, error } = useAutosave({ addressForm }, (patch) => saveAddressForm(patch.addressForm!));
  return (
    <Section testId="assistant-talk-card" nr="07" title="Rozmowa" description="Asystent najpierw dopytuje, potem coś zauważa. Nie chwali na zapas i nie daje gotowych planów, zanim zrozumie, o co chodzi.">
      {children}
      <RowError>{error}</RowError>
      <Row title="Jak się do Ciebie zwracać" description="Formy czasowników w odpowiedziach asystenta">
        <Pick label="Jak się do Ciebie zwracać" value={value.addressForm} options={ADDRESS_FORMS} width={240} onChange={(next) => set({ addressForm: next })} />
      </Row>
    </Section>
  );
}

const fullDate = (date: IsoDate) => `${Number(date.slice(8, 10))}.${date.slice(5, 7)}.${date.slice(0, 4)}`;

function History({ count, oldest }: HistorySummary) {
  const track = useTrackSave();
  const [asking, setAsking] = React.useState(false);
  const [error, setError] = React.useState("");
  const [pending, startTransition] = React.useTransition();
  const openRef = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => () => setAsking(false), []);

  function remove() {
    setError("");
    startTransition(async () => {
      const result = await track(deleteAllConversations()).catch(() => null);
      setAsking(false);
      if (result?.ok) toast("Historia rozmów usunięta");
      else setError(result?.message ?? "Nie udało się usunąć. Spróbuj ponownie.");
    });
  }

  return (
    <Section testId="assistant-history-card" nr="09" title="Historia rozmów" description="Rozmowy zostają, dopóki ich nie usuniesz. Pojedynczą usuniesz w Rozmowach.">
      <RowError>{error}</RowError>
      <Row
        title="Zapisane rozmowy"
        // Read to its end before deleting, and a row cuts long texts
        description={<span className="whitespace-normal">{oldest === null ? "Brak zapisanych rozmów." : `${plPlural(count, "rozmowa", "rozmowy", "rozmów")}, najstarsza z ${fullDate(oldest)}. Po usunięciu znikną od razu razem z ustaleniami i nie trafią do Kosza. Tego nie da się cofnąć. Zapamiętane rzeczy zostają w Ustawieniach.`}</span>}
      >
        {oldest !== null &&
          (asking ? (
            <>
              <Button
                autoFocus
                variant="ghost"
                className="h-8 px-3 text-[13.5px]"
                disabled={pending}
                onClick={() => {
                  setAsking(false);
                  // Its button comes back with the next render
                  setTimeout(() => openRef.current?.focus());
                }}
              >
                Anuluj
              </Button>
              <Button className="h-8 bg-[#b42318] px-3 text-[13.5px] text-white hover:bg-[#9a1d14]" disabled={pending} onClick={remove}>
                {`Usuń ${plPlural(count, "rozmowę", "rozmowy", "rozmów")}`}
              </Button>
            </>
          ) : (
            <Button ref={openRef} variant="outline" className={BTN_S} onClick={() => setAsking(true)}>
              Usuń historię
            </Button>
          ))}
      </Row>
    </Section>
  );
}

export function AssistantTab({
  plan,
  usage,
  offered,
  allowed,
  changes,
  web,
  isOutdated,
  recent,
  clock,
  addressForm,
  talk,
  memories,
  history,
}: {
  plan: Plan;
  usage: AssistantUsage;
  // Modules that the account has
  offered: ReadModule[];
  // null = there is no valid consent
  allowed: ReadModule[] | null;
  // Only modules from allowed
  changes: ChangeModule[];
  web: boolean;
  // There is a consent, but to an older text
  isOutdated: boolean;
  // What was changed within 30 days, the newest first
  recent: ChangeView[];
  clock: Pick<ChatClock, "timezone" | "today" | "clock">;
  addressForm: AddressForm;
  // All off without a valid consent
  talk: TalkSettings;
  memories: MemoryView[];
  history: HistorySummary;
}) {
  return (
    <>
      <Providers />
      <Limit plan={plan} usage={usage} />
      <Permissions offered={offered} allowed={allowed} changes={changes} web={web} isOutdated={isOutdated} />
      <RecentChanges changes={recent} clock={clock} />
      <Talk addressForm={addressForm}>
        <TalkSwitches talk={talk} hasConsent={allowed !== null} readsHabits={allowed?.includes("habits") ?? false} />
      </Talk>
      <AssistantMemory memories={memories} isOn={talk.memoryOn} hasConsent={allowed !== null} clock={clock} />
      <History {...history} />
    </>
  );
}
