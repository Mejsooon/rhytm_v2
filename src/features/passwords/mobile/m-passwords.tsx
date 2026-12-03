"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Check, ChevronLeft, Copy, Lock, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/controls";
import { rowsForm } from "@/features/pages/rows-label";
import type { PhoneTableApi } from "@/features/pages/table/page-table";
import { isSecretValue } from "@/features/vault/crypto";
import { useVault } from "@/features/vault/vault-provider";
import { cn } from "@/lib/utils";
import { CategoriesPopover } from "../categories-popover";
import { MPasswordDetail } from "./m-password-detail";

// Kolory inicjałów z makiety; serwis dostaje kolor z prostego hasha nazwy
const KOLORY = ["#18181b", "#15803d", "#1d4ed8", "#0369a1", "#1e3a8a", "#7f1d1d", "#6366f1", "#c2410c"];

// Moduł Hasła na telefonie (MNPasswords.dc.html): nagłówek („Wstecz”, „Zablokuj sejf”, czarny „+”), tytuł z podpisem
// i odliczaniem do blokady, szukajka „Szukaj w sejfie” (tylko jawne pola), chipy Kategorii z liczbami, żółty baner
// słabych haseł (reguła jak w `moduleKpis`) i lista z kopiowaniem hasła. Stuknięcie wiersza otwiera MPasswordDetail.
// Dane i akcje z PageTable (`renderPhone`, jeden magazyn z tabelą webu); `rows` to wiersze aktywnego widoku.
// Teksty jawne nie trafiają do stanu listy: sprawdzenie słabych haseł zostawia tylko id wierszy.
export function MPasswords({
  api,
  timezone,
}: {
  api: Pick<
    PhoneTableApi,
    | "fields"
    | "rows"
    | "allRows"
    | "view"
    | "patchView"
    | "readOnly"
    | "createOption"
    | "removeOption"
    | "newRow"
    | "editRow"
    | "updateCell"
    | "planClipboardClear"
    | "today"
  >;
  // Strefa z profilu do „Zmienione” w szczegółach
  timezone: string;
}) {
  const vault = useVault();
  const decrypt = vault.decrypt;
  const odblokowany = vault.status === "odblokowany";
  const [szukaj, setSzukaj] = React.useState("");
  const [kategoriaId, setKategoriaId] = React.useState<string | null>(null);
  // Wiersz w szczegółach i wiersz ze świeżo skopiowanym hasłem (ikona ✓ na 2 s)
  const [wybrany, setWybrany] = React.useState<string | null>(null);
  const [skopiowany, setSkopiowany] = React.useState<string | null>(null);
  // Id słabych haseł razem z kluczem wierszy, z których powstały (po zmianie wierszy stary wynik się nie liczy)
  const [slabe, setSlabe] = React.useState<{ dla: string; ids: string[] } | null>(null);

  const statusRef = React.useRef(vault.status);
  React.useEffect(() => {
    statusRef.current = vault.status;
  }, [vault.status]);

  // `rows` (aktywny widok) tylko dla listy; baner, chipy, szukanie wiersza i szczegóły widzą wszystkie hasła
  const { fields, rows, allRows } = api;
  const tytulowe = fields.find((f) => f.isTitle);
  const loginPole = fields.find((f) => f.name === "Login");
  const hasloPole = fields.find((f) => f.name === "Hasło" && f.type === "secret");
  const kategoriaPole = fields.find((f) => f.name === "Kategoria" && f.type === "select");
  const opcje = kategoriaPole?.config.options ?? [];
  const wybrana = opcje.some((o) => o.id === kategoriaId) ? kategoriaId : null;

  // Blokada sejfu zamyka szczegóły i gasi ✓
  if (!odblokowany && (wybrany !== null || skopiowany !== null)) {
    setWybrany(null);
    setSkopiowany(null);
  }

  // Zmiana układu (próg 800 px) zamyka szczegóły: arkusz jest w portalu, więc nie schowałby się z układem telefonu
  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const zapytanie = window.matchMedia("(min-width: 800px)");
    if (typeof zapytanie?.addEventListener !== "function") return;
    const zamknij = () => setWybrany(null);
    zapytanie.addEventListener("change", zamknij);
    return () => zapytanie.removeEventListener("change", zamknij);
  }, []);

  // ✓ po skopiowaniu znika po 2 s
  React.useEffect(() => {
    if (skopiowany === null) return;
    const timer = setTimeout(() => setSkopiowany(null), 2_000);
    return () => clearTimeout(timer);
  }, [skopiowany]);

  // Słabe hasła: odszyfrowujemy pole „Hasło” każdego wiersza przy otwartym sejfie. Klucz jako tekst, bo listy pól
  // i wierszy są nowe przy każdym renderze.
  const klucz = JSON.stringify(hasloPole ? allRows.map((r) => [r.id, r.values[hasloPole.id] ?? null]) : []);
  React.useEffect(() => {
    if (!odblokowany) return;
    const hasla = JSON.parse(klucz) as [string, unknown][];
    let anulowane = false;
    void Promise.all(hasla.map(([, v]) => (isSecretValue(v) ? decrypt(v).catch(() => null) : Promise.resolve(null)))).then(
      (plain) => {
        if (anulowane || statusRef.current !== "odblokowany") return;
        // Ta sama reguła co kafelek „Słabe hasła” (module-kpis.ts); puste i nieczytelne pomijamy
        const ids = hasla.flatMap(([id], i) => {
          const p = plain[i];
          return p !== null && (p.length < 12 || !/[^A-Za-z0-9]/.test(p) || !/[0-9]/.test(p)) ? [id] : [];
        });
        setSlabe({ dla: klucz, ids });
      },
    );
    return () => {
      anulowane = true;
    };
  }, [odblokowany, klucz, decrypt]);

  // Pozostały czas do blokady jako m:ss
  const sekundy = Math.max(0, Math.ceil(vault.remainingMs / 1000));
  const odliczanie = `${Math.floor(sekundy / 60)}:${String(sekundy % 60).padStart(2, "0")}`;

  const tekst = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const nazwa = (id: string) => {
    const r = allRows.find((w) => w.id === id);
    return (r && tytulowe && tekst(r.values[tytulowe.id])) || (tytulowe?.config.empty_label ?? "Bez nazwy");
  };

  const slabeIds = odblokowany && slabe?.dla === klucz ? slabe.ids : [];
  const formaSlabych = rowsForm(slabeIds.length);

  // Szukajka po jawnych polach (Serwis, Login, URL); sekretów nie przeszukuje
  const fraza = szukaj.trim().toLowerCase();
  const jawne = fields.filter((f) => f.type !== "secret" && ["Serwis", "Login", "URL"].includes(f.name));
  const widoczne = rows.filter(
    (w) =>
      (!wybrana || !kategoriaPole || w.values[kategoriaPole.id] === wybrana) &&
      (fraza === "" || jawne.some((f) => tekst(w.values[f.id]).toLowerCase().includes(fraza))),
  );
  const zawezone = fraza !== "" || wybrana !== null;

  const wiersz = wybrany === null ? null : (allRows.find((r) => r.id === wybrany) ?? null);

  async function kopiuj(id: string) {
    const r = allRows.find((w) => w.id === id);
    const surowa = r && hasloPole ? r.values[hasloPole.id] : undefined;
    if (!isSecretValue(surowa) || !(await vault.confirmReveal())) return;
    // Tekst jawny żyje tylko w tej funkcji (nie trafia do stanu)
    const t = await decrypt(surowa);
    // Blokada w trakcie odszyfrowywania: nic nie trafia do schowka
    if (statusRef.current !== "odblokowany") return;
    if (t === null) {
      toast.error("Nie udało się skopiować.");
      return;
    }
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      toast.error("Nie udało się skopiować.");
      return;
    }
    // Tabela czyści schowek po 30 s (i od razu, gdy sejf zablokował się w trakcie)
    if (!api.planClipboardClear()) return;
    setSkopiowany(id);
    toast("Skopiowano — schowek wyczyści się za 30 s");
  }

  // Chip 36 px jak w makiecie; pseudo-element poszerza pole dotyku do 44 px
  const chip = (id: string | null, etykieta: string, n: number) => (
    <button
      key={id ?? "wszystkie"}
      type="button"
      aria-pressed={wybrana === id}
      onClick={() => setKategoriaId(id)}
      className={cn(
        "relative inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-[inherit] text-sm font-medium whitespace-nowrap after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
        wybrana === id ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/12 bg-white text-[#27272a]",
      )}
    >
      {etykieta}{" "}
      <span className={wybrana === id ? "text-[#d4d4d8]" : "text-[#a1a1aa]"}>{n}</span>
    </button>
  );

  return (
    <div className="flex flex-col bg-[#fafafa]">
      <header className="m-head border-b-0 px-2">
        <Button variant="ghost" icon asChild>
          <Link href="/wiecej" aria-label="Wstecz">
            <ChevronLeft size={20} aria-hidden="true" />
          </Link>
        </Button>
        <div className="flex-1" />
        <Button variant="ghost" icon aria-label="Zablokuj sejf" onClick={vault.lock}>
          <Lock size={20} aria-hidden="true" />
        </Button>
        <button
          type="button"
          aria-label="Dodaj hasło"
          disabled={api.readOnly}
          onClick={api.newRow}
          className="grid size-11 flex-none cursor-pointer place-items-center rounded-xl border-0 bg-[#18181b] text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={22} aria-hidden="true" />
        </button>
      </header>

      {/* .mn-lt: duży tytuł z podpisem */}
      <div className="px-4 pt-1 pb-3">
        <h1 className="m-0 text-[30px] leading-9 font-bold tracking-[-.025em]">Hasła</h1>
        <p className="mt-0.5 mb-0 text-sm text-[#6b6b73] tabular-nums">
          {odblokowany ? `Sejf odblokowany · zablokuje się za ${odliczanie}` : "Sejf zablokowany"}
        </p>
      </div>

      <div className="flex flex-col gap-4 px-4 pb-6">
        <label className="flex h-[42px] min-w-0 items-center gap-2 rounded-xl bg-[#f4f4f5] px-3 text-base text-[#71717a]">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            // Bez atrybutu name; atrybuty data-* wyłączają menedżery haseł (szukajka to nie pole loginu)
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore="true"
            data-bwignore=""
            data-form-type="other"
            value={szukaj}
            onChange={(e) => setSzukaj(e.target.value)}
            placeholder="Szukaj w sejfie"
            aria-label="Szukaj w sejfie"
            className="min-w-0 flex-1 border-0 bg-transparent font-[inherit] text-[#18181b] outline-none"
          />
        </label>

        {kategoriaPole && (
          <div className="-mx-4 -my-1 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
            {opcje.length > 0 && chip(null, "Wszystkie", allRows.length)}
            {opcje.map((o) => chip(o.id, o.label, allRows.filter((w) => w.values[kategoriaPole.id] === o.id).length))}
            <div className="flex-none">
              <CategoriesPopover
                phone
                options={opcje}
                readOnly={api.readOnly}
                onCreate={(etykieta) => api.createOption(kategoriaPole, etykieta)}
                onRemove={(id) => api.removeOption(kategoriaPole, id)}
              />
            </div>
          </div>
        )}

        {/* .mn-c.butter: słabe hasła, tylko przy otwartym sejfie */}
        {slabeIds.length > 0 && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-[#fde68a] bg-[#fefbea] px-3.5 py-1">
            <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-[9px] bg-[#facc15] text-[#422006]">
              <AlertTriangle size={15} />
            </span>
            <span className="min-w-0 flex-1 py-2 text-sm text-[#713f12]">
              <b>
                {`${slabeIds.length} ${formaSlabych === "one" ? "hasło jest słabe" : formaSlabych === "few" ? "hasła są słabe" : "haseł jest słabych"}`}
              </b>
              {` · ${slabeIds.map(nazwa).join(", ")}`}
            </span>
            <button
              type="button"
              onClick={() => setWybrany(slabeIds[0])}
              className="min-h-11 flex-none cursor-pointer border-0 bg-transparent px-1 font-[inherit] text-sm font-medium text-[#713f12]"
            >
              Popraw
            </button>
          </div>
        )}

        {rows.length === 0 && api.view.filters.length > 0 ? (
          <div className="flex flex-col items-center gap-2 py-2">
            <p className="m-0 text-sm text-muted-foreground">Brak wyników</p>
            <button
              type="button"
              onClick={() => void api.patchView({ filters: [] })}
              className="min-h-11 cursor-pointer rounded-xl border border-black/12 bg-white px-4 font-[inherit] text-sm font-medium text-[#18181b]"
            >
              Wyczyść filtr
            </button>
          </div>
        ) : widoczne.length === 0 ? (
          <p className="m-0 text-center text-[13px] text-muted-foreground">
            {zawezone ? "Nic nie znaleziono." : "Brak haseł. Dodaj pierwsze przyciskiem +."}
          </p>
        ) : (
          // .mn-grp / .mn-r: wiersz to przycisk szczegółów i osobny przycisk kopiowania obok
          <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">
            {widoczne.map((w) => {
              const serwis = (tytulowe && tekst(w.values[tytulowe.id])) || (tytulowe?.config.empty_label ?? "Bez nazwy");
              const kategoria = kategoriaPole ? opcje.find((o) => o.id === w.values[kategoriaPole.id])?.label : undefined;
              const podpis = [loginPole ? tekst(w.values[loginPole.id]) : "", kategoria].filter(Boolean).join(" · ");
              const hash = [...serwis].reduce((h, z) => (h * 31 + z.charCodeAt(0)) % 9973, 0);
              const ok = skopiowany === w.id;
              return (
                <div key={w.id} className="flex min-h-14 items-center border-b border-black/6 bg-white pr-1.5 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setWybrany(w.id)}
                    className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent py-2.5 pl-3.5 text-left font-[inherit] text-inherit"
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-9 flex-none place-items-center rounded-[10px] text-[13px] font-bold text-white"
                      style={{ background: KOLORY[hash % KOLORY.length] }}
                    >
                      {serwis.charAt(0).toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <b className="truncate text-[15px] font-medium">{serwis}</b>
                      {podpis && <span className="truncate text-[13px] text-[#6b6b73]">{podpis}</span>}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${ok ? "Skopiowano hasło" : "Kopiuj hasło"}: ${serwis}`}
                    disabled={!odblokowany || !hasloPole || !isSecretValue(w.values[hasloPole.id])}
                    onClick={() => void kopiuj(w.id)}
                    className={cn(
                      "grid size-11 flex-none cursor-pointer place-items-center rounded-xl border-0 bg-transparent hover:bg-[#f4f4f5] disabled:cursor-not-allowed disabled:opacity-40",
                      ok ? "text-[#15803d]" : "text-foreground",
                    )}
                  >
                    {ok ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {wiersz && odblokowany && (
        <MPasswordDetail
          row={wiersz}
          fields={fields}
          allRows={allRows}
          onClose={() => setWybrany(null)}
          onEdit={() => {
            setWybrany(null);
            api.editRow(wiersz);
          }}
          api={api}
          timezone={timezone}
        />
      )}
    </div>
  );
}
