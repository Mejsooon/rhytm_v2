"use client";

// Okno kategorii (CMMoneyCategory): nazwa, kolor i limit od bieżącego miesiąca, a przy usuwaniu wybór, dokąd przenieść transakcje.
import { useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MIESIACE_DOP } from "@/features/calendar/pl";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, LBL, POLE, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { deleteCategory, restoreCategory, saveCategory, undoCategory } from "./actions";
import { limitOn, parseAmount, type Category, type MoneyData } from "./model";

const ETYKIETA = cn(LBL, "leading-5");
const UWAGA = "text-xs leading-4 text-[#52525b]";
// PAL z makiety, te same kolory co w schemas.ts
const KOLORY: [string, string][] = [
  ["#3f7350", "zielony"],
  ["#2643a8", "granatowy"],
  ["#0e7490", "morski"],
  ["#6366f1", "niebieski"],
  ["#7c3aed", "fioletowy"],
  ["#be185d", "malinowy"],
  ["#c2410c", "ceglany"],
  ["#b45309", "pomarańczowy"],
  ["#a16207", "złoty"],
  ["#4d7c0f", "oliwkowy"],
  ["#475569", "grafitowy"],
  ["#71717a", "szary"],
];

export function CategoryDialog({
  data,
  category,
  onClose,
  onSaved,
}: {
  data: MoneyData;
  // Bez kategorii = nowa
  category?: Category;
  onClose: () => void;
  // Cała kategoria, bo na ekranie pojawi się dopiero po odświeżeniu danych
  onSaved?: (c: Category) => void;
}) {
  const biezacy = data.today.slice(0, 7);
  const [nazwa, setNazwa] = useState(category?.name ?? "");
  const [kolor, setKolor] = useState(
    category?.color ??
      ["#0e7490", "#be185d", "#7c3aed", "#4d7c0f"].find((k) => !data.categories.some((c) => c.color === k)) ??
      "#475569",
  );
  // Limit bieżącego miesiąca, także w zamkniętym: zapis zawsze działa od bieżącego
  const [limit, setLimit] = useState(() => {
    const obecny = category && category.system !== "trip" ? limitOn(data.limits, category.id, biezacy) : null;
    return obecny === null ? "" : String(obecny / 100).replace(".", ",");
  });
  // Krok „Usunąć?” z wyborem kategorii dla transakcji
  const [przenoszenie, setPrzenoszenie] = useState(false);
  const inneId = data.categories.find((c) => c.system === "other")?.id ?? "";
  const [celId, setCelId] = useState(inneId);
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const system = category?.system ?? null;
  const podroze = system === "trip";
  const wpisana = nazwa.trim();
  const zajeta = data.categories.some((c) => c.id !== category?.id && c.name.trim().toLowerCase() === wpisana.toLowerCase());
  const bezLimitu = limit.trim() === "";
  const kwota = parseAmount(limit);
  const zlyLimit = !bezLimitu && (kwota === null || kwota < 1000);
  const bladNazwy = proba && (wpisana === "" || zajeta);
  const bladLimitu = proba && zlyLimit;
  // Ze wszystkich miesięcy, nie tylko z oglądanego
  const n = category ? data.totals.filter((t) => t.categoryId === category.id).reduce((a, t) => a + t.n, 0) : 0;

  async function zapisz() {
    setProba(true);
    if (wpisana === "" || zajeta) return document.getElementById("kat-nazwa")?.focus();
    if (zlyLimit) return document.getElementById("kat-limit")?.focus();
    setBlad("");
    const w = await wyslij(() =>
      // Limit jest w pełnych złotych, jak w okienku limitu
      saveCategory({ id: category?.id, name: wpisana, color: kolor, limit: kwota === null ? null : Math.round(kwota / 100) * 100 }),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const undo = "undo" in w ? w.undo : undefined;
    undoToast(`${category ? "Zapisano" : "Dodano"} kategorię „${wpisana}”`, undo === undefined ? undefined : () => undoCategory(undo));
    if (w.id !== undefined) onSaved?.({ id: w.id, name: wpisana, color: kolor, system });
    onClose();
  }

  async function usun(c: Category) {
    setBlad("");
    const w = await wyslij(() => deleteCategory(c.id, celId));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const moved = "moved" in w ? w.moved : undefined;
    undoToast(
      n > 0
        ? `Usunięto „${c.name}” · ${plPlural(n, "transakcja", "transakcje", "transakcji")} w „${data.categories.find((x) => x.id === celId)?.name}”`
        : `Usunięto kategorię „${c.name}”`,
      moved && (() => restoreCategory(c.id, moved, celId)),
    );
    onClose();
  }

  const poEnterze = (e: KeyboardEvent) => {
    if (e.key === "Enter") void zapisz();
  };
  const bladSerwera = blad && (
    <p role="alert" className={cn(FERR, "flex-none")}>
      {blad}
    </p>
  );

  if (category && przenoszenie) {
    return (
      <SportDialog
        narrow
        title={`Usunąć „${category.name}”?`}
        description={`Ma ${plPlural(n, "transakcję", "transakcje", "transakcji")}. Wybierz, dokąd je przenieść.`}
        pending={pending}
        onClose={onClose}
        cancelLabel="Wróć"
        onCancel={() => {
          setBlad("");
          setPrzenoszenie(false);
        }}
        actions={
          <Button className="bg-[#b42318] px-4 hover:bg-[#912018]" disabled={pending} onClick={() => void usun(category)}>
            Przenieś i usuń
          </Button>
        }
      >
        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Przenieś do</span>
          <ToggleGroup
            type="single"
            aria-label="Przenieś do"
            value={celId}
            onValueChange={(v) => v && setCelId(v)}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {data.categories
              .filter((c) => c.id !== category.id && c.system !== "fixed" && c.system !== "trip")
              .map((c) => (
                <ToggleGroupItem key={c.id} value={c.id} className={cn(CHIP, "max-w-full gap-1.5 text-sm font-normal")}>
                  <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: c.color }} />
                  <span className="truncate">{c.name}</span>
                </ToggleGroupItem>
              ))}
          </ToggleGroup>
        </div>
        {bladSerwera}
      </SportDialog>
    );
  }

  return (
    <SportDialog
      narrow
      title={category ? `Kategoria „${category.name}”` : "Nowa kategoria"}
      description="Kategoria wydatków w budżecie."
      pending={pending}
      onClose={onClose}
      info={
        category &&
        system === null && (
          <Button
            variant="ghost"
            className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]"
            disabled={pending}
            onClick={() => (n > 0 ? setPrzenoszenie(true) : void usun(category))}
          >
            Usuń
          </Button>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {category ? "Zapisz zmiany" : "Dodaj kategorię"}
        </Button>
      }
    >
      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="kat-nazwa" className={ETYKIETA}>Nazwa</label>
        <Input
          id="kat-nazwa"
          autoComplete="off"
          maxLength={40}
          placeholder="np. Zwierzęta"
          value={nazwa}
          disabled={system !== null}
          aria-invalid={bladNazwy}
          aria-describedby={bladNazwy ? "kat-nazwa-blad" : system !== null ? "kat-nazwa-opis" : undefined}
          onChange={(e) => setNazwa(e.target.value)}
          onKeyDown={poEnterze}
          className={cn(POLE, "font-sans disabled:bg-[#fafafa] disabled:text-muted-foreground disabled:opacity-100")}
        />
        {bladNazwy && (
          <span id="kat-nazwa-blad" role="alert" className={FERR}>
            {zajeta ? "Taka kategoria już jest." : "Podaj nazwę kategorii."}
          </span>
        )}
        {system !== null && (
          <span id="kat-nazwa-opis" className={UWAGA}>
            {podroze
              ? "Stała kategoria: zasilają ją opłacone wyjazdy. Zamiast limitu miesiąca ma budżet wyjazdu."
              : system === "fixed"
                ? "Stała kategoria: zasilają ją subskrypcje."
                : "Stała kategoria na wydatki, które nigdzie nie pasują."}
          </span>
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Kolor</span>
        <ToggleGroup
          type="single"
          aria-label="Kolor"
          value={kolor}
          onValueChange={(v) => v && setKolor(v)}
          spacing={1.75}
          className="w-full flex-wrap px-0.5 py-1"
        >
          {KOLORY.map(([hex, opis]) => {
            const zajety = data.categories.some((c) => c.color === hex && c.id !== category?.id);
            return (
              <ToggleGroupItem
                key={hex}
                value={hex}
                aria-label={`Kolor ${opis}${zajety ? " (już używany)" : ""}`}
                className={cn(
                  "size-[25px] min-w-0 rounded-[6px] p-0 transition-[box-shadow] focus-visible:opacity-100 data-[state=on]:opacity-100 data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]",
                  zajety && "opacity-[.32]",
                )}
                // Kolor inline przebija tło stanu „on” z ToggleGroup
                style={{ background: hex }}
              />
            );
          })}
        </ToggleGroup>
        <span className={UWAGA}>Wyblakłe są już zajęte, ale można je wybrać.</span>
      </div>

      {!podroze && (
        <>
          <div className={cn(FLD, "flex-none")}>
            <label htmlFor="kat-limit" className={ETYKIETA}>Limit miesięczny (opcjonalnie)</label>
            <span className="relative block">
              <Input
                id="kat-limit"
                inputMode="decimal"
                autoComplete="off"
                placeholder={system === "fixed" ? "automatyczny" : "bez limitu"}
                value={limit}
                aria-invalid={bladLimitu}
                aria-describedby={bladLimitu ? "kat-limit-blad" : "kat-limit-opis"}
                onChange={(e) => setLimit(e.target.value)}
                onKeyDown={poEnterze}
                className={cn(POLE, "pr-9 font-sans")}
              />
              <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
                {data.currency}
              </i>
            </span>
            {bladLimitu && (
              <span id="kat-limit-blad" role="alert" className={FERR}>
                {`Podaj kwotę od 10 ${data.currency} albo zostaw puste.`}
              </span>
            )}
          </div>
          <span id="kat-limit-opis" className={UWAGA}>
            {`${
              system === "fixed"
                ? "Puste pole: limit liczy się sam z odnowień w tym miesiącu."
                : bezLimitu
                  ? "Bez limitu widać tylko wydaną kwotę, bez paska i ostrzeżeń."
                  : "Limit wchodzi do planu miesiąca i limitu dziennego."
            }${data.month < biezacy ? ` Zmiana działa od ${MIESIACE_DOP[Number(biezacy.slice(5)) - 1]}.` : ""}`}
          </span>
        </>
      )}
      {bladSerwera}
    </SportDialog>
  );
}
