"use client";

import * as React from "react";
import { Plus } from "lucide-react";

import { Button, Segment } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import type { LoadedPage } from "@/features/pages/load-page";
import { MSubs } from "@/features/pages/table/mobile/m-subs";
import { PageTable } from "@/features/pages/table/page-table";
import { TEMPLATES } from "@/features/pages/templates";
import { AddSubscriptionDialog } from "./add-subscription-dialog";
import { SubscriptionTiles } from "./subscription-tiles";

// Ekran modułu Subskrypcje (NWMain): okruszki „rhytm / Subskrypcje”, „Importuj z CSV” i „Dodaj subskrypcję”
// (okno), tytuł i opis, przełącznik Karty / Tabela. „Karty” (domyślny) to kafelki w grupach; „Tabela” to pełna
// tabela strony (widoki, kolumny, zaznaczanie). Telefon bez zmian (CMSubs).
export function SubscriptionsView({ data }: { data: LoadedPage }) {
  const blok = data.blocks.find((b) => b.type === "table");
  const dodajRef = React.useRef<((values: Record<string, unknown>) => Promise<boolean>) | null>(null);
  const importRef = React.useRef<(() => void) | null>(null);
  const [widok, setWidok] = React.useState<"karty" | "tabela">("karty");
  const [dodawanie, setDodawanie] = React.useState(false);
  const szablon = TEMPLATES.subscriptions;

  const przelacznik = (
    <Segment
      ariaLabel="Widok"
      value={widok}
      onChange={setWidok}
      options={[
        { value: "karty", label: "Karty" },
        { value: "tabela", label: "Tabela" },
      ]}
    />
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="max-[799px]:hidden">
        <ModuleHeader
          title={szablon.name}
          webAction={
            <>
              <Button onClick={() => importRef.current?.()}>Importuj z CSV</Button>
              <Button variant="primary" onClick={() => setDodawanie(true)}>
                <Plus size={16} aria-hidden="true" />
                {szablon.newLabel}
              </Button>
            </>
          }
        />
      </div>
      <div className="flex w-full min-w-0 flex-col gap-4 px-6 pt-6 pb-10 max-[799px]:px-4 max-[799px]:pt-2">
        <div className="max-[799px]:hidden">
          <h1 className="m-0 text-2xl font-semibold tracking-[-0.02em]">{szablon.name}</h1>
          <p className="mt-1 mb-0 text-sm text-muted-foreground">{szablon.desc}</p>
        </div>
        {widok === "tabela" && <div className="max-[799px]:hidden">{przelacznik}</div>}
        {blok && (
          <PageTable
            block={blok}
            today={data.today}
            templateKey="subscriptions"
            title={szablon.name}
            addRowRef={dodajRef}
            importRef={importRef}
            renderWeb={widok === "karty" ? (api) => <SubscriptionTiles api={api} today={data.today} leading={przelacznik} /> : undefined}
            renderPhone={(api) => (
              <MSubs
                title={szablon.name}
                fields={api.fields}
                rows={api.rows}
                allRows={api.allRows}
                today={data.today}
                onNewRow={api.newRow}
                onEditRow={api.editRow}
              />
            )}
          />
        )}
        {dodawanie && blok && (
          <AddSubscriptionDialog
            fields={blok.fields}
            today={data.today}
            onClose={() => setDodawanie(false)}
            onSave={async (values) => (dodajRef.current ? dodajRef.current(values) : false)}
          />
        )}
      </div>
    </div>
  );
}
