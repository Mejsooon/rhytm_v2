import type { LucideIcon } from "lucide-react-native";
import BedDouble from "lucide-react-native/icons/bed-double";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Luggage from "lucide-react-native/icons/luggage";
import Package from "lucide-react-native/icons/package";
import Plane from "lucide-react-native/icons/plane";
import Ticket from "lucide-react-native/icons/ticket";
import TrainFront from "lucide-react-native/icons/train-front";
import Wallet from "lucide-react-native/icons/wallet";
import { useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { BookingKind, TripSummary } from "@/features/travel/model";

import { CardList } from "~/components/card";
import { Chip, Chips, TimeWheel } from "~/components/choices";
import { Expandable } from "~/components/form-rows";
import { ModulePage } from "~/components/module-page";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { Go, LinkText } from "~/screens/learn/look";
import { MonthPicker } from "~/screens/calendar/month-picker";
import { dayName } from "~/screens/money/model";
import { capital, clockText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { type Leg, type Live, type LiveRow, MODULE, type Todo, type TodoIcon, type TripRow } from "./model";
import { useTravel } from "./provider";

export const HOME = { label: "Podróże", path: MODULE } as const;
export const tripPath = (id: string) => ({ pathname: `${MODULE}/wyjazd/[id]`, params: { id } }) as const;

const Tile = ({ Icon, background, color }: { Icon: LucideIcon; background: string; color: string }) => (
  <View style={[styles.tile, { backgroundColor: background }]}>
    <Icon size={20} color={color} />
  </View>
);
const KIND_LOOK: Record<BookingKind, ComponentProps<typeof Tile>> = {
  flight: { Icon: Plane, background: "#e2e8f7", color: "#2b437f" },
  stay: { Icon: BedDouble, background: "#e4efe6", color: "#2f5239" },
  ticket: { Icon: Ticket, background: "#fbe9df", color: "#8a3f16" },
  other: { Icon: Package, background: "#ececeb", color: "#3f3f46" },
};
export const KindTile = ({ kind }: { kind: BookingKind }) => <Tile {...KIND_LOOK[kind]} />;
export function TripTile({ trip: { trip, mode, state } }: { trip: TripSummary }) {
  const isPast = state === "past";
  return <Tile Icon={mode === "lot" ? Plane : TrainFront} background={isPast ? `${trip.color}1f` : trip.color} color={isPast ? trip.color : "#ffffff"} />;
}

const TODO_ICON: Record<TodoIcon, LucideIcon> = { pay: Wallet, bed: BedDouble, days: CalendarDays, pack: Luggage };
export function TodoRows({ items, onMore }: { items: Todo[]; onMore?: { label: string; onPress: () => void } }) {
  const { openPay, openBooking } = useTravel();
  const router = useRouter();
  const open = ({ trip, target }: Todo) => {
    if (target.kind === "pay") return openPay(trip, target.booking);
    if (target.kind === "booking") return openBooking(trip, null, trip.mode === "lot" ? "flight" : "stay");
    const { id } = trip.trip;
    if (target.kind === "day") router.push({ pathname: `${MODULE}/plan/[id]`, params: { id, day: String(target.day) } });
    else router.push({ pathname: `${MODULE}/pakowanie/[id]`, params: { id } });
  };
  return (
    <CardList inset={66}>
      {[
        ...items.map((item) => (
          <Press key={item.key} accessibilityLabel={[item.title, item.detail, item.value].filter(Boolean).join(", ")} onPress={() => open(item)} style={styles.row}>
            <Tile Icon={TODO_ICON[item.icon]} background="#ececeb" color="#3f3f46" />
            <View style={styles.grow}>
              <Txt variant="bodyStrong">{item.title}</Txt>
              <Txt variant="secondary" color={item.isUrgent ? colors.danger : colors.secondary}>
                {item.detail}
              </Txt>
            </View>
            {item.value !== "" && <Amount>{item.value}</Amount>}
            <Go />
          </Press>
        )),
        ...(onMore ? [<MoreRow key="more" {...onMore} />] : []),
      ]}
    </CardList>
  );
}
export const MoreRow = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.more}>
    <Txt color={colors.link} style={styles.medium}>
      {label}
    </Txt>
  </Press>
);
export const Amount = ({ children, color = colors.text }: { children: string; color?: string }) => (
  <Txt color={color} style={styles.amount}>
    {children}
  </Txt>
);

