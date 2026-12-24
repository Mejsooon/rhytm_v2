import CheckCheck from "lucide-react-native/icons/check-check";
import Settings from "lucide-react-native/icons/settings";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { TodayBlock } from "@/features/today/status-model";
import { localClock } from "@/features/travel/model";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Segments } from "~/components/choices";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useEntries } from "~/data/changes";
import { useScreen } from "~/data/screens";
import { SAVE_ERROR } from "~/data/use-send";
import { type Calendar, type LoadedCalendar, readCalendar } from "~/screens/calendar/model";
import { withChanges } from "~/screens/today/day";
import { useBlockActions } from "~/screens/today/use-block-actions";
import { colors, fonts } from "~/theme";
import { useNow } from "~/utils/use-now";

import { kindLook } from "./look";
import { MissedSheet } from "./missed-sheet";
import { groupsOf, type NotificationRow, rangeOf, rowsOf, targetOf, whenText } from "./model";

type Loaded = { data: LoadedCalendar; calendar: Calendar; refresh: () => Promise<void> };

const calendarAt = (day: string) => ({ pathname: "/kalendarz", params: { data: day, link: String(Date.now()) } }) as const;

export function NotificationsScreen() {
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  const { data: inbox, hasFailed, refresh } = useScreen("notifications");
  const today = localClock(inbox?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, now).today;
  // The same data and queue as in the calendar: an answer given there is known here, and the other way round
  const { data: loaded, loadedAt, refresh: refreshCalendar } = useScreen("calendar", rangeOf(today));
  const entries = useEntries();
  const blocks = useMemo<Loaded | null>(() => {
    if (!loaded) return null;
    const data = withChanges(loaded, entries.values(), loadedAt);
    return { data, calendar: readCalendar(data, now), refresh: refreshCalendar };
  }, [loaded, loadedAt, entries, now, refreshCalendar]);

  const [tab, setTab] = useState<"all" | "new">("all");
  const [readHere, setReadHere] = useState<ReadonlySet<string>>(new Set());
  const [missed, setMissed] = useState<{ id: number; block: TodayBlock; onSaved: () => void } | null>(null);
  const [isOpen, setOpen] = useState(false);

  const items = inbox
    ? rowsOf(inbox.items, blocks && { blocks: blocks.calendar.blocks, occurrences: blocks.data.occurrences }, ({ id, isRead }) => isRead || readHere.has(id), today, inbox.clock)
    : [];
  const unread = items.filter(({ isNew }) => isNew);
  const shown = tab === "all" ? items : unread;
  const notYet = (what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);
  const openSettings = () => notYet("Ustawienia powiadomień");

  async function markRead(ids: string[]): Promise<boolean> {
    const added = ids.filter((id) => !readHere.has(id));
    setReadHere((read) => new Set([...read, ...ids]));
    const answer = await run("markNotificationsRead", ids);
    if (answer.ok && "result" in answer && answer.result.ok) {
      // The saved copy too, for the next time
      void refresh();
      return true;
    }
    setReadHere((read) => new Set([...read].filter((id) => !added.includes(id))));
    return false;
  }
  const markOne = ({ id, isNew }: NotificationRow) => isNew && void markRead([id]);
  const markAll = async () => toast((await markRead(unread.map(({ id }) => id))) ? "Wszystkie przeczytane" : SAVE_ERROR);

  function open(item: NotificationRow) {
    markOne(item);
    const target = targetOf(item, item.block);
    if ("later" in target) return notYet(target.later);
    if ("day" in target) return router.navigate(calendarAt(target.day));
    if ("habitId" in target) return router.navigate({ pathname: "/nawyki/[id]", params: { id: target.habitId } });
    router.dismissTo(target.path);
  }

  return (
    <Place
      title="Powiadomienia"
      left={<BackPill label="Dziś" accessibilityLabel="Wróć do Dziś" onPress={() => router.dismissTo("/dzis")} />}
      right={
        <RoundButtons
          actions={[...(unread.length > 0 ? [{ Icon: CheckCheck, label: "Oznacz wszystkie jako przeczytane", onPress: () => void markAll() }] : []), { Icon: Settings, label: "Ustawienia powiadomień", onPress: openSettings }]}
        />
      }
    >
      {inbox ? (
        items.length === 0 ? (
          <Notice title="Nie masz jeszcze powiadomień" text="Przyjdą, gdy zaplanujesz blok, nawyk z godziną albo dodasz subskrypcję.">
            <Button label="Wybierz, o czym przypominać" kind="quiet" onPress={openSettings} />
          </Notice>
        ) : (
          <>
            <View style={styles.tabs}>
              <Segments
                label="Które powiadomienia"
                options={[
                  { value: "all", label: "Wszystkie" },
                  { value: "new", label: `Nieprzeczytane${unread.length ? ` (${unread.length})` : ""}` },
                ]}
                value={tab}
                onChange={setTab}
              />
            </View>
            {groupsOf(shown, inbox.timezone, today).map((group) => (
              <View key={group.name} style={styles.group}>
                <Txt accessibilityRole="header" style={styles.groupName}>
                  {group.name}
                </Txt>
                <CardList inset={66}>
                  {group.items.map((item) => {
                    const { title, text, block, isNew } = item;
                    const when = whenText(item.createdAt, inbox, today);
                    return (
                      <View key={item.id}>
                        <Press accessibilityLabel={`${title}, ${text}, ${when}${isNew ? ", nieprzeczytane" : ""}`} onPress={() => open(item)} style={styles.row}>
                          <KindTile kind={item.kind} />
                          <View style={styles.grow}>
                            <Txt style={[styles.title, isNew && styles.new]}>{title}</Txt>
                            <Txt variant="secondary" color={colors.secondary} style={styles.text}>
                              {text}
                            </Txt>
                          </View>
                          <View style={styles.when}>
                            {isNew && <View style={styles.dot} />}
                            <Txt variant="secondary" color={colors.secondary}>
                              {when}
                            </Txt>
                          </View>
                        </Press>
                        {item.isAsking && blocks && block && (
                          <Answers
                            {...blocks}
                            block={block}
                            onDone={() => markOne(item)}
                            onMissed={() => {
                              setMissed((last) => ({ id: (last?.id ?? 0) + 1, block, onSaved: () => markOne(item) }));
                              setOpen(true);
                            }}
                          />
                        )}
                      </View>
                    );
                  })}
                </CardList>
              </View>
            ))}
            {shown.length === 0 ? (
              <Notice title="Wszystko przeczytane" text="Nowe powiadomienia pojawią się tutaj." />
            ) : (
              tab === "all" && (
                <Txt variant="secondary" color={colors.secondary} style={styles.footer}>
                  Starsze niż 30 dni znikają same.
                </Txt>
              )
            )}
          </>
        )
      ) : hasFailed ? (
        <Notice title="Nie udało się wczytać powiadomień" text="Sprawdź internet. Przypomnienia na ekranie blokady działają dalej.">
          <Button label="Spróbuj ponownie" onPress={() => void refresh()} />
        </Notice>
      ) : (
        <Txt color={colors.secondary} style={styles.loading}>
          Wczytuję…
        </Txt>
      )}
      {missed && blocks && <MissedSheet key={missed.id} {...blocks} block={missed.block} isOpen={isOpen} onClose={() => setOpen(false)} onSaved={missed.onSaved} />}
    </Place>
  );
}

