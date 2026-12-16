"use client";

// Okno zmiany hasła (CMSettings, wspólne dla hasła do konta i hasła głównego sejfu).
// Hasła żyją tylko w polach: znikają po wysłaniu, zamknięciu okna i wyjściu z ekranu.
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FERR, FLD, LBL, POLE, SportDialog, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";

const KOLORY = ["#e4e4e7", "#dc2626", "#d97706", "#65a30d", "#3f7350"];

export type PasswordDialogTexts = {
  kk: string;
  title: string;
  description: string;
  current: string;
  next: string;
  repeat: string;
  submit: string;
  // Nazwa wpisu dla menedżera haseł, gdy to nie hasło do konta
  username?: string;
};

export function PasswordDialog({
  texts,
  min,
  minStrength = 0,
  strength,
  strengthLabels,
  onSubmit,
  onDone,
  onClose,
}: {
  texts: PasswordDialogTexts;
  min: number;
  // Najniższa dopuszczalna siła 0–4
  minStrength?: number;
  strength: (p: string) => number;
  strengthLabels: readonly string[];
  // current: błąd dotyczy obecnego hasła
  onSubmit: (current: string, next: string) => Promise<{ ok: true } | { ok: false; message: string; current?: boolean }>;
  onDone: () => void;
  onClose: () => void;
}) {
  const [obecne, setObecne] = React.useState("");
  const [nowe, setNowe] = React.useState("");
  const [powtorz, setPowtorz] = React.useState("");
  const [proba, setProba] = React.useState(false);
  const [blad, setBlad] = React.useState<{ tekst: string; obecne: boolean } | null>(null);
  const { pending, zapisz } = useSave();
  const id = React.useId();

  // Next chowa opuszczoną trasę razem ze stanem, a okno leży nad trasą, więc przy wyjściu zamykamy je sami
  const zamknij = React.useRef(onClose);
  React.useLayoutEffect(() => {
    zamknij.current = onClose;
  });
  React.useLayoutEffect(() => () => zamknij.current(), []);

  const sila = strength(nowe);
  const krotkie = nowe.length < min;
  const slabe = !krotkie && sila < minStrength;
  const bledy = {
    obecne: blad?.obecne ? blad.tekst : proba && !obecne ? "Wpisz obecne hasło." : "",
    nowe: !proba ? "" : krotkie ? `Min. ${min} znaków.` : slabe ? `Za słabe. Potrzebne co najmniej „${strengthLabels[minStrength]}”.` : nowe === obecne ? "Nowe hasło musi różnić się od obecnego." : "",
    powtorz: proba && powtorz !== nowe ? "Hasła się różnią." : "",
  };

  async function wyslij(e: React.FormEvent) {
    e.preventDefault();
    setProba(true);
    setBlad(null);
    if (!obecne) return document.getElementById(`${id}-0`)?.focus();
    if (krotkie || slabe || nowe === obecne) return document.getElementById(`${id}-1`)?.focus();
    if (powtorz !== nowe) return document.getElementById(`${id}-2`)?.focus();
    const w = await zapisz(() => onSubmit(obecne, nowe));
    if (!w) return;
    setObecne("");
    if (w.ok) {
      setNowe("");
      setPowtorz("");
      return onDone();
    }
    setBlad({ tekst: w.message, obecne: "current" in w && w.current === true });
    setProba(false);
  }

  const pole = (nr: 0 | 1 | 2, etykieta: string, value: string, set: (v: string) => void, komunikat: string, dodatek?: React.ReactNode) => (
    <div className={FLD}>
      <label htmlFor={`${id}-${nr}`} className={LBL}>
        {etykieta}
      </label>
      <Input
        id={`${id}-${nr}`}
        type="password"
        autoComplete={nr === 0 ? "current-password" : "new-password"}
        value={value}
        aria-invalid={komunikat !== "" || undefined}
        aria-describedby={cn(komunikat && `${id}-b${nr}`, nr === 1 && `${id}-sila`) || undefined}
        onChange={(e) => {
          set(e.target.value);
          setBlad(null);
        }}
        className={cn(POLE, "w-full")}
      />
      {dodatek}
      {komunikat && (
        <p id={`${id}-b${nr}`} role="alert" className={FERR}>
          {komunikat}
        </p>
      )}
    </div>
  );

  return (
    <SportDialog
      kk={texts.kk}
      title={texts.title}
      description={texts.description}
      pending={pending}
      onClose={onClose}
      info={<span className="mr-auto text-xs text-muted-foreground">Min. {min} znaków.</span>}
      actions={
        <Button type="submit" form={`${id}-f`} disabled={pending}>
          {texts.submit}
        </Button>
      }
    >
      <form id={`${id}-f`} onSubmit={(e) => void wyslij(e)} className="flex flex-col gap-3.5">
        {/* Osobny wpis w menedżerze haseł, nie pod kontem */}
        {texts.username && <input type="text" autoComplete="username" value={texts.username} readOnly hidden aria-hidden="true" tabIndex={-1} />}
        {pole(0, texts.current, obecne, setObecne, bledy.obecne)}
        {pole(
          1,
          texts.next,
          nowe,
          setNowe,
          bledy.nowe,
          <>
            <span aria-hidden="true" className="mt-0.5 grid grid-cols-4 gap-1">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className="h-1 rounded-[2px] transition-colors duration-300" style={{ background: nowe && i < Math.max(1, sila) ? KOLORY[Math.max(1, sila)] : KOLORY[0] }} />
              ))}
            </span>
            <span id={`${id}-sila`} aria-live="polite" className="flex justify-between gap-3 text-xs text-muted-foreground">
              <span>{!nowe ? "Wpisz nowe hasło" : krotkie ? `Za krótkie, min. ${min} znaków` : strengthLabels[sila]}</span>
              <span className="font-mono text-[11px] tabular-nums">{nowe.length} zn.</span>
            </span>
          </>,
        )}
        {pole(2, texts.repeat, powtorz, setPowtorz, bledy.powtorz)}
        {blad && !blad.obecne && (
          <p role="alert" className={FERR}>
            {blad.tekst}
          </p>
        )}
      </form>
    </SportDialog>
  );
}
