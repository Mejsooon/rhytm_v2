# Northwind, etap 0 (Fundament) — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cała aplikacja dostaje kolory, promienie i kontrolki z motywu Northwind oraz poprawki dostępności; układy ekranów się nie zmieniają.

**Architecture:** Wartości zmieniają się w jednym miejscu (`src/app/globals.css`), a kontrolki z `src/components/controls` dostają nowe klasy. Ekrany korzystają z tokenów, więc nie są przerabiane poza kilkoma kolorami wpisanymi na sztywno.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 (`@theme inline`), Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 0). Wzorzec wartości: `docs/design/mockups/coss/northwind.css`, `northwind-2.css`, `a11y.css`.

## Global Constraints

- Gałąź `feat/northwind-fundament` (od `main`, jeśli PR 30 jest scalony; inaczej od `docs/makiety-northwind`).
- Bez nowych zależności, bez migracji, bez ciemnego motywu.
- Komentarze i teksty UI po polsku; kod płaski.
- Tylko kontrolki i tokeny: układy ekranów, pasek boczny i górny pasek to etap 1 i dalsze.
- Style tabel (spec wymienia je w etapie 0) wchodzą w etapie 2, przy pierwszej tabeli: dziś nie ma wspólnej kontrolki tabeli.
- Przed każdym commitem: testy dotkniętych plików zielone. Na końcu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`.
- Każdy commit kończy się trailerem z `CLAUDE.md`.

## Review Focus

1. Pole z błędem (`aria-invalid`) przy ciemniejszym obrysie nadal ma czerwoną ramkę, nie szarą. (Zadanie 3)
2. Wyłączony przełącznik i checkbox nadal odróżniają się od włączonych i aktywnych. (Zadanie 3)
3. Plakietka neutralna (`gray`, `outline`, `dark`, np. licznik „3 / 5 stron”) nie dostaje kropki statusu. (Zadanie 2)
4. Pasek postępu z własnym kolorem (np. bieg `#f59e0b`) zachowuje go. (Zadanie 2, istniejący test)
5. Link „Przejdź do treści” nie jest widoczny bez fokusu i po Enterze przenosi fokus do `<main>` na webie i telefonie. (Zadanie 4)

---

### Task 1: Tokeny Northwind

**Files:** Modify `src/app/globals.css`; Test `src/app/tokens.test.ts`; Modify pliki `src/**/*.tsx` z kolorami i promieniami na sztywno.

**Interfaces — Produces** (klasy Tailwind dla zadań 2–4 i dalszych etapów): `bg-subtle`, `border-field-border`, `bg-field-border`, `bg-data`, `bg-data-soft`, `bg-lime`, `text-lime-foreground`, `bg-brand`, `bg-brand-soft`, `text-brand-foreground`, `border-brand-border`.

- [ ] **Step 1: Test.** W `tokens.test.ts` zmień w obiekcie `tokeny` i dodaj nowe wpisy; nazwy testów „COSS” zostają. Wartości:

| Token | Wartość |
|---|---|
| foreground, card-foreground, popover-foreground, accent-foreground, secondary-foreground, primary | `#18181b` |
| primary-hover | `#27272a` |
| soft-foreground | `rgba(24,24,27,.8)` |
| muted-foreground, meta, ring | `#6b6b73` |
| border, sidebar-border | `rgba(0,0,0,.07)` |
| success-soft | `#ecfdf3` |
| info-soft | `#eff6ff` |
| warning-soft | `#fef6e0` |
| warning-foreground | `#92400e` |
| destructive-soft | `#fef2f2` |
| subtle (nowy) | `#f4f4f5` |
| field-border (nowy) | `rgba(0,0,0,.42)` |
| data / data-soft (nowe) | `#6b9a78` / `#c9dccd` |
| lime / lime-foreground (nowe) | `#fde68a` / `#713f12` |
| brand / brand-soft / brand-foreground / brand-border (nowe) | `#3f7350` / `#f1f6f2` / `#2f5239` / `#a7c4ae` |

Pozostałe wpisy bez zmian. Asercje: `--radius:\s*8px;`, `--shadow-btn: 0 1px 2px rgba(0, 0, 0, .04)`, `--shadow-card: 0 0 #0000`. Dodaj test:

```ts
it("ograniczony ruch, gdy system o to prosi", () => {
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration:\s*\.01ms !important[\s\S]*transition-duration:\s*\.01ms !important/);
});
```

- [ ] **Step 2:** `pnpm -s vitest run src/app/tokens.test.ts` → FAIL (m.in. `foreground`).
- [ ] **Step 3:** Zmień `:root` i `@theme inline` w `globals.css`; dodaj regułę ograniczonego ruchu (selektor `*, *::before, *::after`, wartości jak w `a11y.css`: także `animation-iteration-count: 1`, `scroll-behavior: auto`). Komentarz przy tokenach wskazuje `coss/northwind.css`.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5:** Kolory na sztywno w `src/**/*.tsx` (nie w danych kategorii i plakietek użytkownika): `rgba(38,38,38,` → `rgba(24,24,27,`; klasy z `[#262626]` → token `foreground`; `rounded-[10px]` → `rounded-md` (także z prefiksami typu `rounded-t-[10px]`). Testy, które sprawdzają stare napisy klas, popraw razem z komponentem.
- [ ] **Step 6:** `pnpm -s test` → PASS. Commit `feat(northwind): tokeny motywu`.

### Task 2: Przyciski, karty, plakietki, chipy, segment, postęp, kbd, okna

**Files:** Modify `src/components/controls/{button,card,status-badge,chip,segment,progress,kbd,form-dialog}.tsx`, `src/components/ui/dialog.tsx`; Test: odpowiadające im `*.test.tsx`.

