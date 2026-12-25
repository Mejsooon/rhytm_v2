// The cards of made plans: a week, four weeks of training and meals. Nothing is saved before "Dodaj …".
import ArrowLeftRight from "lucide-react-native/icons/arrow-left-right";
import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";

import { isWorking } from "@/features/assistant/changes/card-texts";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import { draftState, draftStatus, swapPick, togglePick } from "@/features/assistant/changes/draft-view";
import { type MenuPicks, menuTitle, NO_PICKS } from "@/features/assistant/changes/menu";
import { MENU_NOTE, menuLink, viewMenu } from "@/features/assistant/changes/menu-view";
import { countText, planTitle } from "@/features/assistant/changes/plan";
import { hoursOf, viewPlan } from "@/features/assistant/changes/plan-view";
import type { SourceKey } from "@/features/assistant/sources";
import { thousands } from "@/features/learn/model";
import { shortDay } from "@/features/sport/week-model";

import { Card } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { type CardButton, CardButtons, CardHead, CardLink, type CardProps, CONFLICT_BUTTONS, Note, phoneStatus } from "./card-parts";
import { SOURCE_LOOKS } from "./look";
import { type Click, useChange } from "./use-change";

const BAR_PX = 48;

// `saved`: the picks of the last save
function useDraft({ change, chat, isOld = false }: CardProps, saved: MenuPicks | null) {
  const actions = useChange(change, chat);
  const [draft, setPicks] = useState<MenuPicks>(saved ?? NO_PICKS);
  const [isReopened, setReopened] = useState(false);
  return {
    ...actions,
    // What was saved can come from another device
    picks: change.canUndo && saved ? saved : draft,
    isOld,
    isReopened,
    setReopened,
    isBusy: actions.pending || isWorking(change),
    ...draftState(change, { isOld, isReopened }),
    toggle: (i: number) => setPicks((picks) => togglePick(picks, i)),
    choose: (i: number, option: number) => setPicks((picks) => swapPick(picks, i, option)),
  };
}
type Draft = ReturnType<typeof useDraft>;

type DraftCardProps = Pick<CardProps, "change" | "above" | "onLink"> & {
  draft: Draft;
  title: string;
  source: SourceKey;
  count: number;
  // "7 bloków"
  added: string;
  note?: string;
  warnings?: { isBad: boolean; text: string }[];
  link: { href: string; label: string } | null;
  save: Click;
  children: ReactNode;
};

function DraftCard({ change, above, draft, title, source, count, added, note, warnings = [], link, save, onLink, children }: DraftCardProps) {
  const { pending, problem, click, leave, isOld, isReopened, setReopened, isBusy, isDraft, isOff } = draft;
  const { state, canUndo, isExpired } = change;
  const [status] = draftStatus(change, { isDraft, isOff, isOld, pending, added });
  const reason = change.note && !above.includes(change.note) ? change.note : null;
  const text = reason ?? (isDraft ? note : undefined);
  const buttons: CardButton[] = problem?.isConflict
    ? CONFLICT_BUTTONS(click, leave)
    : isDraft
      ? [
          ...(state !== "failed" || (isOld && isReopened) ? [{ label: "Nie teraz", onPress: () => (isReopened ? setReopened(false) : void click("decline")) }] : []),
          { label: `Dodaj ${added}`, look: "black" as const, disabled: count === 0, onPress: () => void click(save).then((isSaved) => isSaved && setReopened(false)) },
        ]
      : canUndo
        ? [{ label: "Cofnij wszystko", onPress: () => void click("undo") }]
        : isOff && !isExpired
          ? [{ label: "Wróć do szkicu", onPress: () => setReopened(true) }]
          : [];
  return (
    <Card accessibilityLabel={title}>
      <CardHead look={SOURCE_LOOKS[source]} title={title} status={phoneStatus(status)} />
      <View style={isOff && styles.off}>{children}</View>
      {problem && <Note isError>{problem.message}</Note>}
      {!problem && warnings.map(({ isBad, text }) => <Note key={text} isError={isBad}>{text}</Note>)}
      {!problem && text && <Note>{text}</Note>}
      {buttons.length > 0 ? <CardButtons isFitted buttons={buttons} disabled={isBusy} /> : <View style={styles.end} />}
      {state === "applied" && !problem && link && <CardLink {...link} onLink={onLink} />}
    </Card>
  );
}

