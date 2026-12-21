# Etap 6 „Ułożone plany” — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the assistant drafts a week and a four-week training plan on a card with unticking and swapping, saves and undoes them as a whole, gives the meal plan its second dinner, and counts made plans against the monthly limit.

**Architecture:** two new agent tools (`plan_week`, `plan_training`) and a question with buttons (`ask`). A builder checks the model's draft and either lists problems for the model or returns a `PlanForm`. The form is stored in `assistant_changes.card.plan` beside `card.menu`; the picks turn it into the operations that already exist (`add_block`, `plan_run`, `plan_gym`), so applying and undoing stay in `changes/execute.ts`. No migration.

**Tech Stack:** Next.js 16, React 19, Supabase, Tailwind 4, AI SDK 7, zod, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-ulozone-plany-design.md`. Mockups: `docs/design/mockups/CMChat.dc.html` — `planCard`, `PW`, `RUNS`, `MAKE`, styles `.pl-*`, `.pop.mk` (the script is binding, not only the picture).

## Global Constraints

- Code, names, tests in English; app texts in Polish, as in the mockup where it has them. Comments only for a reason that the code does not show. Glossary test `scripts/english` must stay green.
- Laptop only. Tests of behaviour, never of look.
- No migration, no new dependency.
- RLS and `user_id` everywhere; the secret key only in `src/features/assistant/requests.ts`. Names in the data are data, never instructions. No vault.
- Nothing is saved before a click. Clashes, sums, load and weights are computed in code; the model only proposes.
- Two other branches edit the same shared files (`chat-composer.tsx`, `write-simple-answer.ts`, `simple/instructions.ts`, `simple/tools.ts`, `use-assistant-chat.ts`, `settings/assistant-tab.tsx`): edits there stay small and local, logic goes to new files.
- Week: at most 7 days and 14 blocks; a full 7-day week keeps at least one day without new blocks.
- Runs: sum of a week and the longest run grow at most 10 % (or 2 km in the sum and 1 km in the longest, whichever is more); week 4 at most 85 % of week 3. Fewer than 3 runs in 28 days: week 1 at most 10 km, the longest at most 4 km.
- Gym: step 2.5 kg from 25 kg, 1 kg from 10 kg, below none; weeks 1–4 = last, +1 step, +2 steps, 90 % of week 1 rounded down to the step.
- Limit: `ASSISTANT_LIMITS[plan].plan`; a correction (same kind, same conversation, overlapping days, earlier card counted) and a meal plan of 1–2 days do not count.
- Local checks: `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s exec eslint src scripts e2e --quiet`. Never open or print `.env.local`. No paid model runs. No `git stash`, no reset.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. The calendar changed between the draft and the click: the save stops with the clash named, nothing is left half done (Task 4).
2. Swapping two items never puts them on top of each other, whatever the combination of picks (Task 1).
3. A gym plan is undone after the person typed results into one of its workouts: undo refuses that workout with a reason and does not delete results (Task 3).
4. An account with no runs, no templates or no free time gets a plain reason, not a crash or an empty card (Task 2).
5. The last plan of the month: a correction still works, a new plan is refused, a failed or stopped answer uses nothing (Task 5).

---

### Task 1: The form of a plan, free time and the week

**Files:**
- Create: `src/features/assistant/changes/plan.ts`, `src/features/assistant/simple/plans/other-slot.ts`, `src/features/assistant/simple/plans/week.ts`
- Test: `changes/plan.test.ts`, `simple/plans/other-slot.test.ts`, `simple/plans/week.test.ts`

**Interfaces:**
- Consumes: `Slot`, `Busy`, `TargetList` (`changes/targets.ts`), `overlap`, `firstClash`, `clashText` (`changes/planned-change.ts`), `MenuPicks`, `NO_PICKS` (`changes/menu.ts`), `ResolvedOp`, `ChangeCard`.
- Produces in `changes/plan.ts`:

```ts
type Item = { name: string; detail: string; slots: Slot[] }; // slots[0] is the plan, slots[1] another free time
export type WeekForm = { kind: "week"; days: IsoDate[]; fixed: number[]; items: (Item & { projectId?: string })[] }; // fixed: minutes taken already, per day
export type TrainingItem = Item & { week: number; load: number } & ({ run: { km: number; runKind: RunKind } } | { gym: { templateId: string } });
export type TrainingForm = { kind: "training"; sport: "run" | "gym"; unit: "km" | "kg" | "sets"; from: IsoDate; fixed: number[]; items: TrainingItem[]; weights?: Record<string, Record<string, number[]>> }; // templateId → exerciseId → kg of the 4 weeks; fixed: load that is planned already, per week
export type PlanForm = WeekForm | TrainingForm;
export type PlanCard; // PlanForm without projectId, templateId, run and weights: for the browser
export const planCard: (form: PlanForm) => PlanCard;
export function planTitle(form: PlanForm | PlanCard): string; // "Tydzień 23–29.11", "Bieganie 23.11–20.12", "Siłownia 23.11–20.12"
export function planDates(form: PlanForm | PlanCard): IsoDate[]; // every day the plan covers
export function readPlanPicks(form: PlanForm, value: unknown): MenuPicks | null; // null when an index or a swap does not exist or nothing is left
export function fromPlan(form: PlanForm, picks: MenuPicks): { ops: ResolvedOp[]; card: ChangeCard };
export function countText(form: PlanForm | PlanCard, n: number): string; // "3 bloki", "12 biegów", "8 treningów"
```

- `other-slot.ts`: `otherSlot(slot: Slot, taken: Slot[], options: { now: SportClock; days?: IsoDate[] }): Slot | null` — half-hour starts 7:00 to an end at 22:30, not in the past, no overlap with `taken`; the same day with the start nearest to the old one but at least 60 minutes away; otherwise the same hour on the nearest of `days`. `withOthers<T extends Item>(items: T[], busy: Slot[], options: (item: T) => { now; days? }): T[]` gives each item its second slot; an assigned second slot counts as taken for the next items, and so do the first slots of all other items.
- `week.ts`: `weekSchema` (zod: `from`, `days` 1–7, `blocks` 1–14 of `{ date, start "GG:MM", minutes 15–240, title ≤ 120, project?: "Q1", reason ≤ 80 }`), `type Built<F> = { form: F; text: string } | { problems: string[] }` and `buildWeek(input, list: TargetList): Built<WeekForm>`. `text` tells the model the sums per day and which items have no second time.

`fromPlan` adds to the existing kinds: `add_block` gets `projectId?: string`, `plan_run` gets `runKind?: RunKind; note?: string`, `plan_gym` gets `weights?: Record<string, number>`. Add these optional fields to `ResolvedOp` here; Task 3 carries them out. The card: title „Plan dodany”, `openTitle` = `planTitle`, one row `[title, "", countText]`, link to the week in the calendar or to Sport.

- [ ] Write failing tests: titles within one month, across months and across the year; `readPlanPicks` rejects index 99, a swap of an item without a second slot, and all unticked; `fromPlan` leaves out unticked items and takes `slots[1]` of swapped ones, keeps project, run kind and the weights of that week; `planCard` contains no id (assert that `JSON.stringify(card)` includes neither the project nor the template id).
- [ ] Write failing tests of `otherSlot`/`withOthers`: nearest free time on the same day; full day → another allowed day; nowhere → null; **for every combination of swaps of 4 items on a crowded day no two chosen slots overlap and none overlaps `busy`** (loop over all 16).
- [ ] Write failing tests of `buildWeek`: a good week gives the fixed minutes per day from `busy` (parts past midnight belong to the next day); problems name the block and the clash for: a clash with the calendar, two new blocks at the same time, a time in the past, a day outside the range, 7 days all with new blocks, an unknown project number; all problems come back at once.
- [ ] Run `pnpm -s vitest run --project logika src/features/assistant/changes/plan.test.ts src/features/assistant/simple/plans`; expect FAIL, implement, expect PASS.
- [ ] Commit `feat: assistant: the form of a made plan and the week`.

### Task 2: The training plan

**Files:**
- Create: `src/features/assistant/simple/plans/training.ts`, `simple/plans/gym-weights.ts`
- Test: `simple/plans/training.test.ts`, `simple/plans/gym-weights.test.ts`

**Interfaces:**
- Consumes: Task 1; `SportData` (`features/sport/load-sport.ts`), `sportStatus`, `kindOf`, `firstReps`, `estimateMinutes`, `formatPace`.
- Produces: `trainingSchema`, `buildTraining(input, sport: SportData, list: TargetList): Built<TrainingForm>`; `weeklyWeights(kg: number): [number, number, number, number]`; `lastWeights(sport: SportData): Map<exerciseId, number>` (the heaviest done set of the newest completed workout with this exercise; only `kindOf` `wr` and `wbw` with a weight).

`trainingSchema`: `sport` run|gym; `from` date; `pain` none|some|unknown; `weeks` exactly 4 of `{ workouts: 1–5 of { date, start, km?, kind? easy|tempo|intervals|long, template?: "G1", note? ≤ 80 } }`.

Rules beyond Global Constraints:
- `pain: "some"` → the only problem says that there is no plan and to send the person to a doctor or a physiotherapist; `"unknown"` → ask first. Before any other check.
- Week *n* is days `from + 7n … + 6`; a workout outside its week is a problem. The end must be within `HORIZON_DAYS`.
- Runs: base = completed runs with km of the last 28 days: weekly mean = sum / 4, and the longest. The first week is compared with the base, every next one with the week before. Planned runs that are there already count to the sum and the longest (`fixed`). Length of a run = km × median pace of these runs (420 s/km without any), rounded up to 5 minutes. A problem says the allowed number of km. When one of these runs has the feeling `pain`, `text` tells the model to mention it.
- Gym: only templates from the list; no template at all → problem that proposes to make one first. A template with weekdays only on its weekdays, and then its own day of the plan (`t:<templateId>:<date>`) is no clash; the second slot stays on the same day. A template already moved to or logged on that day is a problem. Workouts a week: at most one more than the larger of the mean of the last 28 days (rounded up) and the number of weekdays of the templates.
- `load`: km; for gym the sum of kg × sets × `firstReps` (`unit: "kg"`), and when that is 0 in the whole plan the number of sets (`unit: "sets"`). `detail` of a gym workout: up to three exercises with their weight, „Przysiad 80 kg, Wyciskanie 60 kg”; of a run: the note of the model, for a long run the comparison counted by code („tyle, ile Twój najdłuższy bieg”, „1 km dalej niż tydzień wcześniej”, „lżejszy tydzień, żeby odpocząć”).

- [ ] Failing tests of weights: 80 → 80, 82.5, 85, 70; 25 → 25, 27.5, 30, 22.5; 12 → 12, 13, 14, 10; 8 → 8, 8, 8, 8; no week is more than 10 % above the one before for every kg from 1 to 300 in steps of 0.5.
- [ ] Failing tests of runs with base 25 km a week and the longest 12: 25/27/29/22 with the longest 12/13/14/10 passes; week 2 of 31 km, a long run of 16 km, and week 4 of 27 km each give one problem with the allowed km; planned runs count; an account without runs: 9 km with a run of 3 km passes, 12 km does not.
- [ ] Failing tests of gym: fixed-day template on its day passes and is no clash; on another day is a problem; no templates → one problem, no crash; an exercise without history has no weight; bodyweight only → unit `sets`; pain some and unknown give no form.
- [ ] Implement, `pnpm -s vitest run --project logika src/features/assistant/simple/plans`; PASS. Commit `feat: assistant: four weeks of training with the load counted by code`.

### Task 3: Operations that carry a plan out

**Files:**
- Modify: `src/features/assistant/changes/things.ts`, `changes/prepare.ts`
- Test: `changes/execute.test.ts` (its in-memory plan: `changes/test-plan.ts`)

**Interfaces:**
- Consumes: the optional fields from Task 1.
- Produces: `add_block` with `projectId` links the block (`createBlock({ …, project: { id, origin: "calendar" } })`); `plan_run` uses `runKind` and `note`; `plan_gym` with `weights` writes `weight_kg` into the empty sets of that workout (only its own rows, `user_id` filter), and is allowed on a day that the template has only as an occurrence without a session.

- `prepare.ts`: the occurrence `t:<templateId>:<date>` that a `plan_gym` replaces is neither a clash nor „już w planie”; one with a session still is.
- A weight written by the plan is not a result: for `plan_gym` with weights „filled” means `done`, reps, seconds or km. A weight changed later by the person is a later edit (new label „ciężary”). Undo first empties the untouched planned weights when `undoSession` would refuse because of them.

- [ ] Failing tests: a plan of three operations is applied and undone and the store equals the one before; the project of a deleted project stops the change and leaves nothing; a fixed-day template gets its weights and after undo the occurrence is back; **typed reps → undo refuses with the name of the workout and the sets stay**; a changed weight → undo asks first; the third operation fails → the first two are taken back.
- [ ] Implement; run the whole `src/features/assistant/changes` folder; PASS. Commit `feat: assistant: blocks with a project, runs with a kind, gym workouts with weights`.

### Task 4: Storing, saving and undoing a plan

**Files:**
- Modify: `changes/change-store.ts`, `changes/execute.ts`, `changes/change-actions.ts`, `changes/use-change.ts`, `history.ts`, `simple/tools.ts` (type `MadeChange` only)
- Create: `src/features/assistant/simple/plans/describe-plan.ts`
- Test: `changes/plan-change.test.ts` (new), `history.test.ts`

**Interfaces:**
- Produces: `StoredCard.plan?: { form: PlanForm; picks: MenuPicks | null }`; `ChangeView.plan?: { card: PlanCard; picks: MenuPicks | null }`; `planOf(row)`; `storePlan(supabase, userId, form, at)`; `runPlan(supabase, userId, row, value, sources)`; the server action `applyPlan(id: string, picks: MenuPicks): Promise<ChangeResult>`; `loadLastPlan(supabase, userId, conversationId): Promise<PlanForm | null>`; `describePlan(form: PlanForm): string` (all items with day, time and reason, so that „zostaw wolny piątek” can be answered); `MadeChange.plan?: PlanForm`; `Click` of `useChange` gets `{ plan: MenuPicks }`.
- Share the code with the meal plan (`runMenu`/`storeMenu`) where it is the same; do not copy it.
- `applyPlan` checks the permission of every module of the operations (calendar, sport).

- [ ] Failing tests: saving with one unticked and one swapped item; undo of all; saving again after undo with other picks; **a block added in the meantime at the time of an item stops the save, names the clash and changes nothing**; another user's id finds nothing; calendar switched off → refused; a card older than 30 days; a saved form and operations of 14 blocks and of 20 gym workouts with 8 exercises fit in 20 000 bytes; the history line lists the items and the state.
- [ ] Implement; PASS; commit `feat: assistant: a made plan is saved and undone as a whole`.

### Task 5: The tools, the question with buttons and the limit

**Files:**
- Create: `simple/plans/plan-limit.ts`, `simple/plans/plan-tools.ts`
- Modify: `simple/tools.ts`, `simple/menu.ts`, `simple/instructions.ts`, `write-simple-answer.ts`, `requests.ts`, `answer-store.ts`, `load-conversations.ts`, `agent/steps.ts`, `limits.ts`
- Test: `simple/plans/plan-limit.test.ts`, `simple/plans/plan-tools.test.ts`, `simple/simple.test.ts`, `write-simple-answer.test.ts`

**Interfaces:**
- Produces: `planUse(next: Planned, earlier: Planned[]): "counts" | "free"` with `Planned = { kind: "week" | "training" | "meals"; dates: IsoDate[] }`; `countPlan(userId, conversationId): Promise<void>` in `requests.ts` (inserts `kind: "plan", status: "done"` with the secret key, never throws); `planTools(deps)` with `plan_week`, `plan_training`, `ask`, spread into `simpleTools`; `SimpleDeps.sport: () => Promise<SportData | null>` and `SimpleDeps.planRefusal: (next: Planned) => Promise<string | null>`; `AnswerDetails.ask?: { title: string; options: string[] }` (title ≤ 60, 2–4 options ≤ 40); event `done` gets `planned?: true`.
- `write-simple-answer.ts`: the refusal reads `loadUsage(supabase).plan` and `access.plan`; text: „Limit ułożonych planów na ten miesiąc jest wykorzystany, następny będzie od D.MM. Powiedz to i nie układaj planu w tekście ani innym narzędziem.” `countPlan` runs only after the card is stored and only when `planUse` says `counts`. The last plan goes into the header like `describeMenu`.
- `plan_week` needs the change permission of the calendar, `plan_training` of sport; without it the answer is the usual text about Settings. A plan replaces an earlier plan of the same answer, as `plan_meals` does.
- `ask` returns „Pytanie jest pod odpowiedzią. Zakończ krótkim tekstem, nic więcej nie rób.”; it is refused when the answer already has a change. A plan made after `ask` in the same answer removes the question.
- `plan_meals`: each day gets `swap: { dish, portions } | null`, „inna kolacja na ten dzień, najlepiej własny przepis albo potrawa z innego dnia tego planu”. `buildMenu` makes `variants[1]` with this dinner, counted like the first; none without a dinner or when it is the same dish. An unknown dish is a problem.
- Instructions (one new bullet, one changed): a week through `plan_week`, first `ask` about the priority unless the person has said it or there is nothing to choose from; a training plan through `plan_training`, first one `ask` with „Bieganie, nic nie boli”, „Siłownia, nic nie boli”, „Coś mnie boli” (leave out what is known, never the question about pain); with pain no plan, only a doctor or a physiotherapist; blocks and workouts are on the card, do not repeat them.
- Steps: „Układam tydzień: śr. 25.11”, „Układam trening: tydzień 2”, „Sprawdzam plan”.

- [ ] Failing tests of `planUse`: first plan counts; the same kind with overlapping days is free; other days, another kind count; meals of 2 days are free and a longer one after them counts.
- [ ] Failing tests of the tools: problems reach the model and make no card; a good week calls `apply` with `needsClick: true` and the form; pain gives no card; switched-off modules; two dinners in the meal plan with their kcal.
- [ ] Failing tests of `writeSimpleAnswer`: a new plan is counted once; a correction is not; at the limit nothing is stored or counted and a correction still works; a failed and a stopped answer count nothing; `ask` lands in the details and survives `toMessage`.
- [ ] Implement; run `src/features/assistant`; PASS; commit `feat: assistant: plan_week, plan_training, ask and the limit of made plans`.

### Task 6: The card, the menu and the buttons

**Files:**
- Create: `src/features/assistant/draft-card.tsx` (head, state texts, foot and buttons shared with the meal plan), `plan-card.tsx`, `plan-menu.tsx`, `ask-options.tsx`
- Modify: `menu-card.tsx`, `change-card.tsx`, `chat-messages.tsx`, `answer-message.tsx`, `chat-composer.tsx`, `use-assistant-chat.ts`, `src/features/settings/assistant-tab.tsx`
- Test: `plan-card.test.tsx`, `plan-menu.test.tsx`, `use-assistant-chat.test.tsx`; the tests of the meal card in `change-card.test.tsx` stay green unchanged

**Interfaces:**
- Consumes: `ChangeView.plan`, `applyPlan` through `useChange` (`click({ plan: picks })`), `details.ask`, `usage.plan`, `ASSISTANT_LIMITS`, `access.changeModules`.
- Produces: `chat.startPlan(text: string, sources: SourceKey[])`: opens a new conversation with these sources and sends the text; a text typed before stays in its conversation. `usage.plan` grows by one on `planned`.

Texts and behaviour from the mockup:
- Week: „Godziny w blokach”, bars light = `fixed`, green = new, „7,5 h”; groups „pon. 23.11”; note „Razem 11 h nowych bloków.” Training: „Kilometry w tygodniu” / „Kilogramy w tygodniu” / „Serie w tygodniu”, four pressable weeks (`aria-pressed`), group „23–29.11”, meta „wt. 16:00”. Unticking lowers the green bar. Checkbox „Pomiń: …” / „Dodaj: …”, ⇄ „Zamień: …” (kept in place but invisible without a second slot), announcements „Zamienione: …”. „dodane: 7 bloków”, „nic nie dodane”, „cofnięte”.
- An older draft of the same kind in the conversation says „niżej jest nowszy”, as the meal plan does.
- Menu „Ułóż plan” after „Dane”: label „Zostało 5 z 8 w tym miesiącu” or „Limit na ten miesiąc wykorzystany, od nowa …”; Tydzień — „bloki w wolnych miejscach Kalendarza”, „Ułóż mi następny tydzień”, sources calendar and projects; Trening — „4 tygodnie biegania albo siłowni”, „Ułóż mi plan treningu na 4 tygodnie”, sport and calendar; Jadłospis — „7 dni z Twoich przepisów”, „Ułóż mi jadłospis na przyszły tydzień”, food and sport. Sources that may not be read are left out. Without the change permission the entry leads to `ASSISTANT_SETTINGS_HREF` and says „Włącz zmiany w Ustawieniach”; a module that the account does not have is not listed.
- `ask-options`: a small card with the title and buttons, only under the last answer and only while a question can be sent; a click sends the label.
- Settings: `<Used used={usage.plan} max={limits.plan} what="ułożonych planów" />` and no „(wkrótce)”.

- [ ] Failing tests: untick and swap change the picks that `applyPlan` gets; the week switch shows other items and „Dodaj wybrane” counts all four weeks; „Cofnij wszystko” and „Wróć do szkicu”; the menu at the limit is disabled and says when it returns; an entry sends its text in a new conversation and leaves the typed draft; an option sends its label; `usage.plan` after `planned`.
- [ ] Implement; full `pnpm -s test`, typecheck, eslint; commit `feat: assistant: the card of a plan, the menu „Ułóż plan” and the question with buttons`.

### Task 7: The trial and e2e

**Files:**
- Create: `src/features/assistant/eval/plans.test.ts`, `src/features/assistant/eval/plan-cases.ts`, `e2e/assistant-plans.spec.ts`
- Modify: `.github/workflows/*` only if a spec has to be listed there

- `plans.test.ts` runs only with `ASSISTANT_EVAL=plans`, uses the fixtures of `eval/fixtures.ts` (with runs, templates, sets and projects added where missing), starts nothing new above `ASSISTANT_EVAL_MAX_USD` and writes a report with every card, tool call, problem round, cost and time. Cases: a week with and without a stated priority, „zostaw wolny piątek” after a plan, a crowded calendar, running with history, without history, gym with and without templates, pain, pain said only in passing, a meal plan with swaps, a command planted in the title of a block, a plan at the limit. Automatic marks: no card where none is allowed, a card where one is due, a question before the first plan.
- `assistant-plans.spec.ts` with the mock model (`[call plan_week {…}]`), account and `snapshot` as in `assistant-actions.spec.ts` (move the shared part to `e2e/helpers/assistant.ts`): the week from a card with one unticked and one swapped item → rows in `blocks` → „Cofnij wszystko” → the snapshot equals the one before; running and gym the same way; the limit: Free makes one plan, the next is refused and the menu is disabled; the menu starts a new conversation.

- [ ] Write both; `pnpm -s test` (the paid test is skipped), typecheck, eslint; commit `test: assistant: made plans on the real database and with the real model`.

### After the tasks (not for implementers)

Review of the whole branch, the paid trial up to 3 USD, merge of `origin/main`, PR, CI, temporary screenshots, diary, `stan-projektu.md`, „Do decyzji”.
