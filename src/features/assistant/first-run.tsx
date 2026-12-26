"use client";

import { useId, useLayoutEffect, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { AccountModule } from "@/features/modules/model";
import { Pick } from "@/features/settings/section";
import { APP_NAME } from "@/lib/brand";
import { CONSENT_VERSION } from "./access";
import { saveAddressForm, saveConsent } from "./actions";
import type { AddressForm } from "./instructions";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import { ADDRESS_FORMS, changeableModules, CONSENT_NEWS, DATA_DESTINATION, MODULES, offeredModules, WEB_SEARCH, type ReadModule } from "./sources";

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[10px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)]">
      <div className="flex min-h-10 items-center justify-between gap-2.5 px-3.5 py-1.5">
        <h3 className="kk-12 m-0 font-normal">{title}</h3>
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

function ConsentSwitch({ label, ...props }: { label: string } & ComponentProps<typeof Switch>) {
  return (
    <Switch
      aria-label={label}
      className="rounded-[6px] shadow-none data-[size=default]:h-5 data-[size=default]:w-9 data-[state=unchecked]:bg-[#d4d4d8] [&>span]:rounded-[4px] [&>span]:shadow-[0_1px_2px_rgba(0,0,0,.2)] [&>span[data-state=checked]]:translate-x-[17px] [&>span[data-state=unchecked]]:translate-x-px"
      {...props}
    />
  );
}

// The consent: nothing is chosen in advance. isRenewed: there is one to an older text, which does not count any more.
export function FirstRun({ accountModules, isRenewed = false, addressForm = "neutral", onStarted }: { accountModules: AccountModule[]; isRenewed?: boolean; addressForm?: AddressForm; onStarted: () => void }) {
  const offered = offeredModules(accountModules);
  const [chosen, setChosen] = useState<ReadModule[]>([]);
  const [allowChanges, setAllowChanges] = useState(false);
  const [allowWeb, setAllowWeb] = useState(false);
  const [form, setForm] = useState<AddressForm | null>(null);
  // Without anything left to change the permission ends, and choosing a module again does not bring it back
  function choose(next: ReadModule[]) {
    setChosen(next);
    if (changeableModules(next).length === 0) setAllowChanges(false);
  }
  // A choice that was left without saving is not a choice
  useLayoutEffect(
    () => () => {
      setChosen([]);
      setAllowChanges(false);
      setAllowWeb(false);
      setForm(null);
    },
    [],
  );
  const id = useId();
  const { refresh } = useRouter();
  const [pending, startTransition] = useTransition();
  const all = chosen.length === offered.length;

  function start() {
    startTransition(async () => {
      const isFormSaved = form === null || form === addressForm || (await saveAddressForm(form).catch(() => null))?.ok;
      const result = isFormSaved ? await saveConsent(chosen, null, CONSENT_VERSION, allowChanges, allowWeb).catch(() => null) : null;
      if (result?.ok) return onStarted();
      toast.error(result?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
      // The reply could have been lost, or another window has given the consent
      refresh();
    });
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto px-7 py-9">
      <div className="mx-auto flex max-w-[600px] flex-col gap-3.5">
        <h2 className="m-0 font-[family-name:var(--font-dm-sans)] text-xl leading-7 font-semibold tracking-[-.02em]">{isRenewed ? "Zgoda ma nową treść" : "Zanim zaczniemy"}</h2>
        <p className="m-0 -mt-2 mb-1 text-sm leading-[21px] text-[#52525b]">
          {isRenewed
            ? `${CONSENT_NEWS} Dlatego wybierz wszystko jeszcze raz. Rozmowy i zmiany w planie zostają.`
            : "Asystent odpowiada na pytania o Twój tydzień. Ty decydujesz, co zobaczy."}
        </p>
        <Card title="Kto odpowiada">
          <Row
            label={`Model ${APP_NAME}`}
            description={DATA_DESTINATION}
          />
        </Card>
        <Card
          title={`Co może czytać · ${chosen.length ? `${chosen.length} z ${offered.length}` : "nic nie zaznaczone"}`}
          action={
            <button
              type="button"
              onClick={() => choose(all ? [] : offered)}
              className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-[12.5px] font-medium text-brand-foreground outline-none hover:underline focus-visible:shadow-focus"
            >
              {all ? "Odznacz wszystkie" : "Zaznacz wszystkie"}
            </button>
          }
        >
          {offered.map((key) => (
            <Row key={key} label={MODULES[key].label} description={MODULES[key].description} descriptionId={`${id}-${key}`}>
              <ConsentSwitch
                label={`Może czytać: ${MODULES[key].label}`}
                aria-describedby={`${id}-${key}`}
                checked={chosen.includes(key)}
                onCheckedChange={(on) => choose(offered.filter((k) => (k === key ? on : chosen.includes(k))))}
              />
            </Row>
          ))}
        </Card>
        <Card title="Co może zmieniać">
          <Row label="Zmieniaj plan na moją prośbę" description="Każdą zmianę cofniesz. Własne pomysły tylko proponuje." descriptionId={`${id}-changes`}>
            <ConsentSwitch
              label="Zmieniaj plan na moją prośbę"
              aria-describedby={`${id}-changes`}
              checked={allowChanges}
              disabled={changeableModules(chosen).length === 0}
              onCheckedChange={setAllowChanges}
            />
          </Row>
        </Card>
        <Card title="Internet">
          <Row label={WEB_SEARCH.label} description={WEB_SEARCH.description} descriptionId={`${id}-web`}>
            <ConsentSwitch label={WEB_SEARCH.label} aria-describedby={`${id}-web`} checked={allowWeb} onCheckedChange={setAllowWeb} />
          </Row>
        </Card>
        <Card title="Rozmowa">
          <Row label="Jak się do Ciebie zwracać" description="Zmienisz to w każdej chwili w Ustawieniach.">
            <Pick label="Jak się do Ciebie zwracać" value={form ?? addressForm} options={ADDRESS_FORMS} width={240} onChange={setForm} />
          </Row>
        </Card>
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 text-[12.5px] leading-[18px] text-[#52525b]">
            Hasła nigdy nie trafiają do asystenta. Zgody zmienisz w{" "}
            <Link href={ASSISTANT_SETTINGS_HREF} className="text-brand-foreground underline underline-offset-2">
              Ustawieniach
            </Link>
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
