"use client";

import { useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, LBL, INPUT, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { deleteCategory, restoreCategory, saveCategory, undoCategory } from "./actions";
import { limitOn, parseAmount, type Category, type MoneyData } from "./model";

const LABEL = cn(LBL, "leading-5");
const HINT = "text-xs leading-4 text-[#52525b]";
// PAL from the mockup, the same colors as in schemas.ts
const COLORS: [string, string][] = [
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
  category?: Category;
  onClose: () => void;
  // The whole category, because the screen gets it only after a data refresh
  onSaved?: (c: Category) => void;
}) {
  const currentMonth = data.today.slice(0, 7);
  const [name, setName] = useState(category?.name ?? "");
  const [color, setColor] = useState(
    category?.color ??
      ["#0e7490", "#be185d", "#7c3aed", "#4d7c0f"].find((hex) => !data.categories.some((c) => c.color === hex)) ??
      "#475569",
  );
  // The current month's limit, also in a closed one: saving always applies from the current month
  const [limit, setLimit] = useState(() => {
    const currentLimit = category && category.system !== "trip" ? limitOn(data.limits, category.id, currentMonth) : null;
    return currentLimit === null ? "" : String(currentLimit / 100).replace(".", ",");
  });
  const [moving, setMoving] = useState(false);
  const otherId = data.categories.find((c) => c.system === "other")?.id ?? "";
  const [targetId, setTargetId] = useState(otherId);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const system = category?.system ?? null;
  const isTravel = system === "trip";
  const trimmed = name.trim();
  const taken = data.categories.some((c) => c.id !== category?.id && c.name.trim().toLowerCase() === trimmed.toLowerCase());
  const noLimit = limit.trim() === "";
  const amount = parseAmount(limit);
  const limitInvalid = !noLimit && (amount === null || amount < 1000);
  const nameError = tried && (trimmed === "" || taken);
  const limitError = tried && limitInvalid;
  // From all months, not only the viewed one
  const n = category ? data.totals.filter((t) => t.categoryId === category.id).reduce((a, t) => a + t.n, 0) : 0;

  async function save() {
    setTried(true);
    if (trimmed === "" || taken) return document.getElementById("category-name")?.focus();
    if (limitInvalid) return document.getElementById("category-limit")?.focus();
    setError("");
    const result = await send(() =>
      // The limit is in whole zloty, as in the limit popover
      saveCategory({ id: category?.id, name: trimmed, color, limit: amount === null ? null : Math.round(amount / 100) * 100 }),
    );
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const undo = "undo" in result ? result.undo : undefined;
    undoToast(`${category ? "Zapisano" : "Dodano"} kategorię „${trimmed}”`, undo === undefined ? undefined : () => undoCategory(undo));
    if (result.id !== undefined) onSaved?.({ id: result.id, name: trimmed, color, system });
    onClose();
  }

  async function remove(c: Category) {
    setError("");
    const result = await send(() => deleteCategory(c.id, targetId));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const moved = "moved" in result ? result.moved : undefined;
    undoToast(
      n > 0
        ? `Usunięto „${c.name}” · ${plPlural(n, "transakcja", "transakcje", "transakcji")} w „${data.categories.find((x) => x.id === targetId)?.name}”`
        : `Usunięto kategorię „${c.name}”`,
      moved && (() => restoreCategory(c.id, moved, targetId)),
    );
    onClose();
  }

  const onEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") void save();
  };
  const serverError = error && (
    <p role="alert" className={cn(FERR, "flex-none")}>
      {error}
    </p>
  );

  if (category && moving) {
    return (
      <SportDialog
        narrow
        title={`Usunąć „${category.name}”?`}
        description={`Ma ${plPlural(n, "transakcję", "transakcje", "transakcji")}. Wybierz, dokąd je przenieść.`}
        pending={pending}
        onClose={onClose}
        cancelLabel="Wróć"
        onCancel={() => {
          setError("");
          setMoving(false);
        }}
        actions={
          <Button className="bg-[#b42318] px-4 hover:bg-[#912018]" disabled={pending} onClick={() => void remove(category)}>
            Przenieś i usuń
          </Button>
        }
      >
        <div className={cn(FLD, "flex-none")}>
          <span className={LABEL}>Przenieś do</span>
          <ToggleGroup
            type="single"
            aria-label="Przenieś do"
            value={targetId}
            onValueChange={(v) => v && setTargetId(v)}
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
        {serverError}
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
            onClick={() => (n > 0 ? setMoving(true) : void remove(category))}
          >
            Usuń
          </Button>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          {category ? "Zapisz zmiany" : "Dodaj kategorię"}
        </Button>
      }
    >
      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="category-name" className={LABEL}>Nazwa</label>
        <Input
          id="category-name"
          autoComplete="off"
          maxLength={40}
          placeholder="np. Zwierzęta"
          value={name}
          disabled={system !== null}
          aria-invalid={nameError}
          aria-describedby={nameError ? "category-name-error" : system !== null ? "category-name-hint" : undefined}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onEnter}
          className={cn(INPUT, "font-sans disabled:bg-[#fafafa] disabled:text-muted-foreground disabled:opacity-100")}
        />
        {nameError && (
          <span id="category-name-error" role="alert" className={FERR}>
            {taken ? "Taka kategoria już jest." : "Podaj nazwę kategorii."}
          </span>
        )}
        {system !== null && (
          <span id="category-name-hint" className={HINT}>
            {isTravel
              ? "Stała kategoria: zasilają ją opłacone wyjazdy. Zamiast limitu miesiąca ma budżet wyjazdu."
              : system === "fixed"
                ? "Stała kategoria: zasilają ją subskrypcje."
                : "Stała kategoria na wydatki, które nigdzie nie pasują."}
          </span>
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Kolor</span>
        <ToggleGroup
          type="single"
          aria-label="Kolor"
          value={color}
          onValueChange={(v) => v && setColor(v)}
          spacing={1.75}
          className="w-full flex-wrap px-0.5 py-1"
        >
          {COLORS.map(([hex, label]) => {
            const busy = data.categories.some((c) => c.color === hex && c.id !== category?.id);
            return (
              <ToggleGroupItem
                key={hex}
                value={hex}
                aria-label={`Kolor ${label}${busy ? " (już używany)" : ""}`}
                className={cn(
                  "size-[25px] min-w-0 rounded-[6px] p-0 transition-[box-shadow] focus-visible:opacity-100 data-[state=on]:opacity-100 data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]",
                  busy && "opacity-[.32]",
                )}
                // The inline color beats the "on" background from ToggleGroup
                style={{ background: hex }}
              />
            );
          })}
        </ToggleGroup>
        <span className={HINT}>Wyblakłe są już zajęte, ale można je wybrać.</span>
      </div>

      {!isTravel && (
        <>
          <div className={cn(FLD, "flex-none")}>
            <label htmlFor="category-limit" className={LABEL}>Limit miesięczny (opcjonalnie)</label>
            <span className="relative block">
              <Input
                id="category-limit"
                inputMode="decimal"
                autoComplete="off"
                placeholder={system === "fixed" ? "automatyczny" : "bez limitu"}
                value={limit}
                aria-invalid={limitError}
                aria-describedby={limitError ? "category-limit-error" : "category-limit-hint"}
                onChange={(e) => setLimit(e.target.value)}
                onKeyDown={onEnter}
                className={cn(INPUT, "pr-9 font-sans")}
              />
              <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
                {data.currency}
              </i>
            </span>
            {limitError && (
              <span id="category-limit-error" role="alert" className={FERR}>
                {`Podaj kwotę od 10 ${data.currency} albo zostaw puste.`}
              </span>
            )}
          </div>
          <span id="category-limit-hint" className={HINT}>
            {`${
              system === "fixed"
                ? "Puste pole: limit liczy się sam z odnowień w tym miesiącu."
                : noLimit
                  ? "Bez limitu widać tylko wydaną kwotę, bez paska i ostrzeżeń."
                  : "Limit wchodzi do planu miesiąca i limitu dziennego."
            }${data.month < currentMonth ? ` Zmiana działa od ${MONTHS_GENITIVE[Number(currentMonth.slice(5)) - 1]}.` : ""}`}
          </span>
        </>
      )}
      {serverError}
    </SportDialog>
  );
}