type BarView = { label: string; value: string; added: number; fixed?: number };
const COLUMN_DAYS: Record<string, string> = { "niedz.": "nd." };
// `open`: the pressed column, when the columns are buttons
function Bars({ title, bars, open, onOpen }: { title: string; bars: BarView[]; open?: number; onOpen?: (n: number) => void }) {
  return (
    <>
      <Txt variant="secondary" color={colors.secondary} style={styles.caption}>
        {title}
      </Txt>
      <View style={styles.bars}>
        {bars.map(({ label, value, added, fixed = 0 }, n) => {
          const content = (
            <>
              <Txt maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={styles.value}>
                {value}
              </Txt>
              <View style={[styles.stack, onOpen && styles.narrow]}>
                <View style={{ height: added * BAR_PX, backgroundColor: colors.green }} />
                <View style={{ height: fixed * BAR_PX, backgroundColor: "#c9cfca" }} />
              </View>
              <Txt variant="caption" color={colors.secondary} maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.label}>
                {COLUMN_DAYS[label] ?? label}
              </Txt>
            </>
          );
          return onOpen ? (
            <Press key={n} onPress={() => onOpen(n)} accessibilityLabel={`${label}, ${value}`} accessibilityState={{ selected: n === open }} containerStyle={styles.grow} style={[styles.week, n === open && styles.open]}>
              {content}
            </Press>
          ) : (
            <View key={n} accessible accessibilityLabel={`${label}, ${value}`} style={styles.grow}>
              {content}
            </View>
          );
        })}
      </View>
    </>
  );
}

// `options`: how many there are to swap between
function PickRow({ draft, index, name, detail, options, swapLabel, onSwap }: { draft: Draft; index: number; name: string; detail: string; options: number; swapLabel: string; onSwap: () => void }) {
  const { picks, isDraft, isBusy, toggle } = draft;
  const isOn = !picks.off.includes(index);
  const isLocked = !isDraft || isBusy;
  const struck = !isOn && styles.struck;
  const state = { accessibilityRole: "checkbox" as const, accessibilityLabel: `${name}, ${detail}`, accessibilityState: { checked: isOn, disabled: isLocked } };
  const content = (
    <>
      <CheckMark isOn={isOn} />
      <View style={styles.grow}>
        <Txt variant="bodyStrong" color={isOn ? colors.text : colors.done} style={struck}>
          {name}
        </Txt>
        <Txt variant="secondary" color={isOn ? colors.secondary : colors.done} style={struck}>
          {detail}
        </Txt>
      </View>
    </>
  );
  return (
    <View style={styles.row}>
      {isLocked ? (
        // Not faded, because a saved plan is there to be read
        <View accessible {...state} style={[styles.grow, styles.pick]}>
          {content}
        </View>
      ) : (
        <Press {...state} onPress={() => toggle(index)} containerStyle={styles.grow} style={styles.pick}>
          {content}
        </Press>
      )}
      {isDraft && isOn && options > 1 && (
        <Press onPress={onSwap} disabled={isBusy} accessibilityLabel={`${swapLabel}: ${name}`} style={styles.swap}>
          <ArrowLeftRight size={18} color={colors.secondary} />
        </Press>
      )}
    </View>
  );
}

