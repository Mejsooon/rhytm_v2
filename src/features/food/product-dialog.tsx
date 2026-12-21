"use client";

// Product dialog (CMNutritionRecipes, prodOn): a new product in two steps, editing in one dialog. Label values per
// 100 g, a warning when kcal do not match, and the measure. A library product is saved for the user only after a
// change.
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StepDialog } from "@/components/step-dialog";
import { FERR, FLD, INPUT, LBL_12 as LABEL, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { dec, fmt, parseNumber } from "./food-ui";
import { MEASURES, type Measure } from "./measures";
import type { FoodData, Product } from "./model";
import { deleteProduct, restoreProduct, saveProduct, undoSaveProduct } from "./product-actions";
import { HINT } from "./to-today-dialog";

const FIELDS = [
  { k: "kcal", label: "kcal", u: "kcal", description: "Kcal na 100", max: 900 },
  { k: "p", label: "Białko", u: "g", description: "Białko na 100", max: 100 },
  { k: "f", label: "Tłuszcz", u: "g", description: "Tłuszcz na 100", max: 100 },
  { k: "c", label: "Węgle", u: "g", description: "Węglowodany na 100", max: 100 },
] as const;
const NO_MEASURE = "bez miary";
const SUFFIX = "pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-xs text-muted-foreground not-italic";

export function ProductDialog({
  data,
  library,
  product,
  name = "",
  forRecipe = false,
  onSaved,
  onClose,
}: {
  data: FoodData;
  library: Product[];
  // null = new
  product: Product | null;
  // The name typed in the search
  name?: string;
  // Opened from the recipe dialog: after saving, the product goes to the ingredients
  forRecipe?: boolean;
  onSaved: (p: Product) => void;
  onClose: () => void;
}) {
  const [nameText, setNameText] = useState(product?.name ?? name);
  const [unit, setUnit] = useState<Product["unit"]>(product?.unit ?? "g");
  const [text, setText] = useState(() => {
    const v = (n: number | undefined) => (n === undefined ? "" : dec(n, 2));
    return { kcal: v(product?.per100.kcal), p: v(product?.per100.p), f: v(product?.per100.f), c: v(product?.per100.c) };
  });
  const [measure, setMeasure] = useState<Measure | null>(product?.measure ?? null);
  const [weight, setWeight] = useState(product?.weight ? dec(product.weight, 2) : "");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  // A new product is added in two steps; editing stays one dialog
  const [step, setStep] = useState(1);
  const inSteps = !product;
  const { pending, save: submit } = useSave();
  const undoToast = useUndoToast();

  const title = nameText.trim();
  const nameTaken = library.some((p) => p.id !== product?.id && p.name.toLowerCase() === title.toLowerCase());
  const nameError = nameTaken ? "Ten produkt już jest w bazie." : tried && !title ? "Podaj nazwę produktu." : "";

  const [kcal, p, f, c] = FIELDS.map((x) => parseNumber(text[x.k]));
  const numbers = kcal !== null && p !== null && f !== null && c !== null ? { kcal, p, f, c } : null;
  // Labels round, so the total may slightly exceed 100 g (the server has the same limit)
  const outOfRange = numbers !== null && (FIELDS.some((x) => numbers[x.k] > x.max) || numbers.p + numbers.f + numbers.c > 100.5);
  const numbersError = outOfRange
    ? `Na 100 ${unit}: kcal do 900, a białko + tłuszcz + węgle razem najwyżej 100 g.`
    : tried && !numbers
      ? "Wpisz kcal i makro jako liczby (np. 4,7)."
      : "";
  const valid = outOfRange ? null : numbers;
  const fromMacro = valid ? 4 * valid.p + 9 * valid.f + 4 * valid.c : 0;
  const difference = valid && fromMacro > 0 ? Math.abs(valid.kcal - fromMacro) / fromMacro : 0;
  const warning = difference > 0.15;

  const grams = parseNumber(weight);
  const badWeight = measure !== null && (grams === null || grams < 1 || grams > 2000);
  const measureWeight = product ? [...data.recipes, ...data.gone.recipes].filter((r) => r.items.some((i) => i.productId === product.id && i.inMeasure)).length : 0;
  const measureError =
    measureWeight > 0 && measure === null
      ? `Tej miary używają przepisy (${measureWeight}). Możesz ją zmienić na inną, ale nie usunąć.`
      : tried && badWeight
        ? `Podaj, ile to ${unit}: od 1 do 2000.`
        : "";

  // Where it is used, so why it cannot be deleted. The plan further ahead is not visible here; the server refuses
  // there.
  const isOwn = product !== null && !product.id.startsWith("lib:");
  const inRecipes = isOwn ? [...data.recipes, ...data.gone.recipes.map((r) => ({ ...r, name: `${r.name} (w Koszu)` }))].filter((r) => r.items.some((i) => i.productId === product.id)) : [];
  const planned = isOwn && data.entries.some((e) => e.productId === product.id && e.status === "plan");
  const usedIn = [...inRecipes.map((r) => r.name), ...(planned ? ["plan posiłków"] : [])];

  const whatOk = Boolean(title) && !nameTaken && !measureError && !badWeight;
  function focusFirstError() {
    const numbers = () => document.getElementById(`np-${FIELDS.find((x) => parseNumber(text[x.k]) === null)?.k ?? "kcal"}`)?.focus();
    if (!title || nameTaken) return document.getElementById("np-name")?.focus();
    // In the edit dialog the numbers stand above the measure
    if (!inSteps && !valid) return numbers();
    if (measureError || badWeight) return document.getElementById("np-weight")?.focus();
    if (!valid) return numbers();
  }
  function next() {
    if (whatOk) {
      setTried(false);
      return setStep(2);
    }
    setTried(true);
    focusFirstError();
  }

  async function save() {
    setTried(true);
    if (!whatOk || !valid) {
      if (inSteps && !whatOk) setStep(1);
      // The step's fields show after the render
      return void setTimeout(focusFirstError);
    }
    setError("");
    const result = await submit(() => saveProduct(product?.id ?? null, { name: title, unit, ...valid, measure, weight: measure && grams }));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    if (!("undo" in result)) return;
    const { undo, recipes = 0 } = result;
    const description = product ? `Zapisano produkt: ${title}${recipes ? ` · przeliczone przepisy: ${recipes}` : ""}` : `Dodano produkt: ${title}${forRecipe ? " · jest już w składnikach" : ""}`;
    // Undo would take the ingredient out of the open recipe
    undoToast(description, forRecipe ? undefined : () => undoSaveProduct(undo));
    onSaved({ id: undo.id, libraryKey: product?.libraryKey ?? null, name: title, unit, per100: valid, measure, weight: measure && grams, aisle: product?.aisle ?? "inne", createdAt: null });
    onClose();
  }

  async function remove() {
    if (!product) return;
    setError("");
    const result = await submit(() => deleteProduct(product.id));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    undoToast(product.libraryKey ? `Usunięto Twoją wersję produktu: ${product.name} · wraca wersja z biblioteki` : `Usunięto produkt: ${product.name}`, () => restoreProduct(product.id));
    onClose();
  }

  const measureFields = (
    <>
      <div className={FLD}>
        <span className={LABEL}>Miara · opcjonalnie</span>
        <ToggleGroup
          type="single"
          aria-label="Miara produktu"
          spacing={1.5}
          value={measure ?? NO_MEASURE}
          onValueChange={(v) => {
            if (!v) return;
            setMeasure(v === NO_MEASURE ? null : (v as Measure));
            if (v !== NO_MEASURE) setTimeout(() => document.getElementById("np-weight")?.focus(), 0);
          }}
          className="w-full flex-wrap gap-1.5"
        >
          {[NO_MEASURE, ...MEASURES].map((m) => (
            <ToggleGroupItem
              key={m}
              value={m}
              className="h-[30px] rounded-[6px] border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-xs hover:bg-black/[.04] hover:text-[#3f3f46] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
            >
              {m}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {measure && (
          <label className="flex items-center gap-2.5 text-[13.5px]">
            {`1 ${measure} to`}
            <span className="relative block w-[120px]">
              <Input
                id="np-weight"
                inputMode="decimal"
                autoComplete="off"
                aria-label="Waga miary"
                aria-invalid={tried && badWeight}
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className={cn(INPUT, "pr-8")}
              />
              <i className={SUFFIX}>{unit}</i>
            </span>
          </label>
        )}
        {measureError && (
          <span role="alert" className={FERR}>
            {measureError}
          </span>
        )}
      </div>
      <span className={HINT}>Miara podpowiada się przy dodawaniu do przepisu i do dziś. Gramy działają zawsze.</span>
    </>
  );
  const whatFields = (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <label className={FLD}>
          <span className={LABEL}>Nazwa</span>
          <Input
            id="np-name"
            data-step-focus
            placeholder="np. Twaróg półtłusty"
            aria-label="Nazwa produktu"
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "np-name-error" : undefined}
            maxLength={80}
            autoComplete="off"
            value={nameText}
            onChange={(e) => setNameText(e.target.value)}
            className={cn(INPUT, "font-sans")}
          />
          {nameError && (
            <span id="np-name-error" role="alert" className={FERR}>
              {nameError}
            </span>
          )}
        </label>
        <div className={FLD}>
          <span className={LABEL}>Wartości na 100</span>
          <ToggleGroup type="single" aria-label="Jednostka" value={unit} onValueChange={(v) => v && setUnit(v as Product["unit"])} className={SEG}>
            <ToggleGroupItem value="g" className={cn(SEG_ITEM, "h-[34px] px-[11px] text-sm")}>
              gramy (g)
            </ToggleGroupItem>
            <ToggleGroupItem value="ml" className={cn(SEG_ITEM, "h-[34px] px-[11px] text-sm")}>
              mililitry (ml)
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
    </>
  );
  const labelFields = (
    <>
      <div className="grid grid-cols-4 gap-2.5">
        {FIELDS.map((x) => {
          const n = parseNumber(text[x.k]);
          return (
            <label key={x.k} className={FLD}>
              <span className={cn(LABEL, "whitespace-nowrap")}>{`${x.label} / 100 ${unit}`}</span>
              <span className="relative block">
                <Input
                  id={`np-${x.k}`}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label={x.description}
                  aria-invalid={text[x.k].trim() ? n === null || n > x.max : tried}
                  value={text[x.k]}
                  onChange={(e) => setText({ ...text, [x.k]: e.target.value })}
                  className={cn(INPUT, "pr-11")}
                />
                <i className={SUFFIX}>{x.u}</i>
              </span>
            </label>
          );
        })}
      </div>
      {numbersError && (
        <span role="alert" className={FERR}>
          {numbersError}
        </span>
      )}
      {warning && valid ? (
        <div role="alert" className="flex flex-col gap-0.5 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[13px] leading-5 text-[#7c2d12]">
          <b className="font-semibold">Kcal nie pasują do makro</b>
          <span>{`Z makro wychodzi ${fmt(fromMacro)} kcal (4·B + 9·T + 4·W), a wpisano ${fmt(valid.kcal)} — różnica ${Math.round(difference * 100)}%. Sprawdź etykietę.`}</span>
        </div>
      ) : (
        <span className={cn("flex items-center gap-2 font-mono text-xs leading-5", valid ? "text-[#2f5239]" : "text-muted-foreground")}>
          <i aria-hidden="true" className={cn("size-2 flex-none rounded-[2px]", valid ? "bg-[#3f7350]" : "bg-[#d4d4d8]")} />
          {valid ? `Zgadza się z makro: 4·B + 9·T + 4·W = ${fmt(fromMacro)} kcal` : "Sprawdzimy, czy kcal pasują do makro (±15%)."}
        </span>
      )}
    </>
  );
  const errors = (
    <>
      {usedIn.length > 0 && (
        <span id="np-used" className={HINT}>
          {`Nie da się go usunąć, bo jest używany: ${usedIn.slice(0, 3).join(", ")}${usedIn.length > 3 ? ` i ${usedIn.length - 3} więcej` : ""}.`}
        </span>
      )}
      {error && (
        <span role="alert" className={FERR}>
          {error}
        </span>
      )}
    </>
  );

  if (inSteps)
    return (
      <StepDialog
        kick="nowy produkt"
        step={step}
        of={2}
        title={step === 1 ? "Co to za produkt?" : "Co jest na etykiecie?"}
        sub={forRecipe && step === 1 ? "Po zapisie wrócisz do przepisu, a produkt trafi do składników." : undefined}
        crumbs={step === 1 ? [] : [`${title} · na 100 ${unit}`]}
        error={error || undefined}
        pending={pending}
        onStep={setStep}
        onClose={onClose}
        actions={
          <Button className="px-4" disabled={pending} onClick={() => (step === 1 ? next() : void save())}>
            {step === 1 ? "Dalej" : warning ? "Zapisz mimo różnicy" : "Zapisz produkt"}
          </Button>
        }
      >
        <div
          className="flex flex-col gap-3.5"
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
            e.preventDefault();
            if (step === 1) next();
            else void save();
          }}
        >
          {step === 1 ? (
            <>
              {whatFields}
              {measureFields}
            </>
          ) : (
            labelFields
          )}
        </div>
      </StepDialog>
    );

  return (
    <SportDialog
      kk=":: baza · edycja"
      title="Edytuj produkt"
      description="Zmiana przeliczy przepisy i zaplanowane posiłki. Zjedzone zostają bez zmian."
      pending={pending}
      onClose={onClose}
      info={
        isOwn && (
          <Button variant="ghost" className="mr-auto px-3 text-[#b42318] hover:text-[#b42318]" disabled={pending || usedIn.length > 0} aria-describedby={usedIn.length ? "np-used" : undefined} onClick={() => void remove()}>
            Usuń produkt
          </Button>
        )
      }
      actions={
        <Button disabled={pending} onClick={() => void save()}>
          {warning ? "Zapisz mimo różnicy" : "Zapisz produkt"}
        </Button>
      }
    >
      <div className="flex flex-col gap-3.5">
        {whatFields}
        {labelFields}
        {measureFields}
        {errors}
      </div>
    </SportDialog>
  );
}
