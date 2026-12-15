"use client";

// Okno „Nowa strona” (CMPageNew): nazwa, kolor i start z szablonu, od pustej tabeli, z pliku CSV albo z wklejonych linków
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { showLimit } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, SportDialog, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { createPage } from "../actions";
import type { FieldType } from "../fields";
import { detectColumns, initials, MAX_LINKS, PAGE_COLORS, PAGE_GRAY, rowsLabel, splitLinks, typeLabel } from "../page-model";
import type { NewPageInput } from "../schemas";
import { PAGE_TEMPLATE_KEYS, TEMPLATES, type PageTemplateKey } from "../templates";
import { CsvDrop, type CsvFile } from "./csv-drop";
import { TypeIcon } from "./parts";

type Start = NewPageInput["start"];
const STARTY: { start: Start; title: string; desc: string }[] = [
  { start: "tpl", title: "Z szablonu", desc: "Gotowe kolumny do typowych list" },
  { start: "blank", title: "Pusta tabela", desc: "Tylko kolumna „Nazwa”" },
  { start: "csv", title: "Import CSV", desc: "Kolumny i wiersze z arkusza" },
  { start: "paste", title: "Wklej linki", desc: "Każdy link to nowy wiersz" },
];
const NAZWA: { name: string; type: FieldType }[] = [{ name: "Nazwa", type: "text" }];

const LBL = "kk leading-5 text-[#6b6b73]";
const KAFEL = "grid size-11 flex-none place-items-center rounded-[8px] font-mono text-[13px] font-semibold tracking-[.04em] text-white";
// Karta wyboru startu i szablonu
const KARTA =
  "h-auto min-w-0 rounded-[8px] border border-black/10 bg-white text-left font-normal whitespace-normal text-[#18181b] hover:bg-black/[.02] hover:text-[#18181b] focus-visible:shadow-focus data-[state=on]:border-[#18181b] data-[state=on]:text-[#18181b] data-[state=on]:shadow-[0_0_0_1px_#18181b]";

export function NewPageDialog({ open, onOpenChange, start }: { open: boolean; onOpenChange: (open: boolean) => void; start?: Start }) {
  // Każde otwarcie zaczyna od nowa
  return open && <Okno start={start ?? "tpl"} onClose={() => onOpenChange(false)} />;
}

