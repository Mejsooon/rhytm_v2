import { setStringAsync } from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import Copy from "lucide-react-native/icons/copy";
import PanelLeft from "lucide-react-native/icons/panel-left";
import Pencil from "lucide-react-native/icons/pencil";
import SquarePen from "lucide-react-native/icons/square-pen";
import X from "lucide-react-native/icons/x";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, type TextInputInstance, useWindowDimensions, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hasConsent, isOutdated } from "@/features/assistant/access";
import { NEW, NO_DRAFT } from "@/features/assistant/chat-core";
import { fromDay } from "@/features/assistant/chat-texts";
import { MAX_QUESTION_CHARS } from "@/features/assistant/instructions";
import { COST_LIMITS, limitReached } from "@/features/assistant/limits";
import { repeatsChange } from "@/features/assistant/repeats-change";
import { returnDayOf, returnText } from "@/features/assistant/returns/return-dates";
import { sourceLabel } from "@/features/assistant/sources";
import { type AskAbout, aboutSchema } from "@/features/assistant/store-question";
import type { PhoneAssistant } from "@/features/phone/contract";

import { AssistantFace } from "~/components/assistant-face";
import { Button } from "~/components/button";
import { MenuFrame, MenuRow } from "~/components/menu";
import { afterSheets } from "~/components/open-sheets";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { ToastBar, useToast } from "~/components/toast";
import { useNeedsInternet } from "~/data/network";
import { useScreen } from "~/data/screens";
import { useOpenTarget } from "~/screens/notifications/use-open-target";
import { useSheet } from "~/screens/settings/sheets";
import { bottomEdge, colors, fonts, GUTTER, topEdge } from "~/theme";

import { Bubble } from "./answer";
import { useChat } from "./chat";
import { type Chosen, ChosenLine, ConsentCard, EditingBar, Field, FootNote, LimitCard, Suggestion } from "./composer";
import { Conversation, type Held } from "./conversation";
import { FirstRun } from "./first-run";
import { Frame } from "./frame";
import { Conversations, lower } from "./list";
import { type AskKind, suggestionsOf } from "./places";
import { addSheet, deleteSheet, optionsSheet, returnSheet, sourcesSheet } from "./sheets";
import { useVoice } from "./voice";
import { VoiceBar, VoiceError } from "./voice-bar";

const MENU = { width: 276, height: 112, tall: 170 };

// kind, about: the thing on the screen the question is about. view: "list" for all conversations. conversation: one of them
type Params = { kind?: AskKind; about?: string; view?: "list"; conversation?: string };

export function AssistantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<Params>();
  const { data, loadedAt, hasFailed, refresh } = useScreen("assistant");
  const [isHalf, setHalf] = useState(!params.view && !params.conversation);
  const [isListOpen, setListOpen] = useState(params.view === "list");
  const [isReading, setReading] = useState(false);
  const needsConsent = data !== null && !hasConsent(data.access);
  const isAsking = needsConsent && !isReading;

  const goBack = useCallback(() => (router.canGoBack() ? router.back() : router.replace("/dzis")), [router]);
  const showFull = useCallback(() => setHalf(false), []);
  const isInList = isListOpen && !isAsking;
  const stepBack = useCallback(() => {
    if (isInList) setListOpen(false);
    return isInList;
  }, [isInList]);

  return (
    <Frame isHalf={isHalf && !isAsking} onFull={showFull} onClosed={goBack} onBack={stepBack}>
      {({ close, drag }) =>
        data ? (
          <Loaded key={isAsking ? "consent" : "chat"} data={data} loadedAt={loadedAt} refresh={refresh} params={params} isAsking={isAsking} isHalf={isHalf} isListOpen={isListOpen} onFull={showFull} onList={setListOpen} onReading={setReading} onClose={close} drag={drag} />
        ) : (
          <View style={[styles.waiting, { paddingTop: isHalf ? 20 : topEdge(insets.top) }]}>
            <View style={styles.right}>
              <RoundButtons actions={[{ Icon: X, label: "Zamknij asystenta", onPress: close }]} />
            </View>
            <View style={styles.message}>
              <AssistantFace width={60} />
              {loadedAt > 0 ? (
                <Txt color={colors.secondary} style={styles.center}>
                  Asystent nie jest jeszcze włączony na tym koncie.
                </Txt>
              ) : hasFailed ? (
                <>
                  <Txt color={colors.secondary} style={styles.center}>
                    Nie udało się wczytać asystenta. Sprawdź internet i spróbuj ponownie.
                  </Txt>
                  <Button label="Spróbuj ponownie" onPress={() => void refresh()} />
                </>
              ) : (
                <Txt color={colors.secondary}>Wczytuję…</Txt>
              )}
            </View>
          </View>
        )
      }
    </Frame>
  );
}

