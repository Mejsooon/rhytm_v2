"use client";

import * as React from "react";

import {
  ActionPopover,
  Button,
  Checkbox,
  Chip,
  DatePicker,
  Dropdown,
  FormDialog,
  MonoLabel,
  Segment,
  StatusBadge,
  Switch,
  TimePicker,
  WordConfirm,
  type BadgeTone,
} from "@/components/controls";

const TIME_ZONES = [
  { value: "waw", label: "Europa/Warszawa", hint: "UTC+01:00" },
  { value: "lon", label: "Europa/Londyn", hint: "UTC+00:00" },
  { value: "nyc", label: "Ameryka/Nowy Jork", hint: "UTC−05:00" },
] as const;

const STATUSES: {
  value: string;
  label: string;
  badge: { label: string; tone: BadgeTone };
}[] = [
  {
    value: "todo",
    label: "Do zrobienia",
    badge: { label: "Do zrobienia", tone: "gray" },
  },
  { value: "wip", label: "W toku", badge: { label: "W toku", tone: "blue" } },
  {
    value: "hold",
    label: "Wstrzymane",
    badge: { label: "Wstrzymane", tone: "orange" },
  },
  {
    value: "done",
    label: "Zrobione",
    badge: { label: "Zrobione", tone: "green" },
  },
];

function DemoSection({
  mockup,
  children,
}: {
  mockup: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-b border-border py-6">
      <MonoLabel>{mockup}</MonoLabel>
      <div className="flex flex-wrap items-center gap-4">{children}</div>
    </section>
  );
}

