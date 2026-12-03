"use client";

import * as React from "react";
import { Check, ChevronDown, Copy, Trash2 } from "lucide-react";

import { Chip, DatePicker, FormDialog, Switch, type IsoDate } from "@/components/controls";
import { isSecretValue } from "@/features/vault/crypto";
import { cn } from "@/lib/utils";
import { formatValue, normalizeValue, type PageField } from "../../fields";
import type { PageRow } from "../../table-model";
import type { TemplateKey } from "../../templates";
import type { PhoneTableApi } from "../page-table";

// Nagłówek arkusza: rzeczownik modułu; inne moduły dostają tytuł modułu
export const RZECZOWNIK: Partial<Record<TemplateKey, string>> = {
  books: "Książka",
  projects: "Projekt",
  websites: "Strona WWW",
  subscriptions: "Subskrypcja",
};

// Pola edytowane wprost w polu tekstowym (Enter / Escape / blur kończy i zapisuje)
const TEKSTOWE = ["text", "number", "url"];
// Pola edytowane tylko w pełnym arkuszu wiersza (MRowSheet): sekret, kwota cykliczna, data odnowienia
const W_ARKUSZU = ["secret", "recurring", "renewal"];

// Arkusz wiersza na telefonie (MNRowEdit.dc.html): nagłówek z rzeczownikiem modułu i ✕, duży tytuł wiersza,
// karta pól (etykieta po lewej, wartość po prawej). Stuknięcie pola zmienia je w edycję, a każda zmiana od razu
// idzie do `api.updateCell` (bez „Zapisz”). Na dole „Usuń” (toast z „Cofnij” daje tabela) i „Duplikuj”.
export function MRowDetail({
  open,
  noun,
  row,
  fields,
  readOnly,
  today,
  onClose,
  api,
}: {
  open: boolean;
  noun: string;
  row: PageRow | null;
  fields: PageField[];
  readOnly: boolean;
  today: IsoDate;
  onClose: () => void;
  api: Pick<PhoneTableApi, "view" | "updateCell" | "deleteRow" | "duplicateRow" | "editRow">;
}) {
  // Edytowane pole (id) i jego szkic; ref chroni przed drugim zapisem (Enter, a potem blur znikającego pola)
  const [ed, setEd] = React.useState<string | null>(null);
  const [szkic, setSzkic] = React.useState("");
  const edRef = React.useRef<string | null>(null);
  // Inny wiersz albo zamknięcie arkusza: edycja znika
  const [poprzedni, setPoprzedni] = React.useState({ open, id: row?.id });
  if (poprzedni.open !== open || poprzedni.id !== row?.id) {
    setPoprzedni({ open, id: row?.id });
    setEd(null);
  }
  React.useEffect(() => {
    edRef.current = null;
  }, [open, row?.id]);

  function zacznij(f: PageField) {
    if (readOnly || !row) return;
    edRef.current = f.id;
    setEd(f.id);
    const v = normalizeValue(f, row.values[f.id]);
    setSzkic(typeof v === "number" ? String(v).replace(".", ",") : typeof v === "string" ? v : "");
  }

  // Koniec edycji: pole tekstowe zapisuje szkic, lista opcji po prostu się zamyka
  function zakoncz() {
    const f = fields.find((x) => x.id === edRef.current);
    edRef.current = null;
    setEd(null);
    if (f && row && TEKSTOWE.includes(f.type)) void api.updateCell(row, f, szkic);
  }

  function zapisz(f: PageField, v: unknown) {
    if (!row) return;
    edRef.current = null;
    setEd(null);
    void api.updateCell(row, f, v);
  }

  const tytulowe = fields.find((f) => f.isTitle);
  const tytul = row && tytulowe ? formatValue(tytulowe, row.values[tytulowe.id]) || (tytulowe.config.empty_label ?? "Bez tytułu") : "";

  // Pole edycji (.re-in): input 36 px z halo i ciemny „Zapisz” 32 px
  function poleEdycji(f: PageField, duze = false) {
    return (
      <span className={cn("flex min-w-0 items-center gap-1.5", duze && "flex-1")}>
        <input
          type="text"
          autoFocus
          aria-label={f.name}
          value={szkic}
          inputMode={f.type === "number" ? "decimal" : f.type === "url" ? "url" : undefined}
          onChange={(e) => setSzkic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") {
              e.preventDefault();
              zakoncz();
            }
          }}
          onBlur={zakoncz}
          className={cn(
            "h-9 min-w-0 rounded-[9px] border border-ring px-2.5 text-[15px] shadow-halo outline-none",
            duze ? "flex-1 text-xl font-bold" : "w-[170px]",
          )}
        />
        <button
          type="button"
          aria-label="Zapisz"
          // Blur pola przed kliknięciem już zapisał; tu tylko domknięcie, gdy fokus był gdzie indziej
          onClick={zakoncz}
          className="grid size-8 flex-none cursor-pointer place-items-center rounded-[9px] border-0 bg-foreground text-background"
        >
          <Check aria-hidden="true" className="size-4" strokeWidth={3} />
        </button>
      </span>
    );
  }

  return (
    <FormDialog
      open={open && row !== null}
      onOpenChange={(o) => {
        if (o) return;
        // Escape w trakcie edycji kończy edycję, a nie zamyka arkusza
        if (edRef.current) {
          zakoncz();
          return;
        }
        onClose();
      }}
      title={noun}
      titleClassName="max-[799px]:text-[19px] max-[799px]:font-bold"
    >
      {row && (
        <>
          <div className="-mt-1 flex min-h-[52px] items-center">
            {readOnly ? (
              <h3 className="m-0 truncate text-[22px] font-bold">{tytul}</h3>
            ) : tytulowe && ed === tytulowe.id ? (
              poleEdycji(tytulowe, true)
            ) : (
              <button
                type="button"
                onClick={() => tytulowe && zacznij(tytulowe)}
                className="-mr-2 min-w-0 cursor-text truncate rounded-lg border-0 bg-transparent py-1.5 pr-2 text-left text-[22px] font-bold text-foreground hover:bg-panel"
              >
                {tytul}
              </button>
            )}
          </div>
          {!readOnly && (
            <span className="-mt-3 text-xs text-muted-foreground">Dotknij pola, żeby je zmienić. Zmiany zapisują się od razu.</span>
          )}

          <div className="rounded-2xl border border-black/[.08] bg-white px-3.5">
            {fields
              // Pola ukryte w aktywnym widoku znikają też tutaj (tytuł jest wyżej, zawsze)
              .filter((f) => !f.isTitle && !api.view.hiddenFieldIds.includes(f.id))
              .map((f) => {
                const surowa = row.values[f.id];
                const tekst = f.type === "secret" ? (isSecretValue(surowa) ? "••••••••" : "") : formatValue(f, surowa);
                let wartosc: React.ReactNode;

                if (readOnly) {
                  wartosc = <span className="truncate text-[15px] font-medium">{tekst || "—"}</span>;
                } else if (TEKSTOWE.includes(f.type) && ed === f.id) {
                  wartosc = poleEdycji(f);
                } else if ((f.type === "select" || f.type === "status") && ed === f.id) {
                  // Lista opcji: wybór zapisuje i zamyka (zaznaczona opcja zostaje, jak w makiecie)
                  const v = normalizeValue(f, surowa);
                  wartosc = (
                    <span className="flex flex-wrap justify-end gap-1.5 py-2">
                      {(f.config.options ?? []).map((o) => (
                        <Chip key={o.id} selected={v === o.id} onClick={() => zapisz(f, o.id)} className="max-[799px]:h-8">
                          {o.label}
                        </Chip>
                      ))}
                    </span>
                  );
                } else if (f.type === "date") {
                  const v = normalizeValue(f, surowa);
                  wartosc = (
                    <DatePicker
                      value={typeof v === "string" ? v : null}
                      onChange={(d) => zapisz(f, d)}
                      today={today}
                      ariaLabel={f.name}
                      placeholder="—"
                      variant="bare"
                    />
                  );
                } else if (f.type === "rating") {
                  const n = normalizeValue(f, surowa);
                  const ocena = typeof n === "number" ? n : 0;
                  wartosc = (
                    <span role="group" aria-label={f.name} className="-mr-2 inline-flex">
                      {[1, 2, 3, 4, 5].map((k) => (
                        <button
                          key={k}
                          type="button"
                          aria-label={`Ocena ${k} na 5`}
                          aria-pressed={k <= ocena}
                          onClick={() => zapisz(f, ocena === k ? null : k)}
                          className={cn(
                            "size-11 cursor-pointer border-0 bg-transparent p-0 text-xl leading-none",
                            k <= ocena ? "text-foreground" : "text-faint-foreground",
                          )}
                        >
                          ★
                        </button>
                      ))}
                    </span>
                  );
                } else if (f.type === "checkbox") {
                  wartosc = <Switch checked={surowa === true} onChange={(v) => zapisz(f, v)} ariaLabel={f.name} />;
                } else if (W_ARKUSZU.includes(f.type)) {
                  // Sekret i pola Subskrypcji: pokazane tutaj, zmieniane w pełnym arkuszu wiersza
                  wartosc = (
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[15px] font-medium">{tekst || "—"}</span>
                      <button
                        type="button"
                        aria-label={`Edytuj: ${f.name}`}
                        onClick={() => {
                          onClose();
                          api.editRow(row);
                        }}
                        className="h-8 flex-none cursor-pointer rounded-[9px] border border-black/[.12] bg-white px-2.5 text-sm font-medium"
                      >
                        Edytuj
                      </button>
                    </span>
                  );
                } else {
                  wartosc = (
                    <button
                      type="button"
                      aria-label={`${f.name}: ${tekst || "—"}`}
                      onClick={() => zacznij(f)}
                      className="-mr-2 flex min-w-0 cursor-text items-center gap-1 truncate rounded-lg border-0 bg-transparent px-2 py-1.5 text-right text-[15px] font-medium text-foreground hover:bg-panel"
                    >
                      <span className={cn("truncate", !tekst && "text-faint-foreground")}>{tekst || "—"}</span>
                      {(f.type === "select" || f.type === "status") && <ChevronDown aria-hidden="true" className="size-3.5 flex-none" />}
                    </button>
                  );
                }

                return (
                  <div key={f.id} className="flex min-h-[52px] items-center justify-between gap-3 border-b border-black/[.06] last:border-b-0">
                    <span className="flex-none text-sm text-muted-foreground">{f.name}</span>
                    {wartosc}
                  </div>
                );
              })}
          </div>

          {!readOnly && (
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void api.deleteRow(row);
                  onClose();
                }}
                className="inline-flex h-[50px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[14px] border-0 bg-[#fef2f2] text-base font-semibold text-[#b91c1c]"
              >
                <Trash2 aria-hidden="true" className="size-[18px]" /> Usuń
              </button>
              <button
                type="button"
                // Po udanej kopii arkusz wraca do listy (makieta)
                onClick={async () => {
                  if (await api.duplicateRow(row)) onClose();
                }}
                className="inline-flex h-[50px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-black/[.12] bg-white text-base font-semibold text-foreground"
              >
                <Copy aria-hidden="true" className="size-[18px]" /> Duplikuj
              </button>
            </div>
          )}
        </>
      )}
    </FormDialog>
  );
}