export function TripRows({ rows }: { rows: TripRow[] }) {
  const router = useRouter();
  return (
    <CardList inset={66}>
      {rows.map(({ trip, detail, value, about }) => (
        <Press key={trip.trip.id} accessibilityLabel={about} onPress={() => router.push(tripPath(trip.trip.id))} style={styles.row}>
          <TripTile trip={trip} />
          <View style={styles.grow}>
            <Txt variant="bodyStrong">{trip.trip.title}</Txt>
            <Txt variant="secondary" color={colors.secondary}>
              {detail}
            </Txt>
          </View>
          <Txt variant="secondary" color={colors.secondary}>
            {value}
          </Txt>
          <Go />
        </Press>
      ))}
    </CardList>
  );
}

// What is planned for today, with the current hour marked
export function LiveRows({ live }: { live: Live }) {
  const { openPoint } = useTravel();
  const router = useRouter();
  const open = ({ point, bookingId }: LiveRow) => {
    if (point) openPoint(live.trip, point, live.day);
    else if (bookingId) router.push({ pathname: `${MODULE}/rezerwacja/[id]`, params: { id: bookingId } });
  };
  if (!live.rows.length)
    return (
      <Txt color={colors.secondary} style={styles.nothing}>
        Na dziś nic nie ma w planie.
      </Txt>
    );
  return live.rows.map((row, i) => (
    <View key={row.key}>
      {i > 0 && <View style={styles.liveLine} />}
      <Press accessibilityLabel={[row.time, row.title, row.detail].filter(Boolean).join(", ")} onPress={() => open(row)} style={styles.live}>
        <View style={[styles.dot, row.state === "past" && styles.dotPast, row.state === "now" && styles.dotNow]} />
        <Txt color={colors.secondary} style={styles.time}>
          {row.time}
        </Txt>
        <View style={styles.grow}>
          <Txt color={row.state === "past" ? colors.secondary : colors.text} style={styles.medium}>
            {row.title}
          </Txt>
          {row.detail !== "" && (
            <Txt variant="secondary" color={row.state === "now" ? colors.now : colors.secondary} style={row.state === "now" && styles.strong}>
              {row.detail}
            </Txt>
          )}
        </View>
      </Press>
    </View>
  ));
}

// "06:35 – – ✈ – – 10:20"
export const LegView = ({ leg }: { leg: Leg }) => (
  <View accessible accessibilityLabel={`${leg.day}, ${leg.about}`}>
    <Txt variant="secondary" color={colors.secondary}>
      {leg.day}
    </Txt>
    <View style={styles.leg}>
      <View style={styles.shrink}>
        <Txt style={styles.hour}>{leg.start}</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {leg.from}
        </Txt>
      </View>
      <View style={styles.path}>
        <View style={styles.dashes} />
        <View style={styles.plane}>
          <Plane size={18} color={colors.text} />
        </View>
      </View>
      <View style={[styles.shrink, styles.end]}>
        <Txt style={styles.hour}>{leg.end}</Txt>
        <Txt variant="secondary" color={colors.secondary}>
          {leg.to}
        </Txt>
      </View>
    </View>
  </View>
);

