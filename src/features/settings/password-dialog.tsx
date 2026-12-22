"use client";

// The password change dialog, shared by the account password and the vault master password. The passwords live only in
// the fields: they are gone after sending and closing the dialog (the card closes it when the screen is left).
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FERR, FLD, LBL_12, INPUT, SportDialog, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";

const COLORS = ["#e4e4e7", "#dc2626", "#d97706", "#65a30d", "#3f7350"];

export type PasswordDialogTexts = {
  kk: string;
  title: string;
  description: string;
  current: string;
  next: string;
  repeat: string;
  submit: string;
  // The entry name for a password manager when it is not the account password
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
  // The lowest allowed strength 0–4
  minStrength?: number;
  strength: (p: string) => number;
  strengthLabels: readonly string[];
  // current: the error is about the current password
  onSubmit: (current: string, next: string) => Promise<{ ok: true } | { ok: false; message: string; current?: boolean }>;
  onDone: () => void;
  onClose: () => void;
}) {
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [repeat, setRepeat] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const [error, setError] = React.useState<{ text: string; current: boolean } | null>(null);
  const { pending, save } = useSave();
  const id = React.useId();

  const score = strength(next);
  const tooShort = next.length < min;
  const tooWeak = !tooShort && score < minStrength;
  const errors = {
    current: error?.current ? error.text : tried && !current ? "Wpisz obecne hasło." : "",
    next: !tried ? "" : tooShort ? `Min. ${min} znaków.` : tooWeak ? `Za słabe. Potrzebne co najmniej „${strengthLabels[minStrength]}”.` : next === current ? "Nowe hasło musi różnić się od obecnego." : "",
    repeat: tried && repeat !== next ? "Hasła się różnią." : "",
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setError(null);
    if (!current) return document.getElementById(`${id}-0`)?.focus();
    if (tooShort || tooWeak || next === current) return document.getElementById(`${id}-1`)?.focus();
    if (repeat !== next) return document.getElementById(`${id}-2`)?.focus();
    const result = await save(() => onSubmit(current, next));
    if (!result) return;
    setCurrent("");
    if (result.ok) {
      setNext("");
      setRepeat("");
      return onDone();
    }
    setError({ text: result.message, current: "current" in result && result.current === true });
    setTried(false);
  }

  const field = (nr: 0 | 1 | 2, label: string, value: string, set: (v: string) => void, notice: string, extra?: React.ReactNode) => (
    <div className={FLD}>
      <label htmlFor={`${id}-${nr}`} className={LBL_12}>
        {label}
      </label>
      <Input
        id={`${id}-${nr}`}
        type="password"
        autoComplete={nr === 0 ? "current-password" : "new-password"}
        value={value}
        aria-invalid={notice !== "" || undefined}
        aria-describedby={cn(notice && `${id}-b${nr}`, nr === 1 && `${id}-strength`) || undefined}
        onChange={(e) => {
          set(e.target.value);
          setError(null);
        }}
        className={cn(INPUT, "w-full")}
      />
      {extra}
      {notice && (
        <p id={`${id}-b${nr}`} role="alert" className={FERR}>
          {notice}
        </p>
      )}
    </div>
  );

  return (
    <SportDialog
      kkClass="kk-12"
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
      <form id={`${id}-f`} onSubmit={(e) => void submit(e)} className="flex flex-col gap-3.5">
        {/* A separate entry in the password manager, not under the account */}
        {texts.username && <input type="text" autoComplete="username" value={texts.username} readOnly hidden aria-hidden="true" tabIndex={-1} />}
        {field(0, texts.current, current, setCurrent, errors.current)}
        {field(
          1,
          texts.next,
          next,
          setNext,
          errors.next,
          <>
            <span aria-hidden="true" className="mt-0.5 grid grid-cols-4 gap-1">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className="h-1 rounded-[2px] transition-colors duration-300" style={{ background: next && i < Math.max(1, score) ? COLORS[Math.max(1, score)] : COLORS[0] }} />
              ))}
            </span>
            <span id={`${id}-strength`} aria-live="polite" className="flex justify-between gap-3 text-xs text-muted-foreground">
              <span>{!next ? "Wpisz nowe hasło" : tooShort ? `Za krótkie, min. ${min} znaków` : strengthLabels[score]}</span>
              <span className="font-mono text-xs tabular-nums">{next.length} zn.</span>
            </span>
          </>,
        )}
        {field(2, texts.repeat, repeat, setRepeat, errors.repeat)}
        {error && !error.current && (
          <p role="alert" className={FERR}>
            {error.text}
          </p>
        )}
      </form>
    </SportDialog>
  );
}