function KindTile({ kind }: { kind: string }) {
  const { Icon, background, color } = kindLook(kind);
  return (
    <View style={[styles.tile, { backgroundColor: background }]}>
      <Icon size={19} color={color} />
    </View>
  );
}

const nothing = () => {};

function Answers({ data, calendar, refresh, block, onDone, onMissed }: Loaded & { block: TodayBlock; onDone: () => void; onMissed: () => void }) {
  const actions = useBlockActions(data, calendar, refresh, nothing);
  return (
    <View style={styles.answers}>
      <Press accessibilityLabel={`Niezrobiony: ${block.title}`} onPress={onMissed} containerStyle={styles.grow} style={styles.answer}>
        <Txt style={styles.answerText}>Niezrobiony</Txt>
      </Press>
      <Press
        accessibilityLabel={`Zrobiony: ${block.title}`}
        onPress={() => {
          actions.markDone(block);
          onDone();
        }}
        containerStyle={styles.grow}
        style={[styles.answer, styles.yes]}
      >
        <Txt color={colors.greenDark} style={styles.answerText}>
          Zrobiony
        </Txt>
      </Press>
    </View>
  );
}

function Notice({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <Card style={styles.notice}>
      <Txt accessibilityRole="header" style={styles.noticeTitle}>
        {title}
      </Txt>
      <Txt color={colors.secondary} style={styles.noticeText}>
        {text}
      </Txt>
      {children && <View style={styles.noticeButton}>{children}</View>}
    </Card>
  );
}

const styles = StyleSheet.create({
  tabs: { paddingBottom: 20 },
  group: { marginBottom: 24 },
  groupName: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 26, letterSpacing: -0.34, paddingHorizontal: 4, paddingBottom: 10 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 64, paddingTop: 13, paddingHorizontal: 16, paddingBottom: 12 },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  grow: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.medium, lineHeight: 21 },
  new: { fontFamily: fonts.semibold },
  text: { paddingTop: 1 },
  when: { flexDirection: "row", alignItems: "center", gap: 7, height: 21 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#d0541f" },
  answers: { flexDirection: "row", gap: 8, paddingLeft: 66, paddingRight: 16, paddingBottom: 14 },
  answer: { minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#eeeeed" },
  yes: { backgroundColor: "#e2ede4" },
  answerText: { fontFamily: fonts.semibold, fontSize: 15 },
  footer: { paddingHorizontal: 16, marginTop: -10 },
  loading: { paddingHorizontal: 4 },
  notice: { borderRadius: 28, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16 },
  noticeTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.48 },
  noticeText: { paddingTop: 4 },
  noticeButton: { paddingTop: 16 },
});
