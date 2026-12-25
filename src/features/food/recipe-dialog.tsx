"use client";

// Recipe dialog (CMNutritionRecipes, addOn): a new recipe in three steps, editing in one dialog. Ingredients from the
// database, live macro. A new product opens over this dialog, so the typed recipe stays.
import { useEffect, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StepDialog } from "@/components/step-dialog";
import { FERR, FLD, INPUT, LBL as LABEL, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { AmountField, dominant } from "./food-ui";
import { amountGrams, dec, fmt, measureHint, parseNumber, startAmount, type Amount } from "./format";
import { plain } from "./library";
import { recipeMacro, times, type FoodData, type FoodIndex, type Meal, type Product, type Recipe } from "./model";
import { ProductDialog } from "./product-dialog";
import { capitalize } from "./products-table";
import { saveRecipe, undoSaveRecipe } from "./recipe-actions";
import { NUMBER, MacroBar, RecipeName, ingredients as ingredientsLabel } from "./recipes-table";
import { LiveMacro, MacroName, MealSeg, PortionStepper } from "./to-today-dialog";

type Ingredient = { product: Product; amount: Amount };
const ROW = "grid grid-cols-[minmax(0,1fr)_212px_48px_132px_28px] items-center gap-2.5 border-t border-black/[.07] pr-2 pl-3 first:border-t-0";
const DOT = "size-2 flex-none rounded-[2px]";

export function RecipeDialog({
  data,
  library,
  index,
  recipe,
  onSaved,
  onClose,
}: {
  data: FoodData;
  library: Product[];
  index: FoodIndex;
  // null = new
  recipe: Recipe | null;
  onSaved: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(recipe?.name ?? "");
  const [meal, setMeal] = useState<Meal>(recipe?.meal ?? "lu");
  const [time, setTime] = useState(recipe ? String(recipe.timeMin) : "");
  const [servings, setServings] = useState(recipe?.servings ?? 1);
  const [stepsText, setStepsText] = useState(recipe?.steps.join("\n") ?? "");
  const [ingredients, setIngredients] = useState<Ingredient[]>(() =>
    (recipe?.items ?? []).flatMap((i) => {
      const product = index.products.get(i.productId);
      return product ? [{ product, amount: { text: String(i.qty).replace(".", ","), inMeasure: i.inMeasure } }] : [];
    }),
  );
  const [search, setSearch] = useState("");
  const [list, setList] = useState({ open: false, active: 0 });
  // The new product's name while its dialog is open
  const [newProduct, setNewProduct] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  // A new recipe is added in three steps; editing stays one dialog
  const [step, setStep] = useState(1);
  const inSteps = !recipe;
  const { pending, save: submit } = useSave();
  const undoToast = useUndoToast();

  // After adding an ingredient focus goes to its amount
  const focusAmount = useRef(false);
  useEffect(() => {
    if (!focusAmount.current) return;
    focusAmount.current = false;
    document.querySelector<HTMLInputElement>("#rd-ingredients > li:last-child input")?.focus();
  }, [ingredients]);

  const title = name.trim();
  const nameTaken = data.recipes.some((r) => r.id !== recipe?.id && r.name.toLowerCase() === title.toLowerCase());
  const nameError = nameTaken ? "Taki przepis już jest w bazie." : tried && !title ? "Podaj nazwę przepisu." : "";
  const minutes = /^\d+$/.test(time.trim()) && Number(time) >= 1 && Number(time) <= 600 ? Number(time) : null;
  const rows = ingredients.map((s) => ({ ...s, grams: amountGrams(s.amount, s.product) }));
  const badAmount = rows.some((row) => row.grams === null);
  const ingredientsError = badAmount ? "Ilość każdego składnika: od 1 do 2000 g (także po przeliczeniu miary)." : tried && !rows.length ? "Dodaj co najmniej jeden składnik z bazy." : "";

  const valid = rows.flatMap((row) => (row.grams === null ? [] : [{ productId: row.product.id, qty: parseNumber(row.amount.text)!, inMeasure: row.amount.inMeasure }]));
  const m = recipeMacro({ items: valid, servings }, new Map(ingredients.map((s) => [s.product.id, s.product])));

  const query = plain(search.trim());
  // Names that start with the query before the rest
  const options = query
    ? library
        .filter((p) => plain(p.name).includes(query) && !ingredients.some((s) => s.product.id === p.id))
        .sort((a, b) => Number(plain(b.name).startsWith(query)) - Number(plain(a.name).startsWith(query)))
        .slice(0, 5)
    : [];
  const open = list.open && query !== "";

  function add(product: Product) {
    setIngredients([...ingredients, { product, amount: startAmount(product) }]);
    setSearch("");
    focusAmount.current = true;
  }
  // The last list item is a new product
  const pick = (i: number) => (i < options.length ? add(options[i]) : setNewProduct(capitalize(search)));

  const whatOk = Boolean(title) && !nameTaken && minutes !== null;
  const fromOk = rows.length > 0 && !badAmount;
  function next() {
    if (step === 1 ? whatOk : fromOk) {
      setTried(false);
      return setStep(step + 1);
    }
    setTried(true);
    focusFirstError();
  }
  function focusFirstError() {
    if (!title || nameTaken) return document.getElementById("rd-name")?.focus();
    if (minutes === null) return document.getElementById("rd-time")?.focus();
    if (!rows.length) return document.getElementById("rd-search")?.focus();
    if (badAmount) return document.querySelector<HTMLElement>("#rd-ingredients [aria-invalid=true]")?.focus();
  }

  async function save() {
    setTried(true);
    if (!whatOk || !fromOk) {
      if (inSteps) setStep(whatOk ? 2 : 1);
      // The step's fields show after the render
      return void setTimeout(focusFirstError);
    }
    setError("");
    const steps = stepsText.split("\n").map((k) => k.trim()).filter(Boolean);
    const result = await submit(() => saveRecipe(recipe?.id ?? null, { name: title, meal, timeMin: minutes, servings, steps, items: valid }));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    if (!("undo" in result)) return;
    const { undo } = result;
    undoToast(`Zapisano przepis: ${title} · ${fmt(m.kcal)} kcal na porcję`, () => undoSaveRecipe(undo));
    onSaved(undo.id);
    onClose();
  }

  const whatFields = (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_110px_auto] items-start gap-3">
        <label className={FLD}>
          <span className={LABEL}>Nazwa</span>
          <Input
            id="rd-name"
            data-step-focus
            placeholder="np. Omlet z twarożkiem"
            aria-label="Nazwa przepisu"
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "rd-name-error" : undefined}
            maxLength={120}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={cn(INPUT, "font-sans")}
          />
          {nameError && (
            <span id="rd-name-error" role="alert" className={FERR}>
              {nameError}
            </span>
          )}
        </label>
        <label className={FLD}>
          <span className={LABEL}>Czas</span>
          <span className="relative block">
            <Input
              id="rd-time"
              inputMode="numeric"
              autoComplete="off"
              aria-label="Czas w minutach"
              aria-invalid={tried && minutes === null}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={cn(INPUT, "pr-11")}
            />
            <i className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-xs text-muted-foreground not-italic">min</i>
          </span>
          {tried && minutes === null && (
            <span role="alert" className={FERR}>
              1–600 min.
            </span>
          )}
        </label>
        <div className={FLD}>
          <span className={LABEL}>Porcje</span>
          <PortionStepper label="Porcje z przepisu" less="Mniej porcji w przepisie" more="Więcej porcji w przepisie" min={1} max={8} value={servings} onChange={setServings} />
        </div>
      </div>

      <div className={FLD}>
        <span className={LABEL}>Posiłek</span>
        <MealSeg label="Posiłek" value={meal} onChange={setMeal} item="px-[11px]" />
      </div>
    </>
  );
  const fromFields = (
    <>
      <div className={FLD}>
        <span className={LABEL}>{`Składniki · ${ingredientsLabel(ingredients.length)} · z bazy produktów`}</span>
        <div className="relative">
          <label className="flex h-9 items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
            <Search aria-hidden="true" className="size-3.5 flex-none" />
            <input
              id="rd-search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls="rd-list"
              aria-activedescendant={open ? `rd-option-${list.active}` : undefined}
              aria-label="Szukaj produktu w bazie"
              placeholder="Szukaj produktu w bazie, np. jajko"
              autoComplete="off"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setList({ open: true, active: 0 });
              }}
              onFocus={() => setList({ open: true, active: 0 })}
              onBlur={() => setList({ open: false, active: 0 })}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || query === "") return;
                const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                if (step) {
                  e.preventDefault();
                  const count = options.length + 1;
                  setList(open ? { open: true, active: (list.active + step + count) % count } : { open: true, active: 0 });
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (open) pick(list.active);
                }
              }}
              className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
            />
          </label>
          {open && (
            <div
              id="rd-list"
              role="listbox"
              aria-label="Produkty z bazy"
              // Focus stays in the field, so a click does not close the list before the choice
              onMouseDown={(e) => e.preventDefault()}
              className="absolute inset-x-0 top-[calc(100%+4px)] z-10 flex flex-col gap-px rounded-[8px] border border-black/[.07] bg-white p-1 shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
            >
              {options.map((p, i) => (
                <div
                  key={p.id}
                  id={`rd-option-${i}`}
                  role="option"
                  aria-selected={i === list.active}
                  onMouseMove={() => i !== list.active && setList({ open: true, active: i })}
                  onClick={() => pick(i)}
                  className="grid h-[34px] cursor-pointer grid-cols-[8px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[6px] px-2.5 text-[13.5px] aria-selected:bg-black/[.04]"
                >
                  <i aria-hidden="true" className={DOT} style={{ background: dominant(p.per100).color }} />
                  <span className="truncate">{p.name}</span>
                  <small className="font-mono text-xs text-muted-foreground">{`${fmt(p.per100.kcal)} kcal · B ${dec(p.per100.p)} / 100 ${p.unit}`}</small>
                </div>
              ))}
              <div
                id={`rd-option-${options.length}`}
                role="option"
                aria-selected={list.active === options.length}
                onMouseMove={() => list.active !== options.length && setList({ open: true, active: options.length })}
                onClick={() => pick(options.length)}
                className="grid h-[34px] cursor-pointer grid-cols-[16px_minmax(0,1fr)] items-center gap-2.5 rounded-[6px] px-2.5 text-[13.5px] font-medium text-[#2f5239] aria-selected:bg-black/[.04]"
              >
                <Plus aria-hidden="true" className="size-3.5" />
                <span className="truncate">{options.length ? `Nie ma na liście? Nowy produkt „${search.trim()}”` : `Brak w bazie — dodaj produkt „${search.trim()}”`}</span>
              </div>
            </div>
          )}
        </div>

        <ul id="rd-ingredients" aria-label="Składniki przepisu" className={cn("m-0 list-none rounded-[8px] border border-black/[.07] p-0", ingredientsError && "border-[#d92d20]")}>
          <li aria-hidden="true" className={cn(ROW, "h-[30px] rounded-t-[8px] bg-[#fafafa] font-mono text-xs tracking-[.07em] text-muted-foreground uppercase [&>span+span]:text-right")}>
            <span>produkt</span>
            <span>ilość</span>
            <span>kcal</span>
            <span>B · T · W</span>
            <span />
          </li>
          {rows.map(({ product: p, amount, grams }, i) => {
            const macro = grams === null ? null : times(p.per100, grams / 100);
            const measure = amount.inMeasure && grams !== null ? `${dec(grams, 2)} ${p.unit}` : measureHint(p);
            return (
              <li key={p.id} className={cn(ROW, "h-12")}>
                <span className="flex min-w-0 items-center gap-2 text-[13.5px]">
                  <i aria-hidden="true" className={DOT} style={{ background: dominant(p.per100).color }} />
                  <span className="flex min-w-0 flex-col">
                    <b title={p.name} className="truncate leading-5 font-medium">
                      {p.name}
                    </b>
                    {p.measure && <small className="font-mono text-xs leading-[14px] whitespace-nowrap text-muted-foreground">{measure}</small>}
                  </span>
                </span>
                <AmountField product={p} value={amount} label={`Ilość: ${p.name}`} onChange={(a) => setIngredients(ingredients.map((s, j) => (j === i ? { ...s, amount: a } : s)))} />
                <span className={NUMBER}>{macro ? fmt(macro.kcal) : "—"}</span>
                <span className={cn(NUMBER, "text-xs whitespace-nowrap text-muted-foreground")}>{macro ? `${dec(macro.p)} · ${dec(macro.f)} · ${dec(macro.c)}` : `1–2000 ${p.unit}`}</span>
                <button
                  type="button"
                  aria-label={`Usuń składnik: ${p.name}`}
                  className="grid size-7 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#b42318] focus-visible:shadow-focus"
                  onClick={() => {
                    setIngredients(ingredients.filter((_, j) => j !== i));
                    document.getElementById("rd-search")?.focus();
                  }}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            );
          })}
          {rows.length === 0 && (
            <li className="flex h-[52px] items-center border-t border-black/[.07] px-3 text-[13px] text-[#52525b]">Brak składników. Wyszukaj produkt powyżej — dodamy go z 1 miarą albo 100 g.</li>
          )}
        </ul>
        {ingredientsError && (
          <span role="alert" className={FERR}>
            {ingredientsError}
          </span>
        )}
      </div>

      <LiveMacro m={rows.length ? m : null} kcalLabel="kcal · porcja">
        <span className="flex min-w-0 flex-col gap-[3px] border-l border-black/[.07] px-3 py-2.5">
          <MacroName color={null}>{`proporcje · ${fmt(m.grams * servings)} g razem`}</MacroName>
          <span className="mt-1.5 block">
            <MacroBar m={m} />
          </span>
        </span>
      </LiveMacro>
    </>
  );
  const howFields = (
    <>
      <label className={FLD}>
        <span className={LABEL}>Kroki · każdy w nowej linii</span>
        <Textarea
          data-step-focus
          aria-label="Kroki przygotowania"
          placeholder="Rozbij jajka…"
          rows={3}
          value={stepsText}
          onChange={(e) => setStepsText(e.target.value)}
          className="min-h-[78px] resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5"
        />
      </label>

      <div className={FLD}>
        <span className={LABEL}>Podgląd wiersza w tabeli</span>
        <div className="grid h-[54px] grid-cols-[minmax(0,1fr)_60px_44px_44px_44px_58px_62px] items-center gap-x-1 rounded-[8px] border border-dashed border-black/10 pr-3 pl-6">
          <RecipeName name={title || "Nowy przepis"} meal={meal} items={ingredients.length} />
          <span className={cn(NUMBER, "font-medium text-[#18181b]")}>{rows.length ? fmt(m.kcal) : "—"}</span>
          <span className={NUMBER}>{fmt(m.p)}</span>
          <span className={NUMBER}>{fmt(m.f)}</span>
          <span className={NUMBER}>{fmt(m.c)}</span>
          <span className="pl-2">
            <MacroBar m={m} />
          </span>
          <span className={NUMBER}>{minutes === null ? "— min" : `${minutes} min`}</span>
        </div>
      </div>
    </>
  );
  const hideUnderProduct = newProduct !== null && "invisible";
  // Escape closes the product list first
  const escape = (e: KeyboardEvent) => {
    if (!open) return;
    e.preventDefault();
    setList({ ...list, open: false });
  };

  return (
    <>
      {inSteps ? (
        <StepDialog
          kick="nowy przepis"
          step={step}
          of={3}
          title={["Co gotujesz?", "Z czego?", "Jak to zrobić?"][step - 1]}
          crumbs={[title, `składniki: ${rows.length}`].slice(0, step - 1)}
          error={error || undefined}
          pending={pending}
          onStep={setStep}
          onClose={onClose}
          onEscapeKeyDown={escape}
          className={cn("w-[min(680px,calc(100vw-32px))]", hideUnderProduct)}
          actions={
            <Button className="px-4" disabled={pending} onClick={() => (step < 3 ? next() : void save())}>
              {step < 3 ? "Dalej" : "Zapisz przepis"}
            </Button>
          }
        >
          <div
            className="flex flex-col gap-3.5"
            onKeyDown={(e) => {
              // Enter in a field goes on, except in the search, where it picks a product
              if (step === 3 || e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || e.target.id === "rd-search") return;
              e.preventDefault();
              next();
            }}
          >
            {[whatFields, fromFields, howFields][step - 1]}
          </div>
        </StepDialog>
      ) : (
        <SportDialog
          kk=":: przepisy · edycja"
          title="Edytuj przepis"
          description="Wybierz składniki z bazy i wpisz ilość. Kcal i makro policzymy sami."
          className={cn("w-[min(760px,calc(100vw-32px))]", hideUnderProduct)}
          pending={pending}
          onClose={onClose}
          onEscapeKeyDown={escape}
          actions={
            <Button disabled={pending} onClick={() => void save()}>
              Zapisz przepis
            </Button>
          }
        >
          <div className="flex flex-col gap-3.5">
            {whatFields}
            {fromFields}
            {howFields}
            {error && (
              <span role="alert" className={FERR}>
                {error}
              </span>
            )}
          </div>
        </SportDialog>
      )}
      {newProduct !== null && (
        <ProductDialog
          data={data}
          library={library}
          product={null}
          name={newProduct}
          forRecipe
          onClose={() => setNewProduct(null)}
          onSaved={(p) => {
            setIngredients([...ingredients, { product: p, amount: startAmount(p) }]);
            setSearch("");
          }}
        />
      )}
    </>
  );
}
