"use client";

import * as React from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/controls";
import { ModuleHeader } from "@/components/shell/module-header";
import type { LoadedPage } from "@/features/pages/load-page";
import { MSubs } from "@/features/pages/table/mobile/m-subs";
import { PageTable } from "@/features/pages/table/page-table";
import { TEMPLATES } from "@/features/pages/templates";

// Ekran modułu Subskrypcje (S2Table kind="subs", CMSubs): okruszki „Moduły / Subskrypcje”, tytuł i opis,
// 4 stałe karty i tabela. Bez menu strony, bloków edytora i „Usuń tabelę”.
export function SubscriptionsView({ data }: { data: LoadedPage }) {
  const blok = data.blocks.find((b) => b.type === "table");
  const nowyWierszRef = React.useRef<(() => void) | null>(null);
  const szablon = TEMPLATES.subscriptions;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="max-[799px]:hidden">
        <ModuleHeader
          title={szablon.name}
          webParent="Moduły"
          webAction={
            <Button variant="primary" onClick={() => nowyWierszRef.current?.()}>
              <Plus size={16} aria-hidden="true" />
              {szablon.newLabel}
            </Button>
          }
        />
      </div>
      <div className="flex w-full min-w-0 flex-col gap-4 px-6 pt-6 pb-10 max-[799px]:px-4 max-[799px]:pt-2">
        <div className="max-[799px]:hidden">
          <h1 className="m-0 text-2xl font-semibold tracking-[-0.02em]">{szablon.name}</h1>
          <p className="mt-1 mb-0 text-sm text-muted-foreground">{szablon.desc}</p>
        </div>
        {blok && (
          <PageTable
            block={blok}
            today={data.today}
            templateKey="subscriptions"
            title={szablon.name}
            newRowRef={nowyWierszRef}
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
      </div>
    </div>
  );
}
