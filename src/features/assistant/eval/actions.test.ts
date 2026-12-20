// The trial of the actions: the real model on the account in memory, with the app's own server actions and an undo at
// the end. Costs money: ASSISTANT_EVAL=actions with ANTHROPIC_API_KEY. ASSISTANT_EVAL_ONLY="1,5" only these commands,
// ASSISTANT_EVAL_MAX_USD starts nothing new above it.
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync, writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ account: null as unknown as { getStore(): { client: unknown } }, usd: 0 }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => mocks.account.getStore().client }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
// The account in memory has no joins and views, which some facts need; the actions read the rows by themselves
vi.mock("../context/load-context", async (original) => {
  const real = await original<typeof LoadContext>();
  return {
    ...real,
    startContext: (...args: Parameters<typeof real.startContext>) => {
      const read = real.startContext(...args);
      return (async (sources, ...rest) => {
        try {
          return await read(sources, ...rest);
        } catch {
          const empty = await read([]);
          return { ...empty, contexts: sources.map((source) => ({ source, label: source, count: "", facts: [] })) };
        }
      }) as typeof read;
    },
  };
});
vi.mock("../requests", () => ({ finishRequest: vi.fn(), refundRequest: vi.fn(async () => ({ refunded: true })), upgradeRequest: vi.fn() }));

import type * as LoadContext from "../context/load-context";
import { openAccount, type Account } from "../app-actions/test-actions";
import { seedFoodAccount } from "../app-actions/test-food";
import { withHabits } from "../app-actions/test-habits";
import { seedLearnAccount } from "../app-actions/test-learn";
import { seedMoneyAccount } from "../app-actions/test-money";
import { withProjects } from "../app-actions/test-projects";
import { seedTravelAccount } from "../app-actions/test-travel";
import { undoChange, applyChange } from "../changes/change-actions";
import { NOW, uid, USER } from "../changes/test-plan";
import type { AnswerEvent } from "../answer-store";
import type { ChangeModule, SourceKey } from "../sources";
import { writeSimpleAnswer } from "../write-simple-answer";
import { ACTION_COMMANDS } from "./action-commands";

const TALK = "c0000000-0000-4000-8000-000000000001";
const account = new AsyncLocalStorage<Account>();
const IGNORED = ["assistant_", "profiles", "exercises"];
const rowsOf = (db: Account) => new Set(Object.entries(db.tables).filter(([name]) => !IGNORED.some((x) => name.startsWith(x))).flatMap(([name, rows]) => (rows as Record<string, unknown>[]).map((row) => `${name} ${JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key, value]) => key !== "updated_at" && key !== "last_used_at" && key !== "user_id" && value !== null).sort()))}`)));

const SEEDS: Record<string, (db: Account) => void> = { money: seedMoneyAccount, learn: seedLearnAccount, food: seedFoodAccount, travel: seedTravelAccount, projects: (db) => void withProjects(db), habits: withHabits };

async function tryCommand(text: string, seed?: (db: Account) => void) {
  const db = openAccount();
  seed?.(db);
  // A workout in today's plan
  db.tables.workout_templates[0].weekdays = [2, 5];
  db.tables.assistant_conversations = [{ id: TALK, user_id: USER, title: "A", sources: [], last_message_at: NOW.toISOString() }];
  return account.run(db, async () => {
    const row = { conversation_id: TALK, user_id: USER, status: "done", text: "", deep: false, sources: [], details: {}, rating: null, created_at: new Date().toISOString() };
    db.tables.assistant_messages.push({ ...row, id: uid("q"), seq: 1, role: "user", text }, { ...row, id: uid("a"), seq: 2, role: "assistant", status: "pending" });
    const before = rowsOf(db);
    const { read_modules: allowed, change_modules: changeModules } = db.tables.assistant_settings[0] as { read_modules: SourceKey[]; change_modules: ChangeModule[] };
    const events: AnswerEvent[] = [];
    const started = performance.now();
    await writeSimpleAnswer({ conversation: { id: TALK, title: "A", sources: [] }, question: { id: uid("q"), seq: 1, text }, messageId: uid("a"), supabase: db.client as never, userId: USER, requestId: "r", deep: false, allowed, accountModules: ["projekty", "pieniadze", "nauka", "podroze", "odzywianie"], changeModules, send: (e) => void events.push(e) });
    const seconds = Math.round((performance.now() - started) / 1000);
    const last = events.at(-1)! as Extract<AnswerEvent, { t: "done" }>;
    const change = last.t === "done" ? last.change : undefined;
    const isWaiting = change?.state === "open";
    const applied = isWaiting ? await applyChange(change.id).catch((e: Error) => ({ ok: false, message: e.message })) : null;
    const after = rowsOf(db);
    const difference = [...[...after].filter((r) => !before.has(r)).map((r) => `+ ${r}`), ...[...before].filter((r) => !after.has(r)).map((r) => `- ${r}`)];
    const undone = change ? await undoChange(change.id, { force: true }).catch((e: Error) => ({ ok: false, message: e.message })) : null;
    const restored = rowsOf(db);
    const left = [...[...restored].filter((r) => !before.has(r)), ...[...before].filter((r) => !restored.has(r))];
    return { text: last.t === "done" ? last.message.text : `BŁĄD ${JSON.stringify(last)}`, card: change && "rows" in change.card ? (change.card.rows as string[][]) : [], isWaiting, applied, difference, undone, left, seconds };
  });
}