type LoadedProps = {
  data: PhoneAssistant;
  loadedAt: number;
  refresh: () => Promise<void>;
  params: Params;
  isAsking: boolean;
  isHalf: boolean;
  isListOpen: boolean;
  onFull: () => void;
  onList: (isOpen: boolean) => void;
  onReading: (isReading: boolean) => void;
  onClose: () => void;
  drag: (handle: React.ReactElement) => React.ReactNode;
};

// The address can also come from outside the app
function readAbout(text: string | undefined): AskAbout | null {
  try {
    return text ? aboutSchema.parse(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const [show, hide] = Platform.OS === "ios" ? (["keyboardWillShow", "keyboardWillHide"] as const) : (["keyboardDidShow", "keyboardDidHide"] as const);
    const subscriptions = [Keyboard.addListener(show, (event) => setHeight(event.endCoordinates.height)), Keyboard.addListener(hide, () => setHeight(0))];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return height;
}

function Loaded({ data, loadedAt, refresh, params, isAsking, isHalf, isListOpen, onFull, onList, onReading, onClose, drag }: LoadedProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const toast = useToast();
  const openTarget = useOpenTarget();
  const { chat, state, view } = useChat(data, loadedAt, refresh);
  const { show, close: closeSheet, sheet } = useSheet();
  const field = useRef<TextInputInstance>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [footHeight, setFootHeight] = useState(110);
  const keyboard = useKeyboardHeight();
  const { height: lift } = useReanimatedKeyboardAnimation();
  const needsInternet = useNeedsInternet();
  const voice = useVoice({ onText: chat.addVoice, resetKey: view });

  const { access, clock, hasHealth } = data;
  const { openId, running, entries, usage } = state;
  const consented = hasConsent(access);
  const conversation = state.conversations[openId ?? NEW] ?? null;
  const draft = state.drafts[openId ?? NEW] ?? NO_DRAFT;
  const messages = conversation?.messages ?? [];
  const limited = limitReached(access.plan, usage);
  const isAnswering = running !== null && running.conversationId === openId;
  const canAsk = running === null && limited === null;
  const isRecording = voice.state !== "idle" && voice.state !== "failed";
  const canRead = isOutdated(access) || entries.length > 0;
  const isFailed = openId !== null && !conversation && state.failedLoads[openId] === true;

  // An answer that is being written comes before a new question, and so does a text that was not sent. A question about
  // another thing than the day only waits for the answer.
  const [isReturn] = useState(() => running !== null || ((!params.about || params.kind === "today") && openId !== null && draft.text.trim() !== ""));
  const [about, setAbout] = useState(() => (isReturn ? null : readAbout(params.about)));

  // What it was opened for, once
  const isStarted = useRef(false);
  useEffect(() => {
    if (isStarted.current || isAsking) return;
    isStarted.current = true;
    if (params.conversation) chat.show(params.conversation);
    else if (params.view === "list") return;
    else if (isReturn) {
      if (running) chat.show(running.conversationId);
      onFull();
    } else chat.openNew();
  }, [chat, params, isAsking, isReturn, running, onFull]);

  useEffect(() => {
    if (state.announcement) AccessibilityInfo.announceForAccessibility(state.announcement);
  }, [state.announcement]);

  // Out of the assistant first, because another screen would open under it
  const leave = (url: string) => {
    if (router.canDismiss()) router.dismissAll();
    openTarget({ url });
  };
  const openSettings = () => {
    closeSheet();
    afterSheets(() => leave("/ustawienia/asystent"), 1);
  };
  const copy = (text: string) => void setStringAsync(text).then(() => toast("Skopiowano"), () => toast("Nie udało się skopiować."));
  // The server takes a place only with the first question
  const place = openId || conversation ? null : about;
  const send = (suggestion?: string) => {
    onFull();
    Keyboard.dismiss();
    voice.cancel();
    // Kept until the question is stored, because it may have to be sent again
    chat.send(suggestion, place ?? undefined);
  };
  const startNew = () => {
    chat.openNew();
    setAbout(null);
    onList(false);
  };

  if (isAsking) {
    return (
      <>
        <FirstRun
          data={data}
          isRenewed={isOutdated(access)}
          canRead={canRead}
          onSheet={show}
          onStarted={refresh}
          onLater={() => {
            if (!canRead) return onClose();
            onReading(true);
            onFull();
            onList(!params.conversation);
          }}
        />
        <ToastBar style={{ bottom: bottomEdge(insets.bottom) + 116 }} />
        {sheet}
      </>
    );
  }

  const chosen = (conversation?.sources ?? state.newSources).filter((source) => access.sources.includes(source));
  const items: Chosen[] = [
    ...(place ? [{ key: "about", label: place.label, onRemove: () => setAbout(null) }] : []),
    ...chosen.map((source) => ({ key: source, label: sourceLabel(source, clock.today), onRemove: () => void chat.setSources(chosen.filter((other) => other !== source)) })),
  ];
  const editedAt = messages.findIndex(({ id }) => id === draft.editing);
  const suggestions = !consented || running || limited || draft.text ? [] : suggestionsOf(place ? params.kind : undefined, access.sources);
  const returnsOn = conversation && returnDayOf(conversation.returns, clock.today);
  const top = topEdge(insets.top);
  const showOptions = () =>
    show(
      optionsSheet({
        title: conversation?.title ?? "",
        returnsOn: access.returnsOn ? (returnsOn ?? "never") : null,
        onReturn: () => show(returnSheet({ today: clock.today, returnsOn, onPick: (date) => { closeSheet(); void chat.setReturn(date); }, onDrop: () => { closeSheet(); void chat.dropReturn(); } })),
        onSettings: openSettings,
        onDelete: () =>
          show(
            deleteSheet(() => {
              closeSheet();
              setAbout(null);
              if (openId) void chat.remove(openId);
            }),
          ),
      }),
    );
  const edit = (id: string) => {
    voice.cancel();
    chat.edit(id);
    field.current?.focus();
  };

  return (
    <>
      {isHalf ? (
        <>
          {drag(
            <View>
              <View style={styles.grabArea}>
                <View style={styles.grabber} />
              </View>
              <View style={styles.halfHead}>
                <Txt variant="sheetTitle" accessibilityRole="header" style={styles.grow}>
                  Zapytaj asystenta
                </Txt>
                <Press onPress={onClose} accessibilityLabel="Zamknij" style={styles.close}>
                  <X size={20} color={colors.closeIcon} />
                </Press>
              </View>
            </View>,
          )}
          <View style={styles.halfSuggestions}>
            {suggestions.map((text) => (
              <Suggestion key={text} text={text} onPress={() => send(text)} />
            ))}
          </View>
        </>
      ) : conversation ? (
        <Conversation
          key={view}
          conversation={conversation}
          chat={chat}
          clock={clock}
          consented={consented}
          canAsk={canAsk}
          canReturn={access.returnsOn}
          editing={draft.editing}
          top={top + 60}
          bottom={footHeight + keyboard + 8}
          height={height}
          onHold={(next) => {
            if (running) return;
            Keyboard.dismiss();
            setHeld(next);
          }}
          onSources={(message) => show(sourcesSheet(message))}
          onCopy={copy}
          onLink={leave}
        />
      ) : openId ? (
        <View style={[styles.message, { paddingTop: top + 110 }]}>
          <Txt color={colors.secondary} accessibilityLiveRegion="polite">
            {isFailed ? "Nie udało się wczytać rozmowy." : "Wczytuję rozmowę…"}
          </Txt>
          {isFailed && <Button kind="quiet" isGray label="Spróbuj ponownie" onPress={chat.reload} />}
        </View>
      ) : (
        <View style={[styles.fresh, { paddingTop: top + 94 }]}>
          <AssistantFace width={70} />
          <Txt variant="screenTitle" accessibilityRole="header" style={styles.freshTitle}>
            O czym chcesz pomyśleć?
          </Txt>
          {suggestions.length > 0 && keyboard === 0 && (
            <>
              <Txt color={colors.secondary} style={styles.freshLead}>
                Dane do pytania dobiera asystent, tylko z tego, na co pozwalasz.
              </Txt>
              <View style={styles.suggestions}>
                {suggestions.map((text) => (
                  <Suggestion key={text} text={text} onPress={() => send(text)} />
                ))}
              </View>
            </>
          )}
        </View>
      )}

      {!isHalf && (
        <>
          <LinearGradient pointerEvents="none" colors={[colors.background, colors.background, "rgba(244,244,243,0)"]} locations={[0, 0.84, 1]} style={[styles.edge, { height: top + 67 }]} />
          <View style={[styles.header, { top }]} pointerEvents="box-none">
            <RoundButtons actions={[{ Icon: PanelLeft, label: "Rozmowy", onPress: () => onList(true) }]} />
            {conversation && openId ? (
              <Press onPress={showOptions} accessibilityLabel={`Opcje rozmowy: ${conversation.title}`} containerStyle={styles.grow} style={styles.titleButton}>
                <Txt variant="bodyStrong" numberOfLines={1}>
                  {conversation.title}
                </Txt>
                {returnsOn && (
                  <Txt variant="caption" color={colors.link} numberOfLines={1} style={styles.medium}>
                    {lower(returnText(returnsOn))}
                  </Txt>
                )}
              </Press>
            ) : (
              <View style={styles.grow} />
            )}
            <RoundButtons
              actions={[
                { Icon: SquarePen, label: "Nowa rozmowa", onPress: startNew },
                { Icon: X, label: "Zamknij asystenta", onPress: onClose },
              ]}
            />
          </View>
        </>
      )}

      <Foot lift={lift} isRaised={keyboard > 0} isPlain={isHalf} bottom={bottomEdge(insets.bottom)} onHeight={setFootHeight}>
        {!consented ? (
          <ConsentCard text={isOutdated(access) ? "Zgoda ma nową treść. Żeby pytać dalej, wybierz jeszcze raz, co asystent może czytać." : "Żeby pytać dalej, wybierz, co asystent może czytać."} onPick={() => onReading(false)} />
        ) : limited && !isRecording ? (
          <LimitCard
            title={limited === "cost" ? "Limit zużycia na ten miesiąc wykorzystany" : "Limit pytań na ten miesiąc wykorzystany"}
            text={`Kolejne${limited === "cost" ? " pytania" : ""} ${fromDay(usage.resetsOn)}. Rozmowy możesz dalej czytać.`}
            onPlans={(limited === "cost" ? COST_LIMITS[access.plan] < COST_LIMITS.ultra : access.plan !== "ultra") ? () => toast("Porównanie planów: jeszcze nie działa w tej wersji aplikacji.") : null}
          />
        ) : (
          <>
            {items.length > 0 && <ChosenLine items={items} />}
            {editedAt >= 0 && <EditingBar hasLater={messages.slice(editedAt + 1).some(({ role }) => role === "user")} onCancel={() => { chat.cancelEdit(); Keyboard.dismiss(); }} />}
            <VoiceError voice={voice} disabled={!canAsk} />
            {isRecording ? (
              <VoiceBar voice={voice} />
            ) : (
              <Field
                value={draft.text}
                placeholder={conversation ? "Odpowiedz albo dopytaj" : "Zapytaj albo poproś o zmianę"}
                isAnswering={isAnswering}
                canSend={draft.text.trim().length > 0 && draft.text.trim().length <= MAX_QUESTION_CHARS && running === null && (openId === null || conversation !== null)}
                field={field}
                onChange={chat.setDraft}
                onFocus={onFull}
                onAdd={() => {
                  Keyboard.dismiss();
                  show(addSheet({ access, hasHealth, usage, chosen, onChange: (next) => void chat.setSources(next), onSettings: openSettings, onClose: closeSheet, onPlan: canAsk ? (text, sources) => { closeSheet(); setAbout(null); onFull(); chat.startPlan(text, sources); } : null }));
                }}
                onSend={() => send()}
                onRecord={
                  data.voiceOn
                    ? needsInternet(() => {
                        if (voice.usedUp) return toast(voice.usedUp);
                        onFull();
                        Keyboard.dismiss();
                        voice.start();
                      })
                    : null
                }
                onStop={chat.stop}
              />
            )}
            <FootNote isRecording={isRecording} />
          </>
        )}
      </Foot>

      {isListOpen && (
        <Conversations
          entries={entries}
          clock={clock}
          onOpen={(id) => {
            chat.open(id);
            onList(false);
          }}
          onNew={startNew}
          onBack={() => onList(false)}
        />
      )}
      {held && (
        <HeldMenu
          held={held}
          screen={height}
          refusal={!consented ? "Najpierw wybierz, co asystent może czytać." : limited ? "Limit pytań jest wykorzystany." : repeatsChange(messages.slice(held.index), conversation?.changes) ? "Pod tą wiadomością jest zmiana w planie. Napisz nową." : null}
          onEdit={() => edit(held.message.id)}
          onCopy={() => copy(held.message.text)}
          onClose={() => setHeld(null)}
        />
      )}
      <ToastBar style={{ bottom: footHeight + keyboard + 8 }} />
      {sheet}
    </>
  );
}

type Lift = ReturnType<typeof useReanimatedKeyboardAnimation>["height"];
// Stands on the keyboard. `isPlain`: in the half, where nothing scrolls under it.
function Foot({ lift, isRaised, isPlain, bottom, onHeight, children }: { lift: Lift; isRaised: boolean; isPlain: boolean; bottom: number; onHeight: (height: number) => void; children: React.ReactNode }) {
  const raised = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  return (
    <Animated.View style={[styles.foot, raised]} pointerEvents="box-none" onLayout={(e) => onHeight(Math.round(e.nativeEvent.layout.height))}>
      <LinearGradient pointerEvents="none" colors={isPlain ? ["transparent", "transparent"] : ["rgba(244,244,243,0)", colors.background]} locations={[0, 0.3]} style={StyleSheet.absoluteFill} />
      <View style={{ paddingTop: isPlain ? 0 : 26, paddingBottom: isRaised ? 10 : bottom + 2 }}>{children}</View>
    </Animated.View>
  );
}

function HeldMenu({ held: { message, box }, screen, refusal, onEdit, onCopy, onClose }: { held: Held; screen: number; refusal: string | null; onEdit: () => void; onCopy: () => void; onClose: () => void }) {
  const room = refusal ? MENU.tall : MENU.height;
  const isBelow = box.y + box.height + 8 + room < screen - 40;
  const act = (what: () => void) => () => {
    onClose();
    what();
  };
  return (
    <>
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      <View pointerEvents="none" style={[styles.copy, { top: box.y, left: box.x, width: box.width }]}>
        <Bubble text={message.text} />
      </View>
      <MenuFrame label="Wiadomość" width={MENU.width} place={{ top: isBelow ? box.y + box.height + 8 : Math.max(60, Math.min(box.y - 8, screen - 40) - room), right: GUTTER }} onClose={onClose}>
        {refusal ? (
          <View accessible accessibilityRole="menuitem" accessibilityState={{ disabled: true }} style={styles.refused}>
            <View style={styles.grow}>
              <Txt color="#6b6b73">Popraw</Txt>
              <Txt variant="secondary" color="#6b6b73">
                {refusal}
              </Txt>
            </View>
            <Pencil size={20} color="#6b6b73" />
          </View>
        ) : (
          <MenuRow label="Popraw" Icon={Pencil} onPress={act(onEdit)} />
        )}
        <MenuRow label="Kopiuj" Icon={Copy} onPress={act(onCopy)} />
      </MenuFrame>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  center: { textAlign: "center" },
  waiting: { paddingHorizontal: GUTTER },
  right: { alignItems: "flex-end" },
  message: { alignItems: "center", gap: 16, paddingTop: 30, paddingHorizontal: 32 },
  grabArea: { height: 22, alignItems: "center", justifyContent: "center" },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.grabber },
  halfHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 2, paddingRight: 12, paddingBottom: 10, paddingLeft: 20 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.close, alignItems: "center", justifyContent: "center" },
  halfSuggestions: { gap: 8, paddingHorizontal: 12 },
  fresh: { alignItems: "center", paddingHorizontal: GUTTER },
  freshTitle: { fontSize: 26, lineHeight: 32, letterSpacing: -0.68, textAlign: "center", paddingTop: 22 },
  freshLead: { textAlign: "center", maxWidth: 290, paddingTop: 6 },
  suggestions: { alignSelf: "stretch", gap: 14, paddingTop: 24 },
  edge: { position: "absolute", top: 0, left: 0, right: 0 },
  header: { position: "absolute", left: GUTTER, right: GUTTER, height: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  titleButton: { height: 44, alignItems: "center", justifyContent: "center" },
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 12 },
  dim: { backgroundColor: "rgba(24,24,27,0.22)" },
  copy: { position: "absolute" },
  refused: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 18 },
});
