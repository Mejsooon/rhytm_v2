"use client";

// Moduły w pasku bocznym: „+” z listą do dodania, „⋯” z usunięciem z konta i ekran modułu, którego na koncie nie ma.
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Ellipsis, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button, ConfirmDialog, EmptyState } from "@/components/controls";
import { NAV_MODULES } from "@/components/shell/nav-items";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LIMIT_EVENT, LIMIT_INFO, showLimit } from "@/features/plan/limits";
import { setModule } from "./actions";
import { ACCOUNT_MODULES, moduleOfHref, type AccountModule } from "./model";
import { ModulesContext } from "./modules-context";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const LIMIT = LIMIT_INFO.modules.limit;

async function dodaj(key: AccountModule, label: string): Promise<boolean> {
  const wynik = await setModule(key, true).catch(() => null);
  if (wynik?.ok) {
    toast(`${label}: dodane do konta`);
    return true;
  }
  if (!showLimit(wynik)) toast.error(wynik?.message ?? BLAD_ZAPISU);
  return false;
}

export function AddModuleMenu({ modules, plan }: { modules: AccountModule[]; plan?: "free" | "pro" }) {
  const router = useRouter();
  const [trwa, startTransition] = React.useTransition();
  const doDodania = ACCOUNT_MODULES.filter((m) => !modules.includes(m.key));
  const pelne = plan === "free" && modules.length >= LIMIT;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          icon
          aria-label="Dodaj moduł"
          title="Dodaj moduł"
          className="text-muted-foreground aria-expanded:bg-black/[.06] aria-expanded:text-foreground"
        >
          <Plus size={14} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 rounded-[8px] p-1">
        <DropdownMenuLabel className="kk px-2 py-1.5 font-normal">
          {plan === "free" ? `Plan Free · ${modules.length} z ${LIMIT} modułów` : "Dostępne moduły"}
        </DropdownMenuLabel>
        {doDodania.map((m) => {
          const Ikona = NAV_MODULES.find((n) => n.key === m.key)!.icon;
          return (
            <DropdownMenuItem
              key={m.key}
              disabled={trwa}
              onSelect={() => {
                if (pelne) {
                  window.dispatchEvent(new CustomEvent(LIMIT_EVENT, { detail: "modules" }));
                  return;
                }
                startTransition(async () => {
                  if (await dodaj(m.key, m.label)) router.push(m.href);
                });
              }}
              className="gap-2.5 rounded-[4px] px-2 py-1.5"
            >
              <Ikona size={16} aria-hidden="true" className="text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{m.label}</span>
                <span className="block text-xs text-muted-foreground">{m.about}</span>
              </span>
              {pelne && <span className="kk rounded-[4px] border border-black/[.1] px-1.5 py-0.5">Pro</span>}
            </DropdownMenuItem>
          );
        })}
        {doDodania.length === 0 && <p className="m-0 px-2 pb-2 text-[13px] text-muted-foreground">Masz już wszystkie moduły.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// „⋯” przy module w pasku; usunięcie chowa moduł, a dane czekają na ponowne dodanie
export function ModuleMenu({
  moduleKey,
  label,
  modules,
  plan,
  className,
}: {
  moduleKey: AccountModule;
  label: string;
  modules: AccountModule[];
  plan?: "free" | "pro";
  className?: string;
}) {
  const router = useRouter();
  const sciezka = usePathname();
  const [pytanie, setPytanie] = React.useState(false);
  const [blad, setBlad] = React.useState<string>();
  const [trwa, startTransition] = React.useTransition();

  function usun() {
    setBlad(undefined);
    startTransition(async () => {
      const wynik = await setModule(moduleKey, false).catch(() => null);
      if (!wynik?.ok) {
        setBlad(wynik?.message ?? BLAD_ZAPISU);
        return;
      }
      setPytanie(false);
      toast(`${label}: usunięte z konta. Dane czekają.`);
      if (moduleOfHref(sciezka) === moduleKey) router.push("/dzis");
    });
  }

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger aria-label={`Menu modułu ${label}`} className={className}>
          <Ellipsis size={16} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44 rounded-[8px] p-1">
          <DropdownMenuItem onSelect={() => setPytanie(true)} className="h-8 rounded-[4px] px-2 text-[13px]">
            Usuń z konta…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={pytanie}
        onOpenChange={setPytanie}
        title={`Usunąć moduł „${label}” z konta?`}
        description="Zniknie z paska, szukania, Dziś i Kalendarza, a jego powiadomienia ucichną. Danych nie usuwamy: wrócą, gdy dodasz moduł ponownie."
        error={blad}
        pending={trwa}
        destructive={false}
        confirmLabel="Usuń z konta"
        onConfirm={usun}
      >
        {plan === "free" && modules.length > LIMIT && (
          <p className="m-0">
            W planie Free dodasz go z powrotem dopiero, gdy będziesz mieć mniej niż {LIMIT} moduły. Teraz masz {modules.length}.
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}

// Treść ekranu albo informacja, że tego modułu nie ma na koncie (wejście z zakładki, linku albo ręcznie)
export function ModuleGate({ modules, children }: { modules: AccountModule[]; children: React.ReactNode }) {
  const [trwa, startTransition] = React.useTransition();
  const klucz = moduleOfHref(usePathname());
  if (klucz === null || modules.includes(klucz)) return <ModulesContext value={modules}>{children}</ModulesContext>;
  const modul = ACCOUNT_MODULES.find((m) => m.key === klucz)!;
  const Ikona = NAV_MODULES.find((n) => n.key === klucz)!.icon;
  return (
    <div className="grid flex-1 place-items-center p-6">
      <EmptyState
        titleAs="h1"
        icon={<Ikona size={18} aria-hidden="true" />}
        title={`Modułu „${modul.label}” nie ma na Twoim koncie`}
        description={`${modul.about}. Jeśli był tu wcześniej, jego dane czekają.`}
      >
        <div className="mt-2 flex gap-2">
          <Button variant="primary" disabled={trwa} onClick={() => startTransition(async () => void (await dodaj(klucz, modul.label)))}>
            Dodaj moduł
          </Button>
          <Button asChild variant="ghost">
            <Link href="/dzis">Wróć do Dziś</Link>
          </Button>
        </div>
      </EmptyState>
    </div>
  );
}
