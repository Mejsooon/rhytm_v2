"use client";

import * as React from "react";
import { Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { FormDialog, StatusBadge } from "@/components/controls";
import type { PageField } from "@/features/pages/fields";
import { rowsForm } from "@/features/pages/rows-label";
import type { PhoneTableApi } from "@/features/pages/table/page-table";
import type { PageRow } from "@/features/pages/table-model";
import { isSecretValue } from "@/features/vault/crypto";
import { useVault } from "@/features/vault/vault-provider";

const MASKA = "••••••••••••";
// Znaki generatora: litery, cyfry i symbole bezpieczne do wklejenia w formularze
const ZNAKI = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_+=?";

// Hasło 18 znaków z crypto.getRandomValues; losujemy ponownie, dopóki nie ma cyfry i symbolu
function generuj() {
  for (;;) {
    const bajty = crypto.getRandomValues(new Uint32Array(18));
    const haslo = Array.from(bajty, (b) => ZNAKI[b % ZNAKI.length]).join("");
    if (/[0-9]/.test(haslo) && /[^A-Za-z0-9]/.test(haslo)) return haslo;
  }
}

// Szczegóły hasła na telefonie (MNPasswordDetail.dc.html): arkusz „Hasło” z „Edytuj” (pełny arkusz wiersza) i ✕,
// inicjał, serwis i „adres · kategoria”; karta Login / Hasło (maska, oczko, kopiowanie) / Notatka (odszyfrowana
// dopiero po „Pokaż”), generator (18 znaków, „Nowe”, „Użyj” zapisuje szyfrogram przez `api.updateCell`) i karta
// „Zmienione” / „Używane też w”. Tekst jawny żyje tylko w stanie tego arkusza; blokada sejfu go czyści i zamyka arkusz.
export function MPasswordDetail({
  row,
  fields,
  allRows,
  onClose,
  onEdit,
  api,
  timezone,
}: {
  row: PageRow;
  fields: PageField[];
  allRows: PageRow[];
  onClose: () => void;
  onEdit: () => void;
  api: Pick<PhoneTableApi, "view" | "updateCell" | "planClipboardClear" | "today">;
  // Strefa z profilu (ta sama, z której wyliczono `api.today`)
  timezone: string;
}) {
  const vault = useVault();
  const decrypt = vault.decrypt;
  const odblokowany = vault.status === "odblokowany";
  // Odszyfrowany tekst odsłoniętych sekretów (id pola → tekst; false = nie da się odczytać). Brak wpisu = maska.
  const [jawne, setJawne] = React.useState<Record<string, string | false>>({});
  const [wygenerowane, setWygenerowane] = React.useState(generuj);
  // Serwisy z tym samym hasłem (null = jeszcze liczymy)
  const [duplikaty, setDuplikaty] = React.useState<string[] | null>(null);
  const [zapis, setZapis] = React.useState(false);

  // Status widziany po await (po blokadzie nic nie trafia do stanu ani do schowka)
  const statusRef = React.useRef(vault.status);
  React.useEffect(() => {
    statusRef.current = vault.status;
  }, [vault.status]);
  const surowaRef = React.useRef(row.values);
  React.useEffect(() => {
    surowaRef.current = row.values;
  }, [row.values]);

  // Pola ukryte w aktywnym widoku nie pokazują się (jak w MRowDetail); tytuł zawsze, Generator zostaje bez pola Hasło
  const ukryte = new Set(api.view.hiddenFieldIds);
  const tytulowe = fields.find((f) => f.isTitle);
  const loginPole = fields.find((f) => f.name === "Login");
  const hasloPole = fields.find((f) => f.name === "Hasło" && f.type === "secret");
  const notatkaPole = fields.find((f) => f.name === "Notatka" && f.type === "secret");
  const urlPole = fields.find((f) => f.name === "URL" && f.type === "url" && !ukryte.has(f.id));
  const kategoriaPole = fields.find((f) => f.name === "Kategoria" && f.type === "select");

  // Blokada sejfu albo nowy szyfrogram („Użyj”, zapis z arkusza) zrzucają odsłonięty tekst; blokada też generator
  const wartoscHasla = hasloPole ? row.values[hasloPole.id] : undefined;
  const wartoscNotatki = notatkaPole ? row.values[notatkaPole.id] : undefined;
  const [poprzednie, setPoprzednie] = React.useState({ status: vault.status, wartoscHasla, wartoscNotatki });
  if (poprzednie.status !== vault.status || poprzednie.wartoscHasla !== wartoscHasla || poprzednie.wartoscNotatki !== wartoscNotatki) {
    setPoprzednie({ status: vault.status, wartoscHasla, wartoscNotatki });
    setJawne({});
    if (vault.status !== "odblokowany") {
      setDuplikaty(null);
      setWygenerowane("");
    }
  }
  // Zamknięcie arkusza po blokadzie (rodzic zmienia stan, więc w efekcie, nie w renderze)
  React.useEffect(() => {
    if (!odblokowany) onClose();
  }, [odblokowany, onClose]);

  // „Używane też w”: odszyfrowujemy hasła wszystkich wierszy i porównujemy; w stanie zostają tylko nazwy serwisów.
  // Klucz jako tekst, bo listy pól i wierszy są nowe przy każdym renderze.
  const klucz = JSON.stringify({
    id: row.id,
    hasla: hasloPole
      ? allRows.map((r) => [r.id, tytulowe ? r.values[tytulowe.id] : null, r.values[hasloPole.id] ?? null])
      : [],
  });
  React.useEffect(() => {
    if (!odblokowany) return;
    const { id, hasla } = JSON.parse(klucz) as { id: string; hasla: [string, unknown, unknown][] };
    let anulowane = false;
    void Promise.all(hasla.map(([, , v]) => (isSecretValue(v) ? decrypt(v).catch(() => null) : Promise.resolve(null)))).then(
      (plain) => {
        if (anulowane || statusRef.current !== "odblokowany") return;
        const moje = plain[hasla.findIndex(([rid]) => rid === id)];
        setDuplikaty(
          moje
            ? hasla.flatMap(([rid, nazwa], i) =>
                rid !== id && plain[i] === moje ? [typeof nazwa === "string" && nazwa.trim() !== "" ? nazwa : "Bez nazwy"] : [],
              )
            : [],
        );
      },
    );
    return () => {
      anulowane = true;
    };
  }, [odblokowany, klucz, decrypt]);

  const tekstPola = (f: PageField | undefined) => {
    const v = f ? row.values[f.id] : undefined;
    return typeof v === "string" ? v.trim() : "";
  };
  const serwis = tekstPola(tytulowe) || (tytulowe?.config.empty_label ?? "Bez nazwy");
  const kategoria = kategoriaPole?.config.options?.find((o) => o.id === row.values[kategoriaPole.id])?.label;
  const adres = tekstPola(urlPole).replace(/^https?:\/\//i, "").replace(/\/$/, "");
  const podpis = [adres, kategoria].filter(Boolean).join(" · ");

  // „Zmienione”: dni od updatedAt do dziś, w miesiącach i latach od 30 dni. Dzień zmiany liczymy w strefie użytkownika
  // z profilu (tej samej co `api.today`), a nie z daty UTC; 'en-CA' daje format YYYY-MM-DD
  let zmienione = "—";
  if (row.updatedAt) {
    const dzienZmiany = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(row.updatedAt));
    const dni = Math.max(0, Math.floor((Date.parse(api.today) - Date.parse(dzienZmiany)) / 864e5));
    const mies = Math.floor(dni / 30);
    const lata = Math.floor(dni / 365);
    const formaLat = rowsForm(lata);
    zmienione =
      dni === 0 ? "dziś" : dni === 1 ? "wczoraj" : dni < 30 ? `${dni} dni temu` : lata < 1 ? `${mies} mies. temu` : `${lata} ${formaLat === "one" ? "rok" : formaLat === "few" ? "lata" : "lat"} temu`;
  }

  async function kopiuj() {
    const surowa = hasloPole ? row.values[hasloPole.id] : undefined;
    if (!isSecretValue(surowa) || !(await vault.confirmReveal())) return;
    // Tekst jawny żyje tylko w tej funkcji (nie trafia do stanu)
    const t = await decrypt(surowa);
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
    if (api.planClipboardClear()) toast("Skopiowano — schowek wyczyści się za 30 s");
  }

  async function uzyj() {
    if (!hasloPole || zapis || wygenerowane === "") return;
    setZapis(true);
    try {
      // Stary szyfrogram (nigdy tekst jawny) do „Cofnij”
      const stary = row.values[hasloPole.id];
      const szyfrogram = await vault.encrypt(wygenerowane);
      if (statusRef.current !== "odblokowany") return;
      if (await api.updateCell(row, hasloPole, szyfrogram)) {
        toast("Zapisano nowe hasło", { action: { label: "Cofnij", onClick: () => void api.updateCell(row, hasloPole, stary) } });
      }
    } catch {
      toast.error("Nie zapisano. Sejf musi być odblokowany.");
    } finally {
      setZapis(false);
    }
  }

  // Wiersz karty (.mn-r): 56 px, separator między wierszami
  const WIERSZ = "flex min-h-14 items-center gap-3 border-b border-black/6 px-3.5 py-2.5 last:border-b-0";
  const OCZKO = "grid size-11 flex-none cursor-pointer place-items-center rounded-xl border-0 bg-transparent text-foreground hover:bg-[#f4f4f5] disabled:cursor-not-allowed disabled:opacity-50";

  // Hasło zawsze (główne pole wiersza), Notatka tylko niepusta
  const sekrety = [
    { pole: hasloPole, etykieta: "Hasło", pokazL: "Pokaż hasło", ukryjL: "Ukryj hasło", zKopiowaniem: true },
    { pole: notatkaPole, etykieta: "Notatka", pokazL: "Pokaż notatkę", ukryjL: "Ukryj notatkę", zKopiowaniem: false },
  ].filter((s) => s.pole && !ukryte.has(s.pole.id) && (s.zKopiowaniem || isSecretValue(row.values[s.pole.id])));

  const pokazLogin = !(loginPole && ukryte.has(loginPole.id));

  return (
    <FormDialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="Hasło"
      titleClassName="max-[799px]:text-[19px] max-[799px]:font-bold"
      headerAction={
        <button
          type="button"
          onClick={onEdit}
          className="min-h-11 cursor-pointer border-0 bg-transparent px-2.5 font-[inherit] text-sm font-medium text-[#3f7350]"
        >
          Edytuj
        </button>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-12 flex-none place-items-center rounded-[14px] bg-[#18181b] text-lg font-bold text-white">
            {serwis.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <b className="block truncate text-[19px] font-bold">{serwis}</b>
            {podpis && <span className="block truncate text-[13px] text-[#6b6b73]">{podpis}</span>}
          </span>
        </div>

        {(pokazLogin || sekrety.length > 0) && (
          <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">
            {pokazLogin && (
              <div className={WIERSZ}>
                <b className="flex-1 text-[15px] font-medium">Login</b>
                <span className="min-w-0 truncate text-sm text-[#6b6b73]">{tekstPola(loginPole) || "—"}</span>
              </div>
            )}
            {sekrety.map(({ pole, etykieta, pokazL, ukryjL, zKopiowaniem }) => {
              if (!pole) return null;
              const surowa = row.values[pole.id];
              const t = jawne[pole.id];
              return (
                <div key={pole.id} className={WIERSZ}>
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <span className="text-[13px] text-[#6b6b73]">{etykieta}</span>
                    {!isSecretValue(surowa) || t === false ? (
                      <b className="truncate text-[15px] font-medium text-faint-foreground">{t === false ? "nie da się odczytać" : "—"}</b>
                    ) : t !== undefined ? (
                      // Odsłonięty tekst nie trafia do tłumacza przeglądarki
                      <b translate="no" className="notranslate font-mono text-[15px] font-medium tracking-[.04em] break-all">
                        {t}
                      </b>
                    ) : (
                      <b className="truncate font-mono text-[15px] font-medium tracking-[.04em]">{MASKA}</b>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={t !== undefined ? ukryjL : pokazL}
                    disabled={!isSecretValue(surowa) || !odblokowany}
                    onClick={async () => {
                      if (t !== undefined) {
                        setJawne((m) => {
                          const reszta = { ...m };
                          delete reszta[pole.id];
                          return reszta;
                        });
                        return;
                      }
                      if (!isSecretValue(surowa) || !(await vault.confirmReveal())) return;
                      const jawny = await decrypt(surowa);
                      if (statusRef.current !== "odblokowany") return;
                      // Szyfrogram zmienił się w trakcie: wynik dotyczy starej wartości, odrzucamy go
                      const aktualna = surowaRef.current[pole.id];
                      if (!isSecretValue(aktualna) || aktualna.ct !== surowa.ct || aktualna.iv !== surowa.iv) return;
                      setJawne((m) => ({ ...m, [pole.id]: jawny ?? false }));
                    }}
                    className={OCZKO}
                  >
                    {t !== undefined ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                  </button>
                  {zKopiowaniem && (
                    <button
                      type="button"
                      aria-label="Kopiuj hasło"
                      disabled={!isSecretValue(surowa) || !odblokowany}
                      onClick={() => void kopiuj()}
                      className={OCZKO}
                    >
                      <Copy size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-2.5 rounded-2xl border border-black/8 bg-white px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <b className="font-semibold">Generator</b>
            <StatusBadge tone="green">bardzo mocne</StatusBadge>
          </div>
          <output aria-label="Wygenerowane hasło" translate="no" className="notranslate font-mono text-[17px] break-all">
            {wygenerowane}
          </output>
          <div className="flex items-center gap-2">
            <span className="flex-1 text-xs text-[#6b6b73]">18 znaków · cyfry · symbole</span>
            <button
              type="button"
              disabled={!odblokowany}
              onClick={() => setWygenerowane(generuj())}
              className="relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-[10px] border border-black/12 bg-white px-3 font-[inherit] text-sm font-semibold after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw size={16} aria-hidden="true" />
              Nowe
            </button>
            <button
              type="button"
              disabled={!odblokowany || !hasloPole || zapis}
              onClick={() => void uzyj()}
              className="relative inline-flex h-9 cursor-pointer items-center rounded-[10px] border-0 bg-[#18181b] px-3 font-[inherit] text-sm font-semibold text-white after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] disabled:cursor-not-allowed disabled:bg-[#e4e4e7] disabled:text-[#a1a1aa]"
            >
              Użyj
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">
          <div className={WIERSZ}>
            <b className="flex-1 text-[15px] font-medium">Zmienione</b>
            <span className="text-sm text-[#6b6b73]">{zmienione}</span>
          </div>
          <div className={WIERSZ}>
            <b className="flex-none text-[15px] font-medium">Używane też w</b>
            <span className="min-w-0 flex-1 truncate text-right text-sm text-[#6b6b73]">
              {duplikaty === null ? "…" : duplikaty.length === 0 ? "nigdzie ✓" : duplikaty.join(", ")}
            </span>
          </div>
        </div>
      </div>
    </FormDialog>
  );
}
