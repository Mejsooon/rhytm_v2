"use client";

// The sessions card: the current session with a badge, the others with "Wyloguj", and "Wyloguj wszystkie inne" in the
// footer.
import * as React from "react";

import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { revokeSession, signOutOtherSessions } from "./account-actions";
import { BTN_S, Foot, Pill, Row, RowIcon, Section } from "./section";

export type SessionItem = {
  id: string;
  label: string;
  mobile: boolean;
  lastActiveAt: string;
  current: boolean;
};

export function SessionsCard({
  sessions,
  loadError,
  currentLabel,
  currentMobile,
  timeZone,
}: {
  sessions: SessionItem[];
  loadError: boolean;
  currentLabel: string;
  currentMobile: boolean;
  timeZone: string;
}) {
  // Sessions signed out in this visit (before the server refreshes the list)
  const [removed, setRemoved] = React.useState<string[]>([]);
  const [allOthersOut, setAllOthersOut] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [working, setWorking] = React.useState(false);

  // The current one: from the database list, and when it is not there (a read error), from the user-agent header
  const current = sessions.find((s) => s.current) ?? {
    id: "current",
    label: currentLabel,
    mobile: currentMobile,
    lastActiveAt: "",
    current: true,
  };
  const others = allOthersOut
    ? []
    : sessions.filter((s) => !s.current && !removed.includes(s.id));
  // A list without the current one (a JWT without session_id): it is unknown which row is this browser, so no row gets
  // "Wyloguj" (the database would refuse anyway: `brak_sesji`)
  const unrecognized =
    sessions.length > 0 && !sessions.some((s) => s.current);
  // After a read error it is unknown whether there are other sessions, so the button stays enabled
  const noOthers = others.length === 0 && (!loadError || allOthersOut);

  // Polish plural: "1 aktywna sesja", "2–4 aktywne sesje" (not 12–14), otherwise "aktywnych sesji". Without recognition the
  // current one is one of the list's rows, so it is not counted twice
  const n = unrecognized ? Math.max(1, others.length) : others.length + 1;
  const figure =
    n === 1
      ? "1 aktywna sesja"
      : `${n}${
          n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
            ? " aktywne sesje"
            : " aktywnych sesji"
        }`;

  // Last activity in the profile's time zone: "dziś 08:02", "wczoraj 21:14", "12.11 08:02"
  const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const timeFormat = new Intl.DateTimeFormat("pl-PL", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const today = dayFormat.format(new Date());
  const [year, month, day] = today.split("-").map(Number);
  const yesterday = new Date(Date.UTC(year, month - 1, day - 1))
    .toISOString()
    .slice(0, 10);

  async function signOutOthers() {
    if (noOthers || working) return;
    setWorking(true);
    try {
      const result = await signOutOtherSessions();
      if (result.ok) {
        setAllOthersOut(true);
        setNotice({
          ok: true,
          text: "Wylogowano wszystkie inne urządzenia",
        });
      } else {
        setNotice({
          ok: false,
          text: "Nie udało się wylogować innych sesji. Spróbuj ponownie.",
        });
      }
    } catch {
      setNotice({
        ok: false,
        text: "Nie udało się wylogować innych sesji. Spróbuj ponownie.",
      });
    } finally {
      setWorking(false);
    }
  }

  async function signOut(session: SessionItem) {
    if (working) return;
    setWorking(true);
    try {
      const result = await revokeSession(session.id);
      if (result.ok) {
        setRemoved((prev) => [...prev, session.id]);
        setNotice({ ok: true, text: `Wylogowano: ${session.label}` });
      } else {
        // An expired session disappears from the list anyway
        if (result.message === "Ta sesja już wygasła.")
          setRemoved((prev) => [...prev, session.id]);
        setNotice({ ok: false, text: result.message });
      }
    } catch {
      setNotice({
        ok: false,
        text: "Nie udało się wylogować sesji. Spróbuj ponownie.",
      });
    } finally {
      setWorking(false);
    }
  }

  const icon = (mobile: boolean) => <RowIcon>{mobile ? "TEL" : "PC"}</RowIcon>;
  const count = others.length;
  return (
    <Section testId="sessions-card" nr="04" title="Sesje" description="Urządzenia i przeglądarki, na których jesteś zalogowany." meta={figure}>
      <Row title={current.label} description="teraz" icon={icon(current.mobile)}>
        <Pill tone="ok" dot>
          Ta sesja
        </Pill>
      </Row>
      {others.map((s) => {
        const lastActive = new Date(s.lastActiveAt);
        let caption = "";
        if (!Number.isNaN(lastActive.getTime())) {
          const sessionDay = dayFormat.format(lastActive);
          const hh = timeFormat.format(lastActive);
          if (sessionDay === today) caption = `dziś ${hh}`;
          else if (sessionDay === yesterday) caption = `wczoraj ${hh}`;
          else caption = `${sessionDay.slice(8, 10)}.${sessionDay.slice(5, 7)} ${hh}`;
        }
        return (
          <Row key={s.id} title={s.label} description={caption} icon={icon(s.mobile)}>
            {!unrecognized && (
              <Button variant="outline" className={BTN_S} aria-label={`Wyloguj: ${s.label}`} disabled={working} onClick={() => void signOut(s)}>
                Wyloguj
              </Button>
            )}
          </Row>
        );
      })}
      <Foot
        text={
          notice?.text ??
          (loadError ? "Nie udało się wczytać listy sesji." : count === 0 ? "brak innych sesji" : plPlural(count, "inna sesja", "inne sesje", "innych sesji"))
        }
        tone={notice ? (notice.ok ? "ok" : "bad") : loadError ? "bad" : undefined}
      >
        <Button variant="outline" className={BTN_S} disabled={noOthers || working} onClick={() => void signOutOthers()}>
          Wyloguj wszystkie inne
        </Button>
      </Foot>
    </Section>
  );
}