describe.skipIf(process.env.ASSISTANT_EVAL !== "actions")("the actions with the real model", () => {
  beforeAll(() => {
    mocks.account = account as never;
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.spyOn(console, "info").mockImplementation((_, info: { usd?: number }) => void (mocks.usd += info?.usd ?? 0));
  });

  it("carries out commands of every module and undoes them", { timeout: 10 * 60_000 }, async () => {
    const only = process.env.ASSISTANT_EVAL_ONLY?.split(",").map(Number);
    const maxUsd = Number(process.env.ASSISTANT_EVAL_MAX_USD ?? 1);
    const all = Object.entries(ACTION_COMMANDS).flatMap(([group, texts]) => texts.map((text) => ({ group, text }))).map((x, i) => ({ ...x, no: i + 1 })).filter(({ no }) => !only || only.includes(no));
    let skipped = 0;
    const done: { no: number; report: string }[] = [];
    await Promise.all(
      // The data of a module keeps one account at a time, so only different modules go together
      [...new Set(all.map((x) => x.group))].map(async (group) => {
        for (const { text, no } of all.filter((x) => x.group === group)) {
          if (mocks.usd >= maxUsd) {
            skipped++;
            continue;
          }
          const r = await tryCommand(text, SEEDS[group]).catch((e: Error) => ({ text: `WYJĄTEK ${e.stack?.slice(0, 600)}`, card: [] as string[][], isWaiting: false, applied: null, difference: [], undone: null, left: [], seconds: 0 }));
          const marks = [r.card.length === 0 && "BEZ ZMIANY", r.applied && !r.applied.ok && `NIE ZAPISANE: ${JSON.stringify(r.applied).slice(0, 300)}`, r.undone && !r.undone.ok && `NIE COFNIĘTE: ${JSON.stringify(r.undone).slice(0, 300)}`, r.left.length > 0 && `PO COFNIĘCIU ZOSTAŁO: ${r.left.slice(0, 4).join(" | ").slice(0, 600)}`].filter(Boolean);
          done.push({ no, report: [`## ${no}. ${text}`, `${r.seconds} s${r.isWaiting ? ", po kliknięciu" : ""}${marks.length > 0 ? ` **${marks.join("; ")}**` : ""}`, `> ${r.text.replaceAll("\n", "\n> ")}`, ...r.card.map((row) => `- ${row.filter(Boolean).join(" → ")}`), "```", ...r.difference.slice(0, 14).map((x) => x.slice(0, 260)), ...(r.difference.length > 14 ? [`(i ${r.difference.length - 14} więcej)`] : []), "```", ""].join("\n") });
        }
      }),
    );
    mkdirSync("test-results/akcje", { recursive: true });
    const file = `test-results/akcje/proba-${process.pid}.md`;
    writeFileSync(file, [`Koszt ${mocks.usd.toFixed(3)} $`, "", ...done.sort((a, b) => a.no - b.no).map((d) => d.report)].join("\n"));
    process.stdout.write(`Raport: ${file}, ${mocks.usd.toFixed(3)} $, pominięte: ${skipped}\n`);
    expect(done.length).toBeGreaterThan(0);
  });
});