function Okno({ start: poczatek, onClose }: { start: Start; onClose: () => void }) {
  const router = useRouter();
  const { pending, zapisz: wyslij } = useSave();
  const nazwaRef = useRef<HTMLInputElement>(null);
  const linkiRef = useRef<HTMLTextAreaElement>(null);
  const [nazwa, setNazwa] = useState("");
  const [start, setStart] = useState<Start>(poczatek);
  const [szablon, setSzablon] = useState<PageTemplateKey>("films");
  // null = kolor szablonu, a bez szablonu szary (r. 1)
  const [wybranyKolor, setWybranyKolor] = useState<string | null>(null);
  const [plik, setPlik] = useState<CsvFile | null>(null);
  const [wklejone, setWklejone] = useState("");
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");

  const tytul = nazwa.trim() || (start === "tpl" ? TEMPLATES[szablon].name : "");
  const kolor = wybranyKolor ?? (start === "tpl" ? TEMPLATES[szablon].color! : PAGE_GRAY);
  const { links, bad } = splitLinks(wklejone);
  const kolumnyPliku = useMemo(() => (plik ? detectColumns(plik.csv).filter((k) => !k.parent) : null), [plik]);
  const kolumny: { name: string; type: FieldType }[] =
    start === "tpl"
      ? TEMPLATES[szablon].fields
      : start === "csv" && kolumnyPliku
        ? kolumnyPliku
        : start === "paste"
          ? [...NAZWA, { name: "Adres", type: "url" }, { name: "Notatka", type: "text" }]
          : NAZWA;
  const maLink = kolumny.some((k) => k.type === "url");
  const maOpcje = kolumny.some((k) => k.type === "status" || k.type === "select");

  const bladNazwy = tytul ? "" : "Wpisz nazwę strony.";
  const bladPliku = start === "csv" && !plik ? "Wybierz plik CSV." : "";
  const bladLinkow =
    start !== "paste" ? "" : links.length === 0 ? "Wklej co najmniej jeden poprawny link." : links.length > MAX_LINKS ? `Naraz wkleisz najwyżej ${MAX_LINKS} linków.` : "";

  async function utworz() {
    setProba(true);
    setBlad("");
    if (bladNazwy) return nazwaRef.current?.focus();
    if (bladLinkow) return linkiRef.current?.focus();
    if (bladPliku) return;
    const wspolne = { title: tytul, color: kolor };
    const dane: NewPageInput =
      start === "csv" ? { start, ...wspolne, csv: plik!.csv } : start === "paste" ? { start, ...wspolne, links } : start === "tpl" ? { start, ...wspolne, template: szablon } : { start, ...wspolne };
    const w = await wyslij(() => createPage(dane));
    if (!w) return;
    if (!w.ok) {
      // Okno limitu prowadzi do planu, więc to nie może zostać nad nim
      if (showLimit(w)) return onClose();
      return setBlad(w.message);
    }
    toast(`Utworzono stronę „${tytul}”, jest w pasku bocznym w grupie Strony`);
    onClose();
    router.push(`/strony/${w.id}`);
  }

  return (
    <SportDialog
      wide
      kk=":: Strony · nowa tabela"
      title="Nowa strona"
      description="Strona to tabela na rzeczy, które nie potrzebują osobnego modułu. Kolumny zmienisz w każdej chwili."
      pending={pending}
      onClose={onClose}
      info={
        blad ? (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[360px]")}>
            {blad}
          </p>
        ) : (
          <span className="mr-auto text-xs leading-4 text-[#52525b]">Pojawi się w pasku bocznym w grupie „Strony”.</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void utworz()}>
          {!pending ? "Utwórz stronę" : start === "paste" ? "Pobieram nazwy stron…" : "Tworzę…"}
        </Button>
      }
    >
      {/* Góra pól równo; komunikat pod nazwą nie przesuwa kafla i kolorów */}
      <div className="flex flex-none items-start gap-3.5">
        <span aria-hidden="true" className={cn(KAFEL, "mt-[18px]")} style={{ background: kolor }}>
          {initials(tytul || "Nowa strona")}
        </span>
        <label className={cn(FLD, "flex-1")}>
          <span className={LBL}>Nazwa strony</span>
          <Input
            ref={nazwaRef}
            placeholder="np. Pluginy Claude Code"
            value={nazwa}
            maxLength={200}
            onChange={(e) => setNazwa(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              // Bez tego Enter wpisałby się w pole linków, na które przechodzi fokus, i skasował komunikat
              e.preventDefault();
              void utworz();
            }}
            aria-label="Nazwa strony"
            aria-invalid={proba && !!bladNazwy}
            aria-describedby={proba && bladNazwy ? "nazwa-blad" : undefined}
            className="h-9 rounded-[6px] border-black/10 px-2.5 text-sm"
          />
          {proba && bladNazwy && (
            <span id="nazwa-blad" role="alert" className={FERR}>
              {bladNazwy}
            </span>
          )}
        </label>
        <div className={FLD}>
          <span className={LBL}>Kolor</span>
          <ToggleGroup type="single" aria-label="Kolor kafla" value={kolor} onValueChange={(v) => v && setWybranyKolor(v)} spacing={1.5} className="h-9">
            {PAGE_COLORS.map((k) => (
              <ToggleGroupItem
                key={k.color}
                value={k.color}
                aria-label={k.name}
                title={k.name}
                style={{ background: k.color }}
                className="size-6 min-w-0 rounded-[4px] p-0 focus-visible:shadow-focus data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]"
              />
            ))}
          </ToggleGroup>
        </div>
      </div>

      <span className={cn(LBL, "mt-1.5 flex-none")}>Jak zacząć</span>
      <ToggleGroup
        type="single"
        aria-label="Jak zacząć"
        value={start}
        onValueChange={(v) => {
          if (!v) return;
          setStart(v as Start);
          setProba(false);
          setBlad("");
        }}
        spacing={2}
        className="grid w-full flex-none grid-cols-4"
      >
        {STARTY.map((s) => (
          <ToggleGroupItem key={s.start} value={s.start} className={cn(KARTA, "flex-col items-start justify-start gap-0.5 px-3 py-2.5 data-[state=on]:bg-white")}>
            <b className="text-[13.5px] leading-5 font-semibold">{s.title}</b>
            <span className="text-[11.5px] leading-[15px] text-[#6b6b73]">{s.desc}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {start === "tpl" && (
        <>
          <span className={cn(LBL, "mt-1.5 flex-none")}>{`Szablon · ${PAGE_TEMPLATE_KEYS.length}`}</span>
          <ToggleGroup
            type="single"
            aria-label="Szablon"
            value={szablon}
            onValueChange={(v) => {
              if (!v) return;
              setSzablon(v as PageTemplateKey);
              setWybranyKolor(null);
            }}
            spacing={1.5}
            className="grid w-full flex-none grid-cols-2"
          >
            {PAGE_TEMPLATE_KEYS.map((k) => {
              const { name, desc, color } = TEMPLATES[k];
              return (
                <ToggleGroupItem key={k} value={k} className={cn(KARTA, "justify-start gap-2.5 border-black/[.07] p-2 data-[state=on]:bg-[#fafafa]")}>
                  <span aria-hidden="true" className={KAFEL} style={{ background: color }}>
                    {initials(name)}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-[13px] leading-[18px] font-semibold">{name}</b>
                    <span className="truncate text-xs leading-4 text-[#52525b]">{desc}</span>
                  </span>
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </>
      )}

      {start === "csv" && (
        <CsvDrop
          icon={CloudUpload}
          title={plik ? plik.name : "Przeciągnij plik CSV albo kliknij, żeby wybrać"}
          hint={
            plik && kolumnyPliku
              ? `${rowsLabel(plik.csv.rows.length)} · ${plPlural(kolumnyPliku.length, "kolumna rozpoznana", "kolumny rozpoznane", "kolumn rozpoznanych")}: ${[...new Set(kolumnyPliku.map((k) => typeLabel(k.type).toLowerCase()))].join(", ")}`
              : "Pierwszy wiersz to nazwy kolumn. Typy rozpoznamy same."
          }
          error={proba ? bladPliku : ""}
          onFile={setPlik}
        />
      )}

      {start === "paste" && (
        <label className={cn(FLD, "flex-none")}>
          <span className={LBL}>Wklej linki, każdy w nowej linii</span>
          <Textarea
            ref={linkiRef}
            rows={4}
            placeholder={"https://tryhackme.com\nhttps://mobbin.com"}
            value={wklejone}
            onChange={(e) => {
              setWklejone(e.target.value);
              setProba(false);
            }}
            aria-label="Linki"
            aria-invalid={proba && !!bladLinkow}
            aria-describedby="linki-opis"
            className="field-sizing-fixed max-h-60 resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5"
          />
          {proba && bladLinkow ? (
            <span id="linki-opis" role="alert" className={FERR}>
              {bladLinkow}
            </span>
          ) : (
            <span id="linki-opis" className={cn("text-xs leading-4", links.length ? "text-[#2f5239]" : "text-[#52525b]")}>
              {links.length + bad === 0
                ? "Nazwę każdej strony pobierzemy automatycznie."
                : `${plPlural(links.length, "link rozpoznany", "linki rozpoznane", "linków rozpoznanych")}${bad ? ` · ${bad} do poprawy` : ""}${links.length ? ", nazwy pobierzemy ze stron" : ""}`}
            </span>
          )}
        </label>
      )}

      <div className="flex flex-none flex-col gap-2 rounded-[8px] border border-black/[.07] bg-[#fafafa] p-3">
        <span className={cn(LBL, "leading-[14px]")}>{`Kolumny na start · ${kolumny.length}`}</span>
        <ul aria-label="Kolumny na start" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {kolumny.map((k) => (
            <li key={k.name} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-[6px] border border-black/10 bg-white pr-2 pl-1.5 text-[12.5px] font-medium">
              <TypeIcon type={k.type} className="text-[#6b6b73]" />
              <span className="truncate">{k.name}</span>
              <span className="font-mono text-[11px] font-normal text-[#6b6b73]">{typeLabel(k.type).toLowerCase()}</span>
            </li>
          ))}
        </ul>
        <span className="text-xs leading-4 text-[#52525b]">
          {maLink || maOpcje ? `Widoki: Tabela${maLink ? " i Karty" : ""}${maOpcje ? " i Tablica" : ""}` : "Widok: Tabela · więcej widoków pojawi się po dodaniu kolumn"}
        </span>
      </div>
    </SportDialog>
  );
}