// The name of the trip stands above every page of its own
export function TripPage({ id, title, lead, children, ...page }: { id: string; title: string; lead: (trip: TripSummary) => string; children: (trip: TripSummary) => React.ReactNode } & Pick<ComponentProps<typeof ModulePage>, "add" | "onEdit" | "editLabel" | "isHeld">) {
  const trip = useTravel().tripOf(id);
  if (!trip) return <Missing />;
  return (
    <ModulePage title={title} lead={lead(trip)} back={{ label: trip.trip.title, path: tripPath(id) }} {...page}>
      {children(trip)}
    </ModulePage>
  );
}
export const Missing = ({ what = "Tego wyjazdu już nie ma." }: { what?: string }) => (
  <ModulePage title="Podróże" back={HOME}>
    <Txt color={colors.secondary}>{what}</Txt>
  </ModulePage>
);

export const Line = ({ children, color = colors.secondary }: { children: string; color?: string }) => (
  <Txt variant="secondary" color={color} accessibilityLiveRegion="polite" style={styles.line}>
    {children}
  </Txt>
);

type RowProps = { label: string; isOpen: boolean; onToggle: () => void };
export function DayRow({ value, from, to, onChange, ...row }: RowProps & { value: IsoDate | null; from?: IsoDate; to?: IsoDate; onChange: (day: IsoDate) => void }) {
  const { today, weekStart } = useTravel().data;
  return (
    <Expandable {...row} value={value ? capital(dayName(value, today)) : "Wybierz"}>
      <MonthPicker value={value ?? (from && from > today ? from : null)} today={today} weekStart={weekStart} from={from} to={to} onChange={onChange} />
    </Expandable>
  );
}
// Opening an empty one already sets an hour, so the wheel shows what will be saved
export function HourRow({ value, first, hasEnd, disabled, onToggle, onChange, ...row }: RowProps & { value: number | null; first: number; hasEnd?: boolean; disabled?: boolean; onChange: (min: number | null) => void }) {
  const { clock } = useTravel().data;
  const toggle = () => {
    if (disabled) return;
    if (!row.isOpen && value === null) onChange(first);
    onToggle();
  };
  return (
    <View style={disabled && styles.faded}>
      <Expandable {...row} value={value === null ? "Wybierz" : clockText(value, clock)} onToggle={toggle}>
        <TimeWheel hasEnd={hasEnd} value={value ?? first} onChange={onChange} />
        <View style={styles.clear}>
          <LinkText
            label="Bez godziny"
            onPress={() => {
              onChange(null);
              onToggle();
            }}
          />
        </View>
      </Expandable>
    </View>
  );
}
export function Accounts({ value, label = "Konto", onChange }: { value: string; label?: string; onChange: (id: string) => void }) {
  const { accounts } = useTravel().data;
  return (
    accounts.length > 0 && (
      <Chips label={label}>
        {accounts.map(({ id, name }) => (
          <Chip key={id} role="radio" isWhite label={name} isOn={id === value} onPress={() => onChange(id)} />
        ))}
      </Chips>
    )
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  end: { alignItems: "flex-end" },
  strong: { fontFamily: fonts.semibold },
  medium: { fontFamily: fonts.medium },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  more: { minHeight: 52, paddingHorizontal: 16, justifyContent: "center" },
  amount: { fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  nothing: { paddingHorizontal: 16, paddingBottom: 8 },
  live: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  liveLine: { position: "absolute", top: 0, left: 84, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: "#c4c4c8", backgroundColor: colors.card },
  dotPast: { borderColor: colors.green, backgroundColor: colors.green },
  dotNow: { borderColor: colors.now, backgroundColor: colors.now, boxShadow: "0 0 0 4px #fbe9df" },
  time: { minWidth: 44, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  leg: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8 },
  hour: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.68, fontVariant: ["tabular-nums"] },
  path: { flex: 1, minWidth: 30, alignItems: "center", justifyContent: "center" },
  dashes: { position: "absolute", left: 0, right: 0, borderTopWidth: 2, borderColor: "#c4c4c8", borderStyle: "dashed" },
  plane: { paddingHorizontal: 8, backgroundColor: colors.card, transform: [{ rotate: "45deg" }] },
  line: { paddingHorizontal: 4 },
  clear: { alignItems: "center", paddingBottom: 6 },
  faded: { opacity: 0.45 },
});