**Interfaces — Consumes:** tokeny z zadania 1. **Produces:** API kontrolek bez zmian.

- [ ] **Step 1: Testy** (zmiany i nowe asercje):
  - Button: `primary` ma `shadow-[0_1px_2px_rgba(0,0,0,.18)]`.
  - Card: `toHaveClass("rounded-lg", "border-border", "shadow-card")`; CardFooter: `bg-panel`, `border-t`.
  - StatusBadge: `sm` ma `h-5`, `px-[7px]`; „kolorowe tony mają kropkę”: dla `green|blue|orange|red` element ma `before:size-1.5`; dla `gray|outline|dark` nie ma; `gray` ma `bg-subtle`.
  - Chip: wybrany `outline` ma `bg-brand-soft`, `border-brand-border`, `text-brand-foreground` i `enabled:hover:bg-brand-soft`; `solid` bez zmian.
  - Segment: radiogroup ma `bg-subtle`, `rounded-[9px]`.
  - Progress: domyślne wypełnienie `bg-data` zamiast `bg-success`.
  - Kbd (nowy `kbd.test.tsx`): `bg-white`, `border`, `rounded-[5px]`.
- [ ] **Step 2:** `pnpm -s vitest run src/components/controls` → FAIL na nowych asercjach.
- [ ] **Step 3: Implementacja.**
  - Button: cienie primary jak w teście; `secondary` zostaje na `shadow-btn`; promień z `rounded-md`, `xs` `rounded-[6px]`.
  - Card: `rounded-lg`; CardFooter i stopka `FormDialog`: `bg-panel`, dolny promień `rounded-b-[11px]`; karta okna `FormDialog` i `DialogContent`: `rounded-[14px]` na webie (arkusz telefonu bez zmian).
  - StatusBadge: kropka przez `before:content-[''] before:size-1.5 before:flex-none before:rounded-full before:bg-current` w klasach tonów kolorowych.
  - Segment: wybrany `rounded-[7px] shadow-[0_1px_2px_rgba(0,0,0,.08),0_0_0_1px_rgba(0,0,0,.06)]`.
  - Kbd: `border border-black/10 bg-white text-[#52525b] rounded-[5px]`.
- [ ] **Step 4:** testy → PASS; sprawdź `grep -rn "<StatusBadge" src` — plakietka, która jest licznikiem, a ma ton kolorowy, dostaje `gray`.
- [ ] **Step 5:** Commit `feat(northwind): kontrolki`.

### Task 3: Pola, przełącznik, checkbox (obrysy 3:1)

**Files:** Modify `src/components/controls/{field,switch,checkbox,dropdown,date-picker,time-picker,stepper}.tsx` (tylko te z obrysem pola); Test: `switch.test.tsx`, `checkbox.test.tsx`, nowy `field.test.tsx`.

- [ ] **Step 1: Testy:**

```tsx
// field.test.tsx
it("pole ma obrys 3:1, a z błędem czerwony", () => {
  render(<TextField label="Nazwa" error="Podaj nazwę" />);
  const pole = screen.getByRole("textbox", { name: "Nazwa" });
  expect(pole).toHaveClass("border-field-border", "aria-[invalid=true]:border-destructive-strong");
  expect(pole).toHaveAttribute("aria-invalid", "true");
});
```

  - Switch: wyłączony stan (`checked={false}`) ma `bg-field-border`; włączony `bg-primary`, a gałka `bg-lime`; `disabled` zachowuje `opacity-[.64]`.
  - Checkbox: niezaznaczony `border-field-border`; zaznaczony `border-primary`, `bg-primary`.
- [ ] **Step 2:** testy → FAIL.
- [ ] **Step 3:** `FIELD`: `border-field-border`, błąd `aria-[invalid=true]:border-destructive-strong`. Ten sam obrys na przyciskach-polach (dropdown, wybór daty i godziny, stepper). `<input>`, `<select>`, `<textarea>` stylowane ręcznie w `src/features` (`grep -rn "<input\|<select\|<textarea" src --include=*.tsx`): jeśli mają `border-input`, zamień na `border-field-border`; przyciski i karty z `border-input` zostają.
- [ ] **Step 4:** `pnpm -s test` → PASS. Commit `feat(northwind): obrysy pól i przełączniki`.

### Task 4: „Przejdź do treści”, kontrola wzrokowa, PR

**Files:** Modify `src/components/shell/app-shell.tsx`; Test `src/components/shell/app-shell.test.tsx`; Modify `docs/superpowers/dziennik/<dzisiaj>.md`, `docs/superpowers/stan-projektu.md`.

- [ ] **Step 1: Test** w `app-shell.test.tsx` (zalogowany użytkownik, jak istniejące testy): link `„Przejdź do treści”` ma `href="#tresc"` i klasy `sr-only`, `focus:not-sr-only`; `main` ma `id="tresc"` i `tabindex="-1"`.
- [ ] **Step 2:** FAIL → **Step 3:** link jako pierwszy element powłoki (przed `AppSidebar`), po fokusie `fixed left-2 top-2 z-[200]` w wyglądzie przycisku primary; `main` z `outline-none`. → **Step 4:** PASS.
- [ ] **Step 5:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` → zielone.
- [ ] **Step 6:** Kontrola wzrokowa: `pnpm dev`, trasa `/dev/kontrolki` i `/logowanie` w szerokości 1440 i 390; porównaj z `NWLogin`, `NWSettings` (kontrolki, nie układ). Czego nie da się obejrzeć bez logowania, wypisz w opisie PR.
- [ ] **Step 7:** Dziennik i stan projektu, commit, push, `gh pr create`; CI zielone. Scalenie dopiero po „scal do main”.
