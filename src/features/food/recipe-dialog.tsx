"use client";

// Okno przepisu, nowy i edycja (CMNutritionRecipes, addOn): składniki z bazy, makro liczone na żywo.
// Nowy produkt otwiera się nad tym oknem, więc wpisana treść przepisu zostaje.
import { useEffect, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ETYKIETA, FERR, FLD, POLE, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { AmountField, amountGrams, dec, dominant, fmt, measureHint, numer, startAmount, type Amount } from "./food-ui";
import { plain } from "./library";
import { recipeMacro, times, type FoodData, type FoodIndex, type Meal, type Product, type Recipe } from "./model";
import { ProductDialog } from "./product-dialog";
import { wielka } from "./products-table";
import { saveRecipe, undoSaveRecipe } from "./recipe-actions";
import { LICZBA, MacroBar, RecipeName, skladniki as ileSkladnikow } from "./recipes-table";
import { LiveMacro, MacroName, MealSeg, PortionStepper } from "./to-today-dialog";

type Skladnik = { product: Product; amount: Amount };
const WIERSZ = "grid grid-cols-[minmax(0,1fr)_212px_48px_132px_28px] items-center gap-2.5 border-t border-black/[.07] pr-2 pl-3 first:border-t-0";
const KROPKA = "size-2 flex-none rounded-[2px]";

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
  // null = nowy
  recipe: Recipe | null;
  onSaved: (id: string) => void;
  onClose: () => void;
}) {
  const [nazwa, setNazwa] = useState(recipe?.name ?? "");
  const [meal, setMeal] = useState<Meal>(recipe?.meal ?? "lu");
  const [czas, setCzas] = useState(recipe ? String(recipe.timeMin) : "");
  const [porcje, setPorcje] = useState(recipe?.servings ?? 1);
  const [kroki, setKroki] = useState(recipe?.steps.join("\n") ?? "");
  const [skladniki, setSkladniki] = useState<Skladnik[]>(() =>
    (recipe?.items ?? []).flatMap((i) => {
      const product = index.products.get(i.productId);
      return product ? [{ product, amount: { text: String(i.qty).replace(".", ","), inMeasure: i.inMeasure } }] : [];
    }),
  );
  const [szukane, setSzukane] = useState("");
  const [lista, setLista] = useState({ otwarta: false, aktywny: 0 });
  // Nazwa nowego produktu, gdy jego okno jest otwarte
  const [nowyProdukt, setNowyProdukt] = useState<string | null>(null);
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  // Po dodaniu składnika fokus idzie na jego ilość
  const doIlosci = useRef(false);
  useEffect(() => {
    if (!doIlosci.current) return;
    doIlosci.current = false;
    document.querySelector<HTMLInputElement>("#rd-skladniki > li:last-child input")?.focus();
  }, [skladniki]);

  const tytul = nazwa.trim();
  const zajeta = data.recipes.some((r) => r.id !== recipe?.id && r.name.toLowerCase() === tytul.toLowerCase());
  const bladNazwy = zajeta ? "Taki przepis już jest w bazie." : proba && !tytul ? "Podaj nazwę przepisu." : "";
  const minuty = /^\d+$/.test(czas.trim()) && Number(czas) >= 1 && Number(czas) <= 600 ? Number(czas) : null;
  const wiersze = skladniki.map((s) => ({ ...s, gramy: amountGrams(s.amount, s.product) }));
  const zlaIlosc = wiersze.some((w) => w.gramy === null);
  const bladSkladnikow = zlaIlosc ? "Ilość każdego składnika: od 1 do 2000 g (także po przeliczeniu miary)." : proba && !wiersze.length ? "Dodaj co najmniej jeden składnik z bazy." : "";

  const dobre = wiersze.flatMap((w) => (w.gramy === null ? [] : [{ productId: w.product.id, qty: numer(w.amount.text)!, inMeasure: w.amount.inMeasure }]));
  const m = recipeMacro({ items: dobre, servings: porcje }, new Map(skladniki.map((s) => [s.product.id, s.product])));

  const fraza = plain(szukane.trim());
  // Nazwy zaczynające się od frazy przed resztą
  const podpowiedzi = fraza
    ? library
        .filter((p) => plain(p.name).includes(fraza) && !skladniki.some((s) => s.product.id === p.id))
        .sort((a, b) => Number(plain(b.name).startsWith(fraza)) - Number(plain(a.name).startsWith(fraza)))
        .slice(0, 5)
    : [];
  const otwarta = lista.otwarta && fraza !== "";

  function dodaj(product: Product) {
    setSkladniki([...skladniki, { product, amount: startAmount(product) }]);
    setSzukane("");
    doIlosci.current = true;
  }
  // Ostatnia pozycja listy to nowy produkt
  const wybierz = (i: number) => (i < podpowiedzi.length ? dodaj(podpowiedzi[i]) : setNowyProdukt(wielka(szukane)));

  async function zapisz() {
    setProba(true);
    if (!tytul || zajeta) return document.getElementById("rd-nazwa")?.focus();
    if (minuty === null) return document.getElementById("rd-czas")?.focus();
    if (!wiersze.length) return document.getElementById("rd-szukaj")?.focus();
    if (zlaIlosc) return document.querySelector<HTMLElement>("#rd-skladniki [aria-invalid=true]")?.focus();
    setBlad("");
    const steps = kroki.split("\n").map((k) => k.trim()).filter(Boolean);
    const w = await wyslij(() => saveRecipe(recipe?.id ?? null, { name: tytul, meal, timeMin: minuty, servings: porcje, steps, items: dobre }));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    if (!("undo" in w)) return;
    const { undo } = w;
    undoToast(`Zapisano przepis: ${tytul} · ${fmt(m.kcal)} kcal na porcję`, () => undoSaveRecipe(undo));
    onSaved(undo.id);
    onClose();
  }

  return (
    <>
      <SportDialog
        kk={`:: przepisy · ${recipe ? "edycja" : "nowy"}`}
        title={recipe ? "Edytuj przepis" : "Nowy przepis"}
        description="Wybierz składniki z bazy i wpisz ilość. Kcal i makro policzymy sami."
        className={cn("w-[min(760px,calc(100vw-32px))]", nowyProdukt !== null && "invisible")}
        pending={pending}
        onClose={onClose}
        onEscapeKeyDown={(e) => {
          // Escape zamyka najpierw listę produktów
          if (!otwarta) return;
          e.preventDefault();
          setLista({ ...lista, otwarta: false });
        }}
        actions={
          <Button disabled={pending} onClick={() => void zapisz()}>
            Zapisz przepis
          </Button>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-[minmax(0,1fr)_110px_auto] items-start gap-3">
            <label className={FLD}>
              <span className={ETYKIETA}>Nazwa</span>
              <Input
                id="rd-nazwa"
                placeholder="np. Omlet z twarożkiem"
                aria-label="Nazwa przepisu"
                aria-invalid={Boolean(bladNazwy)}
                aria-describedby={bladNazwy ? "rd-nazwa-blad" : undefined}
                maxLength={120}
                autoComplete="off"
                value={nazwa}
                onChange={(e) => setNazwa(e.target.value)}
                className={cn(POLE, "font-sans")}
              />
              {bladNazwy && (
                <span id="rd-nazwa-blad" role="alert" className={FERR}>
                  {bladNazwy}
                </span>
              )}
            </label>
            <label className={FLD}>
              <span className={ETYKIETA}>Czas</span>
              <span className="relative block">
                <Input
                  id="rd-czas"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label="Czas w minutach"
                  aria-invalid={proba && minuty === null}
                  value={czas}
                  onChange={(e) => setCzas(e.target.value)}
                  className={cn(POLE, "pr-11")}
                />
                <i className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[11.5px] text-muted-foreground not-italic">min</i>
              </span>
              {proba && minuty === null && (
                <span role="alert" className={FERR}>
                  1–600 min.
                </span>
              )}
            </label>
            <div className={FLD}>
              <span className={ETYKIETA}>Porcje</span>
              <PortionStepper label="Porcje z przepisu" less="Mniej porcji w przepisie" more="Więcej porcji w przepisie" min={1} max={8} value={porcje} onChange={setPorcje} />
            </div>
          </div>

          <div className={FLD}>
            <span className={ETYKIETA}>Posiłek</span>
            <MealSeg label="Posiłek" value={meal} onChange={setMeal} item="px-[11px]" />
          </div>

          <div className={FLD}>
            <span className={ETYKIETA}>{`Składniki · ${ileSkladnikow(skladniki.length)} · z bazy produktów`}</span>
            <div className="relative">
              <label className="flex h-9 items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
                <Search aria-hidden="true" className="size-3.5 flex-none" />
                <input
                  id="rd-szukaj"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={otwarta}
                  aria-controls="rd-lista"
                  aria-activedescendant={otwarta ? `rd-opcja-${lista.aktywny}` : undefined}
                  aria-label="Szukaj produktu w bazie"
                  placeholder="Szukaj produktu w bazie, np. jajko"
                  autoComplete="off"
                  value={szukane}
                  onChange={(e) => {
                    setSzukane(e.target.value);
                    setLista({ otwarta: true, aktywny: 0 });
                  }}
                  onFocus={() => setLista({ otwarta: true, aktywny: 0 })}
                  onBlur={() => setLista({ otwarta: false, aktywny: 0 })}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || fraza === "") return;
                    const krok = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                    if (krok) {
                      e.preventDefault();
                      const ile = podpowiedzi.length + 1;
                      setLista(otwarta ? { otwarta: true, aktywny: (lista.aktywny + krok + ile) % ile } : { otwarta: true, aktywny: 0 });
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      if (otwarta) wybierz(lista.aktywny);
                    }
                  }}
                  className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
                />
              </label>
              {otwarta && (
                <div
                  id="rd-lista"
                  role="listbox"
                  aria-label="Produkty z bazy"
                  // Fokus zostaje w polu, więc klik nie zamyka listy przed wyborem
                  onMouseDown={(e) => e.preventDefault()}
                  className="absolute inset-x-0 top-[calc(100%+4px)] z-10 flex flex-col gap-px rounded-[8px] border border-black/[.07] bg-white p-1 shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
                >
                  {podpowiedzi.map((p, i) => (
                    <div
                      key={p.id}
                      id={`rd-opcja-${i}`}
                      role="option"
                      aria-selected={i === lista.aktywny}
                      onMouseMove={() => i !== lista.aktywny && setLista({ otwarta: true, aktywny: i })}
                      onClick={() => wybierz(i)}
                      className="grid h-[34px] cursor-pointer grid-cols-[8px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[6px] px-2.5 text-[13.5px] aria-selected:bg-black/[.04]"
                    >
                      <i aria-hidden="true" className={KROPKA} style={{ background: dominant(p.per100).color }} />
                      <span className="truncate">{p.name}</span>
                      <small className="font-mono text-[11.5px] text-muted-foreground">{`${fmt(p.per100.kcal)} kcal · B ${dec(p.per100.p)} / 100 ${p.unit}`}</small>
                    </div>
                  ))}
                  <div
                    id={`rd-opcja-${podpowiedzi.length}`}
                    role="option"
                    aria-selected={lista.aktywny === podpowiedzi.length}
                    onMouseMove={() => lista.aktywny !== podpowiedzi.length && setLista({ otwarta: true, aktywny: podpowiedzi.length })}
                    onClick={() => wybierz(podpowiedzi.length)}
                    className="grid h-[34px] cursor-pointer grid-cols-[16px_minmax(0,1fr)] items-center gap-2.5 rounded-[6px] px-2.5 text-[13.5px] font-medium text-[#2f5239] aria-selected:bg-black/[.04]"
                  >
                    <Plus aria-hidden="true" className="size-3.5" />
                    <span className="truncate">{podpowiedzi.length ? `Nie ma na liście? Nowy produkt „${szukane.trim()}”` : `Brak w bazie — dodaj produkt „${szukane.trim()}”`}</span>
                  </div>
                </div>
              )}
            </div>

            <ul id="rd-skladniki" aria-label="Składniki przepisu" className={cn("m-0 list-none rounded-[8px] border border-black/[.07] p-0", bladSkladnikow && "border-[#d92d20]")}>
              <li aria-hidden="true" className={cn(WIERSZ, "h-[30px] rounded-t-[8px] bg-[#fafafa] font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase [&>span+span]:text-right")}>
                <span>produkt</span>
                <span>ilość</span>
                <span>kcal</span>
                <span>B · T · W</span>
                <span />
              </li>
              {wiersze.map(({ product: p, amount, gramy }, i) => {
                const w = gramy === null ? null : times(p.per100, gramy / 100);
                const miara = amount.inMeasure && gramy !== null ? `${dec(gramy, 2)} ${p.unit}` : measureHint(p);
                return (
                  <li key={p.id} className={cn(WIERSZ, "h-12")}>
                    <span className="flex min-w-0 items-center gap-2 text-[13.5px]">
                      <i aria-hidden="true" className={KROPKA} style={{ background: dominant(p.per100).color }} />
                      <span className="flex min-w-0 flex-col">
                        <b title={p.name} className="truncate leading-5 font-medium">
                          {p.name}
                        </b>
                        {p.measure && <small className="font-mono text-[11px] leading-[14px] whitespace-nowrap text-muted-foreground">{miara}</small>}
                      </span>
                    </span>
                    <AmountField product={p} value={amount} label={`Ilość: ${p.name}`} onChange={(a) => setSkladniki(skladniki.map((s, j) => (j === i ? { ...s, amount: a } : s)))} />
                    <span className={LICZBA}>{w ? fmt(w.kcal) : "—"}</span>
                    <span className={cn(LICZBA, "text-[11.5px] whitespace-nowrap text-muted-foreground")}>{w ? `${dec(w.p)} · ${dec(w.f)} · ${dec(w.c)}` : `1–2000 ${p.unit}`}</span>
                    <button
                      type="button"
                      aria-label={`Usuń składnik: ${p.name}`}
                      className="grid size-7 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#b42318] focus-visible:shadow-focus"
                      onClick={() => {
                        setSkladniki(skladniki.filter((_, j) => j !== i));
                        document.getElementById("rd-szukaj")?.focus();
                      }}
                    >
                      <X aria-hidden="true" className="size-3.5" />
                    </button>
                  </li>
                );
              })}
              {wiersze.length === 0 && (
                <li className="flex h-[52px] items-center border-t border-black/[.07] px-3 text-[13px] text-[#52525b]">Brak składników. Wyszukaj produkt powyżej — dodamy go z 1 miarą albo 100 g.</li>
              )}
            </ul>
            {bladSkladnikow && (
              <span role="alert" className={FERR}>
                {bladSkladnikow}
              </span>
            )}
          </div>

          <LiveMacro m={wiersze.length ? m : null} kcalLabel="kcal · porcja">
            <span className="flex min-w-0 flex-col gap-[3px] border-l border-black/[.07] px-3 py-2.5">
              <MacroName color={null}>{`proporcje · ${fmt(m.grams * porcje)} g razem`}</MacroName>
              <span className="mt-1.5 block">
                <MacroBar m={m} />
              </span>
            </span>
          </LiveMacro>

          <label className={FLD}>
            <span className={ETYKIETA}>Kroki · każdy w nowej linii</span>
            <Textarea
              aria-label="Kroki przygotowania"
              placeholder="Rozbij jajka…"
              rows={3}
              value={kroki}
              onChange={(e) => setKroki(e.target.value)}
              className="min-h-[78px] resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5"
            />
          </label>

          <div className={FLD}>
            <span className={ETYKIETA}>Podgląd wiersza w tabeli</span>
            <div className="grid h-[54px] grid-cols-[minmax(0,1fr)_60px_44px_44px_44px_58px_62px] items-center gap-x-1 rounded-[8px] border border-dashed border-black/10 pr-3 pl-6">
              <RecipeName name={tytul || "Nowy przepis"} meal={meal} items={skladniki.length} />
              <span className={cn(LICZBA, "font-medium text-[#18181b]")}>{wiersze.length ? fmt(m.kcal) : "—"}</span>
              <span className={LICZBA}>{fmt(m.p)}</span>
              <span className={LICZBA}>{fmt(m.f)}</span>
              <span className={LICZBA}>{fmt(m.c)}</span>
              <span className="pl-2">
                <MacroBar m={m} />
              </span>
              <span className={LICZBA}>{minuty === null ? "— min" : `${minuty} min`}</span>
            </div>
          </div>
          {blad && (
            <span role="alert" className={FERR}>
              {blad}
            </span>
          )}
        </div>
      </SportDialog>
      {nowyProdukt !== null && (
        <ProductDialog
          data={data}
          library={library}
          product={null}
          name={nowyProdukt}
          forRecipe
          onClose={() => setNowyProdukt(null)}
          onSaved={(p) => {
            setSkladniki([...skladniki, { product: p, amount: startAmount(p) }]);
            setSzukane("");
          }}
        />
      )}
    </>
  );
}
