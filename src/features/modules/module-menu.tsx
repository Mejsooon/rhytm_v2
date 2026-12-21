"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Ellipsis, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button, ConfirmDialog, EmptyState } from "@/components/controls";
import { NAV_MODULES } from "@/components/shell/nav-items";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LIMIT_EVENT, LIMIT_INFO, showLimit, type Plan } from "@/features/plan/limits";
import { setModule } from "./actions";
import { ACCOUNT_MODULES, moduleOfHref, type AccountModule } from "./model";
import { ModulesContext } from "./modules-context";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const LIMIT = LIMIT_INFO.modules.limit;

async function addModule(key: AccountModule, label: string): Promise<boolean> {
  const result = await setModule(key, true).catch(() => null);
  if (result?.ok) {
    toast(`${label}: dodane do konta`);
    return true;
  }
  if (!showLimit(result)) toast.error(result?.message ?? SAVE_ERROR);
  return false;
}

export function AddModuleMenu({ modules, plan }: { modules: AccountModule[]; plan?: Plan }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const available = ACCOUNT_MODULES.filter((m) => !modules.includes(m.key));
  const atLimit = plan === "free" && modules.length >= LIMIT;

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
        <DropdownMenuLabel className="kk-12 px-2 py-1.5 text-xs font-normal">
          {plan === "free" ? `Plan Free · ${modules.length} z ${LIMIT} modułów` : "Dostępne moduły"}
        </DropdownMenuLabel>
        {available.map((m) => {
          const Icon = NAV_MODULES.find((n) => n.key === m.key)!.icon;
          return (
            <DropdownMenuItem
              key={m.key}
              disabled={pending}
              onSelect={() => {
                if (atLimit) {
                  window.dispatchEvent(new CustomEvent(LIMIT_EVENT, { detail: "modules" }));
                  return;
                }
                startTransition(async () => {
                  if (await addModule(m.key, m.label)) router.push(m.href);
                });
              }}
              className="gap-2.5 rounded-[4px] px-2 py-1.5"
            >
              <Icon size={16} aria-hidden="true" className="text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{m.label}</span>
                <span className="block text-xs text-muted-foreground">{m.about}</span>
              </span>
              {atLimit && <span className="kk-12 rounded-[4px] border border-black/[.1] px-1.5 py-0.5">Pro</span>}
            </DropdownMenuItem>
          );
        })}
        {available.length === 0 && <p className="m-0 px-2 pb-2 text-[13px] text-muted-foreground">Masz już wszystkie moduły.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Removing hides the module; its data waits until the module is added again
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
  plan?: Plan;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const [pending, startTransition] = React.useTransition();

  function remove() {
    setError(undefined);
    startTransition(async () => {
      const result = await setModule(moduleKey, false).catch(() => null);
      if (!result?.ok) {
        setError(result?.message ?? SAVE_ERROR);
        return;
      }
      setConfirming(false);
      toast(`${label}: usunięte z konta. Dane czekają.`);
      if (moduleOfHref(pathname) === moduleKey) router.push("/dzis");
    });
  }

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger aria-label={`Menu modułu ${label}`} className={className}>
          <Ellipsis size={16} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44 rounded-[8px] p-1">
          <DropdownMenuItem onSelect={() => setConfirming(true)} className="h-8 rounded-[4px] px-2 text-[13px]">
            Usuń z konta…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Usunąć moduł „${label}” z konta?`}
        description="Zniknie z paska, szukania, Dziś i Kalendarza, a jego powiadomienia ucichną. Danych nie usuwamy: wrócą, gdy dodasz moduł ponownie."
        error={error}
        pending={pending}
        destructive={false}
        confirmLabel="Usuń z konta"
        onConfirm={remove}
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

// A bookmark, a link or a typed address can lead to a module that is not on the account
export function ModuleGate({ modules, children }: { modules: AccountModule[]; children: React.ReactNode }) {
  const [pending, startTransition] = React.useTransition();
  const key = moduleOfHref(usePathname());
  if (key === null || modules.includes(key)) return <ModulesContext value={modules}>{children}</ModulesContext>;
  const accountModule = ACCOUNT_MODULES.find((m) => m.key === key)!;
  const Icon = NAV_MODULES.find((n) => n.key === key)!.icon;
  return (
    <div className="grid flex-1 place-items-center p-6">
      <EmptyState
        titleAs="h1"
        icon={<Icon size={18} aria-hidden="true" />}
        title={`Modułu „${accountModule.label}” nie ma na Twoim koncie`}
        description={`${accountModule.about}. Jeśli był tu wcześniej, jego dane czekają.`}
      >
        <div className="mt-2 flex gap-2">
          <Button variant="primary" disabled={pending} onClick={() => startTransition(async () => void (await addModule(key, accountModule.label)))}>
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
