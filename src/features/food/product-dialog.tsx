"use client";

// Okno produktu (CMNutritionRecipes, prodOn): wartości z etykiety na 100 g, ostrzeżenie przy niepasujących kcal i miara.
// Produkt z biblioteki zapisuje się u użytkownika dopiero po zmianie.
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ETYKIETA, FERR, FLD, POLE, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { dec, fmt, numer } from "./food-ui";
import { MEASURES, type Measure } from "./measures";
import type { FoodData, Product } from "./model";
import { deleteProduct, restoreProduct, saveProduct, undoSaveProduct } from "./product-actions";
import { HINT } from "./to-today-dialog";

const POLA = [
  { k: "kcal", nazwa: "kcal", u: "kcal", opis: "Kcal na 100", max: 900 },
  { k: "p", nazwa: "Białko", u: "g", opis: "Białko na 100", max: 100 },
  { k: "f", nazwa: "Tłuszcz", u: "g", opis: "Tłuszcz na 100", max: 100 },
  { k: "c", nazwa: "Węgle", u: "g", opis: "Węglowodany na 100", max: 100 },
] as const;
const BEZ_MIARY = "bez miary";
const SUFIKS = "pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[11.5px] text-muted-foreground not-italic";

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
  // null = nowy
  product: Product | null;
  // Nazwa wpisana w wyszukiwarce
  name?: string;
  // Otwarte z okna przepisu: po zapisie produkt trafia do składników
  forRecipe?: boolean;
  onSaved: (p: Product) => void;
  onClose: () => void;
}) {
  const [nazwa, setNazwa] = useState(product?.name ?? name);
  const [unit, setUnit] = useState<Product["unit"]>(product?.unit ?? "g");
  const [tekst, setTekst] = useState(() => {
    const v = (n: number | undefined) => (n === undefined ? "" : dec(n, 2));
    return { kcal: v(product?.per100.kcal), p: v(product?.per100.p), f: v(product?.per100.f), c: v(product?.per100.c) };
  });
  const [miara, setMiara] = useState<Measure | null>(product?.measure ?? null);
  const [waga, setWaga] = useState(product?.weight ? dec(product.weight, 2) : "");
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const tytul = nazwa.trim();
  const zajeta = library.some((p) => p.id !== product?.id && p.name.toLowerCase() === tytul.toLowerCase());
  const bladNazwy = zajeta ? "Ten produkt już jest w bazie." : proba && !tytul ? "Podaj nazwę produktu." : "";

  const [kcal, p, f, c] = POLA.map((x) => numer(tekst[x.k]));
  const liczby = kcal !== null && p !== null && f !== null && c !== null ? { kcal, p, f, c } : null;
  // Etykiety zaokrąglają, więc suma może minimalnie przekroczyć 100 g (ten sam próg ma serwer)
  const pozaZakresem = liczby !== null && (POLA.some((x) => liczby[x.k] > x.max) || liczby.p + liczby.f + liczby.c > 100.5);
  const bladLiczb = pozaZakresem
    ? `Na 100 ${unit}: kcal do 900, a białko + tłuszcz + węgle razem najwyżej 100 g.`
    : proba && !liczby
      ? "Wpisz kcal i makro jako liczby (np. 4,7)."
      : "";
  const dobre = pozaZakresem ? null : liczby;
  const zMakro = dobre ? 4 * dobre.p + 9 * dobre.f + 4 * dobre.c : 0;
  const roznica = dobre && zMakro > 0 ? Math.abs(dobre.kcal - zMakro) / zMakro : 0;
  const ostrzezenie = roznica > 0.15;

  const gramy = numer(waga);
  const zlaWaga = miara !== null && (gramy === null || gramy < 1 || gramy > 2000);
  const wMierze = product ? [...data.recipes, ...data.gone.recipes].filter((r) => r.items.some((i) => i.productId === product.id && i.inMeasure)).length : 0;
  const bladMiary =
    wMierze > 0 && miara === null
      ? `Tej miary używają przepisy (${wMierze}). Możesz ją zmienić na inną, ale nie usunąć.`
      : proba && zlaWaga
        ? `Podaj, ile to ${unit}: od 1 do 2000.`
        : "";

  // Gdzie jest używany, więc czemu nie da się go usunąć. Dalszego planu tu nie widać, tam odmówi serwer.
  const wlasny = product !== null && !product.id.startsWith("lib:");
  const wPrzepisach = wlasny ? [...data.recipes, ...data.gone.recipes.map((r) => ({ ...r, name: `${r.name} (w Koszu)` }))].filter((r) => r.items.some((i) => i.productId === product.id)) : [];
  const wPlanie = wlasny && data.entries.some((e) => e.productId === product.id && e.status === "plan");
  const uzywany = [...wPrzepisach.map((r) => r.name), ...(wPlanie ? ["plan posiłków"] : [])];

  async function zapisz() {
    setProba(true);
    if (!tytul || zajeta) return document.getElementById("np-nazwa")?.focus();
    if (!dobre) return document.getElementById(`np-${POLA.find((x) => numer(tekst[x.k]) === null)?.k ?? "kcal"}`)?.focus();
    if (bladMiary || zlaWaga) return document.getElementById("np-waga")?.focus();
    setBlad("");
    const w = await wyslij(() => saveProduct(product?.id ?? null, { name: tytul, unit, ...dobre, measure: miara, weight: miara && gramy }));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    if (!("undo" in w)) return;
    const { undo, recipes = 0 } = w;
    const opis = product ? `Zapisano produkt: ${tytul}${recipes ? ` · przeliczone przepisy: ${recipes}` : ""}` : `Dodano produkt: ${tytul}${forRecipe ? " · jest już w składnikach" : ""}`;
    // Cofnięcie zabrałoby składnik z otwartego przepisu
    undoToast(opis, forRecipe ? undefined : () => undoSaveProduct(undo));
    onSaved({ id: undo.id, libraryKey: product?.libraryKey ?? null, name: tytul, unit, per100: dobre, measure: miara, weight: miara && gramy, aisle: product?.aisle ?? "inne", createdAt: null });
    onClose();
  }

  async function usun() {
    if (!product) return;
    setBlad("");
    const w = await wyslij(() => deleteProduct(product.id));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    undoToast(product.libraryKey ? `Usunięto Twoją wersję produktu: ${product.name} · wraca wersja z biblioteki` : `Usunięto produkt: ${product.name}`, () => restoreProduct(product.id));
    onClose();
  }

  return (
    <SportDialog
      kk={`:: baza · ${product ? "edycja" : "nowy produkt"}`}
      title={product ? "Edytuj produkt" : "Nowy produkt"}
      description={
        product
          ? "Zmiana przeliczy przepisy i zaplanowane posiłki. Zjedzone zostają bez zmian."
          : forRecipe
            ? "Po zapisie wrócisz do przepisu, a produkt trafi do składników."
            : "Wartości z etykiety, na 100 g albo 100 ml."
      }
      pending={pending}
      onClose={onClose}
      info={
        wlasny && (
          <Button variant="ghost" className="mr-auto px-3 text-[#b42318] hover:text-[#b42318]" disabled={pending || uzywany.length > 0} aria-describedby={uzywany.length ? "np-uzywany" : undefined} onClick={() => void usun()}>
            Usuń produkt
          </Button>
        )
      }
      actions={
        <Button disabled={pending} onClick={() => void zapisz()}>
          {ostrzezenie ? "Zapisz mimo różnicy" : "Zapisz produkt"}
        </Button>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <label className={FLD}>
            <span className={ETYKIETA}>Nazwa</span>
            <Input
              id="np-nazwa"
              placeholder="np. Twaróg półtłusty"
              aria-label="Nazwa produktu"
              aria-invalid={Boolean(bladNazwy)}
              aria-describedby={bladNazwy ? "np-nazwa-blad" : undefined}
              maxLength={80}
              autoComplete="off"
              value={nazwa}
              onChange={(e) => setNazwa(e.target.value)}
              className={cn(POLE, "font-sans")}
            />
            {bladNazwy && (
              <span id="np-nazwa-blad" role="alert" className={FERR}>
                {bladNazwy}
              </span>
            )}
          </label>
          <div className={FLD}>
            <span className={ETYKIETA}>Wartości na 100</span>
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

        <div className="grid grid-cols-4 gap-2.5">
          {POLA.map((x) => {
            const n = numer(tekst[x.k]);
            return (
              <label key={x.k} className={FLD}>
                <span className={cn(ETYKIETA, "whitespace-nowrap")}>{`${x.nazwa} / 100 ${unit}`}</span>
                <span className="relative block">
                  <Input
                    id={`np-${x.k}`}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={x.opis}
                    aria-invalid={tekst[x.k].trim() ? n === null || n > x.max : proba}
                    value={tekst[x.k]}
                    onChange={(e) => setTekst({ ...tekst, [x.k]: e.target.value })}
                    className={cn(POLE, "pr-11")}
                  />
                  <i className={SUFIKS}>{x.u}</i>
                </span>
              </label>
            );
          })}
        </div>
        {bladLiczb && (
          <span role="alert" className={FERR}>
            {bladLiczb}
          </span>
        )}
        {ostrzezenie && dobre ? (
          <div role="alert" className="flex flex-col gap-0.5 rounded-[6px] border border-[#fbd9bd] bg-[#fff7ed] px-3 py-2.5 text-[13px] leading-5 text-[#7c2d12]">
            <b className="font-semibold">Kcal nie pasują do makro</b>
            <span>{`Z makro wychodzi ${fmt(zMakro)} kcal (4·B + 9·T + 4·W), a wpisano ${fmt(dobre.kcal)} — różnica ${Math.round(roznica * 100)}%. Sprawdź etykietę.`}</span>
          </div>
        ) : (
          <span className={cn("flex items-center gap-2 font-mono text-[11.5px] leading-5", dobre ? "text-[#2f5239]" : "text-muted-foreground")}>
            <i aria-hidden="true" className={cn("size-2 flex-none rounded-[2px]", dobre ? "bg-[#3f7350]" : "bg-[#d4d4d8]")} />
            {dobre ? `Zgadza się z makro: 4·B + 9·T + 4·W = ${fmt(zMakro)} kcal` : "Sprawdzimy, czy kcal pasują do makro (±15%)."}
          </span>
        )}

        <div className={FLD}>
          <span className={ETYKIETA}>Miara · opcjonalnie</span>
          <ToggleGroup
            type="single"
            aria-label="Miara produktu"
            spacing={1.5}
            value={miara ?? BEZ_MIARY}
            onValueChange={(v) => {
              if (!v) return;
              setMiara(v === BEZ_MIARY ? null : (v as Measure));
              if (v !== BEZ_MIARY) setTimeout(() => document.getElementById("np-waga")?.focus(), 0);
            }}
            className="w-full flex-wrap gap-1.5"
          >
            {[BEZ_MIARY, ...MEASURES].map((m) => (
              <ToggleGroupItem
                key={m}
                value={m}
                className="h-[30px] rounded-[6px] border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-xs hover:bg-black/[.04] hover:text-[#3f3f46] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
              >
                {m}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {miara && (
            <label className="flex items-center gap-2.5 text-[13.5px]">
              {`1 ${miara} to`}
              <span className="relative block w-[120px]">
                <Input
                  id="np-waga"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label="Waga miary"
                  aria-invalid={proba && zlaWaga}
                  value={waga}
                  onChange={(e) => setWaga(e.target.value)}
                  className={cn(POLE, "pr-8")}
                />
                <i className={SUFIKS}>{unit}</i>
              </span>
            </label>
          )}
          {bladMiary && (
            <span role="alert" className={FERR}>
              {bladMiary}
            </span>
          )}
        </div>
        <span className={HINT}>Miara podpowiada się przy dodawaniu do przepisu i do dziś. Gramy działają zawsze.</span>
        {uzywany.length > 0 && (
          <span id="np-uzywany" className={HINT}>
            {`Nie da się go usunąć, bo jest używany: ${uzywany.slice(0, 3).join(", ")}${uzywany.length > 3 ? ` i ${uzywany.length - 3} więcej` : ""}.`}
          </span>
        )}
        {blad && (
          <span role="alert" className={FERR}>
            {blad}
          </span>
        )}
      </div>
    </SportDialog>
  );
}