export function MadePlanCard(props: CardProps & { plan: NonNullable<ChangeView["plan"]> }) {
  const { change, chat, plan } = props;
  const { card } = plan;
  const draft = useDraft(props, plan.picks);
  const { picks } = draft;
  const [openWeek, setOpenWeek] = useState(0);
  const { title, shown, count, bars, groups, note } = viewPlan(card, picks, openWeek);
  const isWeek = card.kind === "week";

  function swap(i: number) {
    const { name, slots } = shown.find((item) => item.i === i)!;
    const next = ((picks.swaps[i] ?? 0) + 1) % slots.length;
    draft.choose(i, next);
    chat.say(`Zamienione: ${name}, ${shortDay(slots[next].date)}, ${hoursOf(slots[next])}`);
  }

  return (
    <DraftCard {...props} draft={draft} title={planTitle(card)} source={isWeek ? "calendar" : "sport"} count={count} added={countText(card, count)} note={note} link={change.card.type === "change" ? change.card.link : null} save={{ plan: picks }}>
      {isWeek ? (
        // The caption says that these are hours
        <Bars title={title} bars={bars.map((bar) => ({ ...bar, value: bar.value.replace(" h", "") }))} />
      ) : (
        <Bars title={title} bars={bars.map((bar, n) => ({ ...bar, label: `Tydz. ${n + 1}` }))} open={openWeek} onOpen={setOpenWeek} />
      )}
      {groups.map(({ title: day, items }) => (
        <View key={day}>
          <Txt variant="caption" color={colors.secondary} accessibilityRole="header" style={styles.group}>
            {day}
          </Txt>
          {items.map(({ i, name, detail, meta, slots }) => (
            <PickRow key={i} draft={draft} index={i} name={name} detail={[meta, detail].filter(Boolean).join(", ")} options={slots.length} swapLabel="Zamień" onSwap={() => swap(i)} />
          ))}
        </View>
      ))}
    </DraftCard>
  );
}

export function MenuChangeCard(props: CardProps & { menu: NonNullable<ChangeView["menu"]> }) {
  const { chat, clock, menu } = props;
  const { card } = menu;
  const { days } = card;
  const draft = useDraft(props, menu.picks);
  const { picks, isDraft } = draft;
  const { count, added, shown, highest, warnings, first } = viewMenu(card, picks, isDraft);

  function swap(i: number) {
    const next = ((picks.swaps[i] ?? 0) + 1) % days[i].variants.length;
    draft.choose(i, next);
    chat.say(`Zamienione: ${days[i].variants[next].dishes.at(-1)![0]}`);
  }

  return (
    <DraftCard {...props} draft={draft} title={menuTitle(days.map((day) => day.date))} source="food" count={count} added={added} note={`${MENU_NOTE} Asystent może się mylić, sprawdź składniki.`} warnings={warnings} link={menuLink(first, clock)} save={picks}>
      <Bars title="Kalorie względem zapotrzebowania" bars={shown.map(({ date, percent, isOn, kcal }) => ({ label: shortDay(date).split(" ")[0], value: percent, added: isOn ? kcal / highest : 0 }))} />
      {shown.map(({ i, date, training, detail, kcal, need, isRough, variants }) => (
        <PickRow key={date} draft={draft} index={i} name={`${shortDay(date)}, ${training ?? "bez treningu"}`} detail={`${isRough ? "ok. " : ""}${thousands(kcal)} z ${thousands(need)} kcal, ${detail.replace(" · ", ", ")}`} options={variants.length} swapLabel="Zamień kolację" onSwap={() => swap(i)} />
      ))}
    </DraftCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  off: { opacity: 0.6 },
  end: { height: 8 },
  caption: { paddingTop: 4, paddingHorizontal: 16, paddingBottom: 6 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 6, paddingTop: 4, paddingHorizontal: 16, paddingBottom: 12 },
  value: { textAlign: "center", fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  stack: { borderTopLeftRadius: 5, borderTopRightRadius: 5, overflow: "hidden" },
  narrow: { marginTop: 2, marginHorizontal: 14 },
  label: { textAlign: "center", paddingTop: 5 },
  week: { borderRadius: 14, paddingVertical: 6 },
  open: { backgroundColor: "#eef4ef" },
  group: { paddingTop: 10, paddingHorizontal: 16, paddingBottom: 2, fontFamily: fonts.semibold, fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", paddingRight: 6 },
  pick: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6, paddingLeft: 16, paddingRight: 4 },
  struck: { textDecorationLine: "line-through" },
  swap: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
