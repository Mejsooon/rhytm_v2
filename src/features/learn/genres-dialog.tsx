"use client";

// Gatunki książek (CMLearnBooks, G, gl, gu): formularz w oknie książki i na liście, lista z edycją w wierszu
// i uzupełnianie książek bez gatunku.
import { useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, FERR, FLD, LBL, POLE, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { deleteGenre, patchBook, restoreGenre, saveGenre } from "./book-actions";
import { BEZ_AUTORA, type Genre, type LearnData } from "./model";
import { GENRE_COLORS } from "./schemas";

// GPAL z makiety, w kolejności GENRE_COLORS
const NAZWY_KOLOROW = ["Szałwia", "Las", "Oliwka", "Żółty", "Pomarańcz", "Cegła", "Róż", "Lawenda", "Niebieski", "Morski", "Piasek", "Grafit"];
// Tyle książek naraz w „Uzupełnij”: po przejęciu bez gatunku mogą być setki, każda z kilkunastoma przyciskami
const PORCJA = 20;

// Okna mają wyższe etykiety i większe chipy niż Sport, jak w Pieniądzach
export const ETYKIETA = cn(LBL, "leading-5");
export const CHIP_OKNA = cn(CHIP, "text-sm font-normal");

const ksiazki = (n: number) => plPlural(n, "książka", "książki", "książek");

export function GenreChip({ genre }: { genre: Genre }) {
  return (
    <ToggleGroupItem value={genre.id} className={cn(CHIP_OKNA, "max-w-full gap-1.5")}>
      <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: genre.color }} />
      <span className="truncate">{genre.name}</span>
    </ToggleGroupItem>
  );
}

// .gf: nazwa i kolor; Escape obsługuje okno, w którym formularz stoi
export function GenreForm({
  genres,
  genre,
  onSaved,
  onCancel,
}: {
  genres: Genre[];
  // null = nowy
  genre: Genre | null;
  // before: stan sprzed zmiany do „Cofnij”
  onSaved: (g: Genre, before?: Genre) => void;
  onCancel: () => void;
}) {
  const [nazwa, setNazwa] = useState(genre?.name ?? "");
  const [kolor, setKolor] = useState(genre?.color ?? GENRE_COLORS.find((k) => !genres.some((g) => g.color === k)) ?? GENRE_COLORS[0]);
  const [proba, setProba] = useState(false);
  const [bladSerwera, setBladSerwera] = useState("");
  const { pending, zapisz: wyslij } = useSave();

  const wpisana = nazwa.trim();
  const mala = wpisana.toLowerCase();
  const bladNazwy =
    wpisana === ""
      ? "Wpisz nazwę gatunku."
      : mala === "bez gatunku" || genres.some((g) => g.id !== genre?.id && g.name.toLowerCase() === mala)
        ? "Taki gatunek już jest."
        : "";
  const blad = (proba && bladNazwy) || bladSerwera;

  async function zapisz() {
    setProba(true);
    if (bladNazwy) return document.getElementById("gf-n")?.focus();
    setBladSerwera("");
    const w = await wyslij(() => saveGenre({ id: genre?.id ?? null, name: wpisana, color: kolor }));
    if (!w) return;
    if (!w.ok) return setBladSerwera(w.message);
    const id = genre?.id ?? ("id" in w ? w.id : undefined);
    if (id !== undefined) onSaved({ id, name: wpisana, color: kolor }, "before" in w ? w.before : undefined);
  }

  return (
    <div className="flex flex-none flex-col gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] p-3">
      <div className={FLD}>
        <label htmlFor="gf-n" className={ETYKIETA}>
          {genre ? "Nazwa gatunku" : "Nowy gatunek"}
        </label>
        <Input
          id="gf-n"
          autoFocus
          autoComplete="off"
          maxLength={40}
          placeholder="np. Reportaż"
          value={nazwa}
          aria-invalid={blad !== ""}
          aria-describedby={blad ? "gf-blad" : undefined}
          onChange={(e) => setNazwa(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void zapisz();
          }}
          className={cn(POLE, "bg-white font-sans")}
        />
        {blad && (
          <span id="gf-blad" role="alert" className={FERR}>
            {blad}
          </span>
        )}
      </div>
      <ToggleGroup type="single" aria-label="Kolor" value={kolor} onValueChange={(v) => v && setKolor(v)} spacing={1.5} className="w-full flex-wrap p-[3px]">
        {GENRE_COLORS.map((hex, i) => {
          const zajety = genres.some((g) => g.color === hex && g.id !== genre?.id);
          return (
            <ToggleGroupItem
              key={hex}
              value={hex}
              aria-label={`${NAZWY_KOLOROW[i]}${zajety ? " (zajęty)" : ""}`}
              className={cn(
                "size-6 min-w-0 rounded-[6px] p-0 transition-[box-shadow,scale] hover:scale-108 focus-visible:opacity-100 data-[state=on]:opacity-100 data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]",
                zajety && "opacity-[.32]",
              )}
              // Kolor inline przebija tło stanu „on” z ToggleGroup
              style={{ background: hex }}
            />
          );
        })}
      </ToggleGroup>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" disabled={pending} onClick={onCancel}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void zapisz()}>
          {genre ? "Zapisz" : "Dodaj"}
        </Button>
      </div>
    </div>
  );
}

