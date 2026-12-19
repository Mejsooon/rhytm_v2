"use client";

import { useId, useLayoutEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { AccountModule } from "@/features/modules/model";
import { saveConsent } from "./actions";
import { ASSISTANT_SETTINGS_HREF, ASSISTANT_SETTINGS_READY } from "./settings-ready";
import { MODULES, type ReadModule } from "./sources";

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[10px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)]">
      <div className="flex min-h-10 items-center justify-between gap-2.5 px-3.5 py-1.5">
        <h3 className="kk m-0 font-normal">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, description, descriptionId, children }: { label: string; description: string; descriptionId?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 border-t border-border px-3.5 py-2">
      <div className="min-w-0 flex-1">
        <b className="block text-sm leading-5 font-medium">{label}</b>
        <small id={descriptionId} className="block text-[12.5px] leading-[18px] text-[#52525b]">{description}</small>
      </div>
      {children}
    </div>
  );
}

// The consent: nothing is chosen in advance. onStarted gets what was saved.
export function FirstRun({ accountModules, onStarted }: { accountModules: AccountModule[]; onStarted: (modules: ReadModule[]) => void }) {
  const offered = (Object.keys(MODULES) as ReadModule[]).filter((key) => {
    const { account } = MODULES[key];
    return account === null || accountModules.includes(account);
  });
  const [chosen, setChosen] = useState<ReadModule[]>([]);
  // A choice that was left without saving is not a choice
  useLayoutEffect(() => () => setChosen([]), []);
  const id = useId();
  const [pending, startTransition] = useTransition();
  const all = chosen.length === offered.length;

  function start() {
    startTransition(async () => {
      const result = await saveConsent(chosen).catch(() => null);
      if (result?.ok) onStarted(chosen);
      else toast.error(result?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
    });
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto px-7 py-9">
      <div className="mx-auto flex max-w-[600px] flex-col gap-3.5">
        <h2 className="m-0 font-[family-name:var(--font-dm-sans)] text-xl leading-7 font-semibold tracking-[-.02em]">Zanim zaczniemy</h2>
        <p className="m-0 -mt-2 mb-1 text-sm leading-[21px] text-[#52525b]">Asystent odpowiada na pytania o Twój tydzień. Ty decydujesz, co zobaczy.</p>
        <Card title="Kto odpowiada">
          <Row
            label="Model rhytm"
            description="Pytanie i potrzebny do niego wycinek danych trafiają do modelu Claude na serwerach Amazon albo Google w Unii Europejskiej. Nigdy całe konto."
          />
        </Card>
        <Card
          title={`Co może czytać · ${chosen.length ? `${chosen.length} z ${offered.length}` : "nic nie zaznaczone"}`}
          action={
            <button
              type="button"
              onClick={() => setChosen(all ? [] : offered)}
              className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-[12.5px] font-medium text-brand-foreground outline-none hover:underline focus-visible:shadow-focus"
            >
              {all ? "Odznacz wszystkie" : "Zaznacz wszystkie"}
            </button>
          }
        >
          {offered.map((key) => (
            <Row key={key} label={MODULES[key].label} description={MODULES[key].description} descriptionId={`${id}-${key}`}>
              <Switch
                aria-describedby={`${id}-${key}`}
                aria-label={`Może czytać: ${MODULES[key].label}`}
                checked={chosen.includes(key)}
                onCheckedChange={(on) => setChosen(offered.filter((k) => (k === key ? on : chosen.includes(k))))}
                className="rounded-[6px] shadow-none data-[size=default]:h-5 data-[size=default]:w-9 data-[state=unchecked]:bg-[#d4d4d8] [&>span]:rounded-[4px] [&>span]:shadow-[0_1px_2px_rgba(0,0,0,.2)] [&>span[data-state=checked]]:translate-x-[17px] [&>span[data-state=unchecked]]:translate-x-px"
              />
            </Row>
          ))}
        </Card>
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 text-[12.5px] leading-[18px] text-[#52525b]">
            Hasła nigdy nie trafiają do asystenta. Zgody zmienisz w{" "}
            {ASSISTANT_SETTINGS_READY ? (
              <Link href={ASSISTANT_SETTINGS_HREF} className="text-brand-foreground underline underline-offset-2">
                Ustawieniach
              </Link>
            ) : (
              "Ustawieniach"
            )}
            .
          </p>
          <Button asChild variant="ghost">
            <Link href="/dzis">Nie teraz</Link>
          </Button>
          <Button type="button" disabled={pending} onClick={start}>
            {chosen.length ? "Zacznij" : "Zacznij bez danych"}
          </Button>
        </div>
      </div>
    </div>
  );
}