export function ControlsDemo() {
  const [popover, setPopover] = React.useState(false);
  const [dialog, setDialog] = React.useState(false);
  const [timeZone, setTimeZone] = React.useState<string | null>("waw");
  const [status, setStatus] = React.useState<string | null>("wip");
  const [empty, setEmpty] = React.useState<string | null>(null);
  const [weekStart, setWeekStart] = React.useState("mon");
  const [sw1, setSw1] = React.useState(true);
  const [sw2, setSw2] = React.useState(false);
  const [cb1, setCb1] = React.useState(true);
  const [cb2, setCb2] = React.useState(false);
  const [chip, setChip] = React.useState("pr");
  const [date, setDate] = React.useState<string | null>("2026-11-20");
  const [time, setTime] = React.useState("12:00");
  const [confirmed, setConfirmed] = React.useState(false);

  return (
    <main className="mx-auto flex max-w-3xl flex-col px-6 py-8 text-sm">
      <h1 className="text-2xl font-semibold">Kontrolki</h1>

      <DemoSection mockup="Settings.dc.html — .dd / .ddpop (lista rozwijana)">
        <div className="w-60">
          <Dropdown
            ariaLabel="Strefa czasowa"
            value={timeZone}
            onChange={setTimeZone}
            options={[...TIME_ZONES]}
          />
        </div>
        <div className="w-60">
          <Dropdown
            ariaLabel="Status"
            value={status}
            onChange={setStatus}
            options={STATUSES}
          />
        </div>
        <div className="w-60">
          <Dropdown
            ariaLabel="Pusta lista"
            value={empty}
            onChange={setEmpty}
            options={[...TIME_ZONES]}
            placeholder="Wybierz strefę…"
          />
        </div>
        <div className="h-5 w-60 overflow-hidden">
          <Dropdown
            ariaLabel="Lista w rodzicu z overflow"
            value={timeZone}
            onChange={setTimeZone}
            options={[...TIME_ZONES]}
          />
        </div>
      </DemoSection>

      <DemoSection mockup="Settings.dc.html — dymek (ActionPopover)">
        <ActionPopover
          open={popover}
          onOpenChange={setPopover}
          width={220}
          trigger={<Button>Otwórz dymek</Button>}
        >
          <div className="flex flex-col gap-2">
            <MonoLabel>Godzina</MonoLabel>
            <Button size="sm" onClick={() => setPopover(false)}>
              Gotowe
            </Button>
          </div>
        </ActionPopover>
      </DemoSection>

      <DemoSection mockup="VaultReset.dc.html / MBlockSheet.dc.html — okno i arkusz">
        <Button onClick={() => setDialog(true)}>Otwórz okno</Button>
        <FormDialog
          open={dialog}
          onOpenChange={setDialog}
          title="Zresetować sejf?"
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(false)}>Anuluj</Button>
              <Button variant="primary" onClick={() => setDialog(false)}>
                Zapisz
              </Button>
            </>
          }
        >
          <p className="text-[13px] text-muted-foreground">
            Tej operacji nie da się cofnąć.
          </p>
          <Dropdown
            ariaLabel="Strefa w oknie"
            value={timeZone}
            onChange={setTimeZone}
            options={[...TIME_ZONES]}
          />
        </FormDialog>
      </DemoSection>

      <DemoSection mockup="BlockDialog.dc.html / MBlockSheet.dc.html — segment">
        <Segment
          ariaLabel="Początek tygodnia"
          value={weekStart}
          onChange={setWeekStart}
          options={[
            { value: "mon", label: "Pn" },
            { value: "sun", label: "Nd" },
            { value: "sat", label: "Sb" },
          ]}
        />
      </DemoSection>

      <DemoSection mockup="SettingsNotifications.dc.html — przełącznik (.sw)">
        <Switch checked={sw1} onChange={setSw1} ariaLabel="Włączony" />
        <Switch checked={sw2} onChange={setSw2} ariaLabel="Wyłączony" />
        <Switch
          checked={false}
          onChange={() => {}}
          ariaLabel="Nieaktywny"
          disabled
        />
      </DemoSection>

      <DemoSection mockup="MRegister.dc.html — checkbox (.cb)">
        <Checkbox checked={cb1} onChange={setCb1} label="Akceptuję regulamin" />
        <Checkbox checked={cb2} onChange={setCb2} label="Niezaznaczony" />
      </DemoSection>

      <DemoSection mockup="BlockDialog.dc.html — chipy">
        <Chip
          dotColor="#0070f3"
          selected={chip === "st"}
          onClick={() => setChip("st")}
        >
          Studia
        </Chip>
        <Chip
          dotColor="#15803d"
          selected={chip === "pr"}
          onClick={() => setChip("pr")}
        >
          Praca
        </Chip>
        <Chip dashed onClick={() => {}}>
          + Dodaj
        </Chip>
      </DemoSection>

      <DemoSection mockup="Projects.dc.html — plakietki statusu">
        <StatusBadge tone="green">Zrobione</StatusBadge>
        <StatusBadge tone="orange">Wstrzymane</StatusBadge>
        <StatusBadge tone="blue">W toku</StatusBadge>
        <StatusBadge tone="red">Pilne</StatusBadge>
        <StatusBadge tone="gray">Do zrobienia</StatusBadge>
      </DemoSection>

      <DemoSection mockup="Books.dc.html — wybór daty (dp)">
        <DatePicker ariaLabel="Termin" value={date} onChange={setDate} />
        <DatePicker
          ariaLabel="Pusta data"
          value={null}
          onChange={setDate}
          weekStart="sun"
        />
      </DemoSection>

      <DemoSection mockup="SettingsNotifications.dc.html — wybór godziny (.tmb / .tpop)">
        <TimePicker
          ariaLabel="Godzina przypomnienia"
          value={time}
          onChange={setTime}
        />
      </DemoSection>

      <DemoSection mockup="VaultReset.dc.html — potwierdzenie słowem">
        <div className="w-full max-w-md">
          <WordConfirm
            word="RESETUJ"
            label="Wpisz RESETUJ, żeby potwierdzić"
            confirmLabel="Zresetuj sejf"
            destructive
            onConfirm={() => setConfirmed(true)}
          />
          {confirmed && (
            <p className="mt-2 text-[13px] text-success">Potwierdzono.</p>
          )}
        </div>
      </DemoSection>
    </main>
  );
}