export function GenresDialog({ data, onClose }: { data: LearnData; onClose: () => void }) {
  // Otwarty formularz: id gatunku, „nowy” albo nic
  const [formularz, setFormularz] = useState<string | null>(null);
  // Formularz zamknięty przed chwilą: jego przycisk wraca na ekran razem z fokusem
  const [zamkniety, setZamkniety] = useState<string | null>(null);
  const undoToast = useUndoToast();
  const wToku = useRef(new Set<string>());

  function otworz(f: string) {
    setFormularz(f);
    setZamkniety(null);
  }

  function zamknij() {
    setFormularz(null);
    setZamkniety(formularz);
  }

  function zapisany(g: Genre, before?: Genre) {
    zamknij();
    undoToast(`${before ? "Zapisano" : "Dodano"} gatunek „${g.name}”`, () => (before ? saveGenre(before) : deleteGenre(g.id)));
  }

  async function usun(g: Genre, n: number) {
    if (wToku.current.has(g.id)) return;
    wToku.current.add(g.id);
    const w = await deleteGenre(g.id).catch(() => null);
    // Po udanym usunięciu wiersz zaraz zniknie, więc zostaje zablokowany do „Cofnij”
    if (!w?.ok) {
      wToku.current.delete(g.id);
      return void toast.error(w?.message ?? BLAD_ZAPISU);
    }
    undoToast(`Usunięto gatunek „${g.name}”${n > 0 ? ` · ${ksiazki(n)} bez gatunku` : ""}`, () => {
      wToku.current.delete(g.id);
      return restoreGenre(g.id);
    });
  }

  return (
    <SportDialog
      narrow
      title="Gatunki"
      description="Książki z usuniętego gatunku zostają bez gatunku."
      pending={false}
      cancelLabel={null}
      onClose={onClose}
      onEscapeKeyDown={(e) => {
        if (formularz === null) return;
        e.preventDefault();
        zamknij();
      }}
      actions={
        <Button className="px-4" onClick={onClose}>
          Gotowe
        </Button>
      }
    >
      <ul className="m-0 flex flex-none list-none flex-col p-0">
        {data.genres.map((g) => {
          const n = data.books.filter((b) => b.genreId === g.id).length;
          return (
            <li key={g.id} className="border-t border-black/[.07] first:border-t-0">
              {formularz === g.id ? (
                <div className="py-2">
                  <GenreForm genres={data.genres} genre={g} onSaved={zapisany} onCancel={zamknij} />
                </div>
              ) : (
                <div className="flex min-h-11 items-center gap-2.5">
                  <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: g.color }} />
                  <b className="min-w-0 flex-1 truncate text-sm font-medium" title={g.name}>
                    {g.name}
                  </b>
                  <span className="text-xs leading-4 text-[#52525b] tabular-nums">{n > 0 && ksiazki(n)}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edytuj gatunek: ${g.name}`}
                    autoFocus={zamkniety === g.id}
                    onClick={() => otworz(g.id)}
                    className="size-7 rounded-md text-muted-foreground hover:bg-[#f4f4f5] hover:text-[#18181b]"
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Usuń gatunek: ${g.name}`}
                    onClick={() => void usun(g, n)}
                    className="size-7 rounded-md text-muted-foreground hover:bg-[#f4f4f5] hover:text-[#b42318]"
                  >
                    <Trash2 aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {formularz === "nowy" && <GenreForm genres={data.genres} genre={null} onSaved={zapisany} onCancel={zamknij} />}
      {formularz === null && (
        <Button
          size="sm"
          variant="outline"
          className="flex-none self-start border-black/10 bg-white text-[13.5px] has-[>svg]:px-3"
          autoFocus={zamkniety === "nowy"}
          onClick={() => otworz("nowy")}
        >
          <Plus aria-hidden="true" className="size-[13px]" />
          Nowy gatunek
        </Button>
      )}
    </SportDialog>
  );
}

export function FillGenresDialog({ data, onClose }: { data: LearnData; onClose: () => void }) {
  const znany = (id: string | null) => id !== null && data.genres.some((g) => g.id === id);
  // Lista z chwili otwarcia: uzupełniona książka nie znika spod kursora
  const [lista] = useState(() => data.books.filter((b) => !znany(b.genreId)).map((b) => b.id));
  const [ile, setIle] = useState(PORCJA);
  // Wybór widać od razu; nieudany zapis go zdejmuje. Akcje serwera Next wysyła po kolei, więc wygrywa ostatni.
  const [wybory, setWybory] = useState<Record<string, string | null>>({});
  const gatunek = (id: string) => (id in wybory ? wybory[id] : (data.books.find((b) => b.id === id)?.genreId ?? null));
  const zostalo = data.books.filter((b) => !znany(gatunek(b.id))).length;

  async function wybierz(id: string, genreId: string | null) {
    setWybory((w) => ({ ...w, [id]: genreId }));
    const w = await patchBook(id, { genreId }).catch(() => null);
    if (w?.ok) return;
    setWybory((s) => (s[id] === genreId ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== id)) : s));
    toast.error(w?.message ?? BLAD_ZAPISU);
  }

  return (
    <SportDialog
      title="Uzupełnij gatunki"
      description="Wybór zapisuje się od razu. Możesz pominąć dowolną książkę."
      pending={false}
      cancelLabel={null}
      onClose={onClose}
      info={
        <span role="status" className="mr-auto text-xs leading-4 text-[#52525b]">
          {zostalo > 0 ? `Zostało: ${ksiazki(zostalo)}` : "Wszystkie książki mają gatunek."}
        </span>
      }
      actions={
        <Button className="px-4" onClick={onClose}>
          Gotowe
        </Button>
      }
    >
      <ul className="m-0 flex flex-none list-none flex-col p-0">
        {lista.slice(0, ile).map((id) => {
          const b = data.books.find((x) => x.id === id);
          return (
            b && (
              <li key={id} className="flex flex-col gap-2.5 border-t border-black/[.07] py-3.5 first:border-t-0 first:pt-0">
                <div>
                  <b className="block text-sm leading-5 font-medium break-words">{b.title}</b>
                  <span className="block text-xs leading-4 text-[#52525b]">{b.author || BEZ_AUTORA}</span>
                </div>
                <ToggleGroup
                  type="single"
                  aria-label={`Gatunek: ${b.title}`}
                  value={gatunek(id) ?? ""}
                  onValueChange={(v) => void wybierz(id, v || null)}
                  spacing={1.5}
                  className="w-full flex-wrap"
                >
                  {data.genres.map((g) => (
                    <GenreChip key={g.id} genre={g} />
                  ))}
                </ToggleGroup>
              </li>
            )
          );
        })}
      </ul>
      {lista.length > ile && (
        <Button size="sm" variant="outline" className="flex-none self-start border-black/10 bg-white text-[13.5px]" onClick={() => setIle(ile + PORCJA)}>
          {`Pokaż następne (${lista.length - ile})`}
        </Button>
      )}
    </SportDialog>
  );
}
