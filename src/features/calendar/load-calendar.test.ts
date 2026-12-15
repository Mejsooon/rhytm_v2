import { describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { buildTodayBlocks } from "@/features/today/status-model";
import { expandOccurrences, type BlockRow } from "./occurrences";
import {
  loadCalendar,
  loadPageDates,
  loadRenewals,
  loadTerms,
  minutesNow,
  pickBlocksForRange,
} from "./load-calendar";

function blok(id: string, start: string, recurrence: unknown = null): BlockRow {
  return {
    id,
    user_id: "u1",
    title: id,
    start_local: start,
    duration_min: 60,
    category_id: null,
    note: null,
    recurrence: recurrence as BlockRow["recurrence"],
    remind: false,
    timezone: "Europe/Warsaw",
    created_at: null,
    updated_at: null,
  };
}

const LISTOPAD = { from: "2026-11-01", to: "2026-11-30" };

describe("pickBlocksForRange", () => {
  it("bierze serię bez until, a pomija serię zakończoną przed zakresem", () => {
    const wynik = pickBlocksForRange(
      [
        blok("bez-until", "2026-10-06T08:00:00", { freq: "daily" }),
        blok("do-pazdziernika", "2026-10-06T08:00:00", {
          freq: "daily",
          until: "2026-10-31",
        }),
      ],
      LISTOPAD.from,
      LISTOPAD.to,
    );
    expect(wynik.map((b) => b.id)).toEqual(["bez-until"]);
  });

  it("seria z until równym początkowi zakresu zostaje", () => {
    const wynik = pickBlocksForRange(
      [
        blok("s", "2026-10-06T08:00:00", {
          freq: "daily",
          until: "2026-11-01",
        }),
      ],
      LISTOPAD.from,
      LISTOPAD.to,
    );
    expect(wynik).toHaveLength(1);
  });

  it("pomija bloki zaczynające się po końcu zakresu", () => {
    const wynik = pickBlocksForRange(
      [
        blok("pozniej", "2026-12-01T08:00:00", { freq: "daily" }),
        blok("jednorazowy-pozniej", "2026-12-02T08:00:00"),
      ],
      LISTOPAD.from,
      LISTOPAD.to,
    );
    expect(wynik).toEqual([]);
  });

  it("jednorazowy blok bierze tylko, gdy jego dzień jest w zakresie", () => {
    const wynik = pickBlocksForRange(
      [
        blok("w-zakresie", "2026-11-10T08:00:00"),
        blok("przed", "2026-10-30T08:00:00"),
      ],
      LISTOPAD.from,
      LISTOPAD.to,
    );
    expect(wynik.map((b) => b.id)).toEqual(["w-zakresie"]);
  });
});

describe("minutesNow", () => {
  it("liczy minuty od północy w podanej strefie", () => {
    // 2026-11-17 11:30 UTC = 12:30 w Warszawie
    expect(minutesNow("Europe/Warsaw", new Date("2026-11-17T11:30:00Z"))).toBe(
      750,
    );
  });
});

// Atrapa klienta: każda tabela zwraca swoje wiersze, bez względu na filtry
function klient(tabele: Record<string, ReturnType<typeof fakeTable>>) {
  // Tabele bez danych w teście (np. sport) zwracają pustą listę
  return {
    from: (nazwa: string) => tabele[nazwa] ?? fakeTable({ data: [] }),
  } as never;
}

describe("loadCalendar", () => {
  const profil = {
    timezone: "Europe/Warsaw",
    weekStart: "mon" as const,
    clock: "24" as const,
    currency: "zł",
  };

  it("zwraca wybrane bloki, wyjątki, zadania, kategorie i profil", async () => {
    const wynik = await loadCalendar(
      klient({
        blocks: fakeTable({
          data: [
            blok("bez-until", "2026-10-06T08:00:00", { freq: "daily" }),
            blok("do-pazdziernika", "2026-10-06T08:00:00", {
              freq: "daily",
              until: "2026-10-31",
            }),
          ],
        }),
        block_exceptions: fakeTable({ data: [] }),
        tasks: fakeTable({ data: [{ id: "t1" }] }),
        categories: fakeTable({ data: [{ id: "c1" }] }),
      }),
      "u1",
      LISTOPAD,
      profil,
    );
    expect(wynik.blocks.map((b) => b.id)).toEqual(["bez-until"]);
    expect(wynik.tasks).toHaveLength(1);
    expect(wynik.categories).toHaveLength(1);
    expect(wynik.profile).toEqual(profil);
  });

  it("dociąga blok jednorazowy, którego wyjątek przenosi wystąpienie do zakresu", async () => {
    const przeniesiony = blok("przeniesiony", "2026-10-28T08:00:00");
    const wyjatek = {
      block_id: "przeniesiony",
      user_id: "u1",
      occurrence_date: "2026-10-28",
      kind: "modified",
      new_start_local: "2026-11-02T09:00:00",
      new_duration_min: null,
      new_title: null,
    };
    // Pierwsze zapytanie o bloki (zakres) nic nie daje, drugie (po id) zwraca blok
    const bloki = fakeTable({ data: [] });
    let wywolania = 0;
    const oryginalnyThen = bloki.then;
    bloki.then = (
      ok: (v: unknown) => unknown,
      blad?: (e: unknown) => unknown,
    ) => {
      wywolania += 1;
      if (wywolania === 2) {
        return Promise.resolve({ data: [przeniesiony], error: null }).then(
          ok,
          blad,
        );
      }
      return oryginalnyThen(ok, blad);
    };
    const wynik = await loadCalendar(
      klient({
        blocks: bloki,
        block_exceptions: fakeTable({ data: [wyjatek] }),
        tasks: fakeTable({ data: [] }),
        categories: fakeTable({ data: [] }),
      }),
      "u1",
      LISTOPAD,
      profil,
    );
    expect(wynik.blocks.map((b) => b.id)).toEqual(["przeniesiony"]);
    expect(wynik.exceptions).toHaveLength(1);
  });

  it("rzuca błąd, gdy któreś zapytanie się nie powiodło", async () => {
    await expect(
      loadCalendar(
        klient({
          blocks: fakeTable({ data: null, error: { message: "boom" } }),
          block_exceptions: fakeTable({ data: [] }),
          tasks: fakeTable({ data: [] }),
          categories: fakeTable({ data: [] }),
        }),
        "u1",
        LISTOPAD,
        profil,
      ),
    ).rejects.toThrow("boom");
  });
  it("bloki jednorazowe pyta tylko od początku zakresu (serie bez dolnej granicy)", async () => {
    const bloki = fakeTable({ data: [] });
    await loadCalendar(
      klient({
        blocks: bloki,
        block_exceptions: fakeTable({ data: [] }),
        tasks: fakeTable({ data: [] }),
        categories: fakeTable({ data: [] }),
      }),
      "u1",
      LISTOPAD,
      profil,
    );
    expect(bloki.or).toHaveBeenCalledWith(
      "recurrence.not.is.null,start_local.gte.2026-11-01T00:00:00",
    );
  });

  it("dociąga zadania wystąpienia przeniesionego do zakresu spoza niego (stare dane)", async () => {
    const seria = blok("seria", "2026-10-06T08:00:00", { freq: "weekly" });
    // Wtorek 27.10 przeniesiony na pn 2.11; zadanie ma stary termin (27.10)
    const wyjatek = {
      block_id: "seria",
      user_id: "u1",
      occurrence_date: "2026-10-27",
      kind: "modified",
      new_start_local: "2026-11-02T09:00:00",
      new_duration_min: null,
      new_title: null,
    };
    const zadanieWZakresie = {
      id: "t1",
      block_id: "seria",
      occurrence_date: "2026-11-03",
      position: 1,
    };
    const zadaniePrzeniesione = {
      id: "t2",
      block_id: "seria",
      occurrence_date: "2026-10-27",
      position: 0,
    };
    const zadanieInnegoDnia = {
      id: "t3",
      block_id: "seria",
      occurrence_date: "2026-10-20",
      position: 0,
    };
    const zadania = fakeTable({ data: [zadanieWZakresie] });
    let wywolania = 0;
    const oryginalnyThen = zadania.then;
    zadania.then = (
      ok: (v: unknown) => unknown,
      blad?: (e: unknown) => unknown,
    ) => {
      wywolania += 1;
      if (wywolania === 2) {
        return Promise.resolve({
          data: [zadaniePrzeniesione, zadanieInnegoDnia, zadanieWZakresie],
          error: null,
        }).then(ok, blad);
      }
      return oryginalnyThen(ok, blad);
    };
    const wynik = await loadCalendar(
      klient({
        blocks: fakeTable({ data: [seria] }),
        block_exceptions: fakeTable({ data: [wyjatek] }),
        tasks: zadania,
        categories: fakeTable({ data: [] }),
      }),
      "u1",
      LISTOPAD,
      profil,
    );
    expect(zadania.in).toHaveBeenCalledWith("block_id", ["seria"]);
    expect(zadania.in).toHaveBeenCalledWith("occurrence_date", ["2026-10-27"]);
    expect(wynik.tasks.map((t) => t.id)).toEqual(["t2", "t1"]);
  });

  describe("statusy bloków", () => {
    const wiersz = {
      block_id: "b1",
      occurrence_date: "2026-11-10",
      status: "missed",
      reason: "tired",
      moves: 1,
      moved_at: "2026-11-10T09:00:00Z",
      decided_at: "2026-11-10T10:00:00Z",
    };
    const pusteTabele = () => ({
      blocks: fakeTable({ data: [] }),
      block_exceptions: fakeTable({ data: [] }),
      tasks: fakeTable({ data: [] }),
      categories: fakeTable({ data: [] }),
    });

    it("czyta statusy zakresu widoku i mapuje je na BlockStatusRow", async () => {
      const statusy = fakeTable({ data: [wiersz] });
      const wynik = await loadCalendar(
        klient({ ...pusteTabele(), block_statuses: statusy }),
        "u1",
        LISTOPAD,
        profil,
        undefined,
        { zeStatusami: true },
      );
      expect(statusy.gte).toHaveBeenCalledWith("occurrence_date", "2026-11-01");
      expect(statusy.lte).toHaveBeenCalledWith("occurrence_date", "2026-11-30");
      expect(wynik.statuses).toEqual([
        {
          blockId: "b1",
          date: "2026-11-10",
          status: "missed",
          reason: "tired",
          moves: 1,
          movedAt: "2026-11-10T09:00:00Z",
          decidedAt: "2026-11-10T10:00:00Z",
        },
      ]);
    });

    it("bez zeStatusami nie pyta o block_statuses", async () => {
      const statusy = fakeTable({ data: [wiersz] });
      const wynik = await loadCalendar(
        klient({ ...pusteTabele(), block_statuses: statusy }),
        "u1",
        LISTOPAD,
        profil,
        "2026-11-17",
      );
      expect(statusy.select).not.toHaveBeenCalled();
      expect(wynik.statuses).toEqual([]);
      expect(wynik.statusSince).toBe("2026-11-17");
    });

    it("brak block_status_since → since = today", async () => {
      const wynik = await loadCalendar(
        klient({ ...pusteTabele(), profiles: fakeTable({ single: null }) }),
        "u1",
        LISTOPAD,
        profil,
        "2026-11-17",
        { zeStatusami: true },
      );
      expect(wynik.statusSince).toBe("2026-11-17");
    });

    it("block_status_since z profilu trafia do statusSince", async () => {
      const wynik = await loadCalendar(
        klient({
          ...pusteTabele(),
          profiles: fakeTable({ single: { block_status_since: "2026-11-05" } }),
        }),
        "u1",
        LISTOPAD,
        profil,
        "2026-11-17",
        { zeStatusami: true },
      );
      expect(wynik.statusSince).toBe("2026-11-05");
    });

    it("dociąga status wystąpienia przeniesionego do zakresu z dnia spoza niego", async () => {
      const seria = blok("b1", "2026-10-06T08:00:00", { freq: "weekly" });
      const wyjatek = {
        block_id: "b1",
        user_id: "u1",
        occurrence_date: "2026-10-27",
        kind: "modified",
        new_start_local: "2026-11-02T09:00:00",
        new_duration_min: null,
        new_title: null,
      };
      const poza = { ...wiersz, occurrence_date: "2026-10-27" };
      const statusy = fakeTable({ data: [] });
      let wywolania = 0;
      const oryginalnyThen = statusy.then;
      statusy.then = (
        ok: (v: unknown) => unknown,
        blad?: (e: unknown) => unknown,
      ) => {
        wywolania += 1;
        if (wywolania === 2) {
          return Promise.resolve({
            data: [poza, { ...wiersz, occurrence_date: "2026-10-20" }],
            error: null,
          }).then(ok, blad);
        }
        return oryginalnyThen(ok, blad);
      };
      const wynik = await loadCalendar(
        klient({
          ...pusteTabele(),
          blocks: fakeTable({ data: [seria] }),
          block_exceptions: fakeTable({ data: [wyjatek] }),
          block_statuses: statusy,
        }),
        "u1",
        LISTOPAD,
        profil,
        undefined,
        { zeStatusami: true },
      );
      expect(statusy.in).toHaveBeenCalledWith("occurrence_date", [
        "2026-10-27",
      ]);
      expect(wynik.statuses.map((w) => w.date)).toEqual(["2026-10-27"]);
    });

    it("status przeniesionego wystąpienia trafia pod klucz blockId:origDate", async () => {
      // Wtorek 10.11 przeniesiony na środę 11.11; status dotyczy ORYGINALNEJ daty
      const seria = blok("b1", "2026-11-03T08:00:00", { freq: "weekly" });
      const wyjatek = {
        block_id: "b1",
        user_id: "u1",
        occurrence_date: "2026-11-10",
        kind: "modified",
        new_start_local: "2026-11-11T09:00:00",
        new_duration_min: null,
        new_title: null,
      } as never;
      const wystapienia = expandOccurrences(
        [seria],
        [wyjatek],
        "2026-11-10",
        "2026-11-12",
      );
      const wynik = await loadCalendar(
        klient({
          ...pusteTabele(),
          block_statuses: fakeTable({ data: [wiersz] }),
        }),
        "u1",
        LISTOPAD,
        profil,
        undefined,
        { zeStatusami: true },
      );
      const bloki = buildTodayBlocks({
        occurrences: wystapienia,
        tasks: [],
        statuses: wynik.statuses,
        today: "2026-11-20",
        nowMin: 600,
        since: "2026-11-01",
      });
      expect(bloki).toHaveLength(1);
      expect(bloki[0]).toMatchObject({
        key: "b1:2026-11-10",
        day: "2026-11-11",
        origDate: "2026-11-10",
        status: "missed",
        reason: "tired",
      });
    });
  });

  describe("sport (podgląd w kalendarzu głównym)", () => {
    const sesja = (o: Record<string, unknown>) => ({
      id: "s1",
      user_id: "u1",
      type: "run",
      title: "Spokojny",
      start_local: "2026-11-10T07:00:00",
      end_local: null,
      completed: true,
      show_in_calendar: true,
      template_id: null,
      template_date: null,
      note: null,
      difficulty: null,
      created_at: null,
      ...o,
    });
    const szablon = {
      id: "t1",
      user_id: "u1",
      name: "Push",
      weekdays: [4], // czwartki
      start_time: "18:30:00",
      plan_since: "2026-11-01",
      last_used_at: null,
      created_at: null,
    };

    it("sesje z zakresu (z danymi biegu) i wystąpienia szablonów od dziś; bez ukrytych w kalendarzu", async () => {
      const sesje = fakeTable({
        data: [
          sesja({}),
          sesja({ id: "s2", show_in_calendar: false }),
          // Sesja z szablonu na czwartek 19.11 zastępuje jego wystąpienie
          sesja({
            id: "s3",
            type: "gym",
            title: "Push",
            start_local: "2026-11-19T18:30:00",
            completed: false,
            template_id: "t1",
            template_date: "2026-11-19",
          }),
        ],
      });
      const biegi = fakeTable({
        data: [
          {
            session_id: "s1",
            user_id: "u1",
            kind: "easy",
            distance_km: 10,
            duration_s: 3480,
            difficulty: null,
            kcal: null,
            weight_kg_snapshot: null,
          },
        ],
      });
      const wynik = await loadCalendar(
        klient({
          sport_sessions: sesje,
          runs: biegi,
          workout_templates: fakeTable({ data: [szablon] }),
          template_skips: fakeTable({
            data: [{ template_id: "t1", date: "2026-11-26", user_id: "u1" }],
          }),
        }),
        "u1",
        LISTOPAD,
        profil,
        "2026-11-18",
      );
      // 5.11 i 12.11 są minione (niezrobione od plan_since), 19.11 ma sesję, 26.11 jest pominięty
      expect(wynik.sport.map((i) => i.key)).toEqual(["t:t1:2026-11-05", "s:s1", "t:t1:2026-11-12", "s:s3"]);
      expect(wynik.sport[1]).toMatchObject({
        planned: false,
        distanceKm: 10,
        durationMin: 58,
      });
      expect(wynik.sport[3]).toMatchObject({ planned: true, kind: "gym" });
      expect(sesje.or).toHaveBeenCalledWith(
        "and(start_local.gte.2026-11-01T00:00:00,start_local.lt.2026-12-01T00:00:00),and(template_date.gte.2026-11-01,template_date.lte.2026-11-30)",
      );
      expect(biegi.in).toHaveBeenCalledWith("session_id", ["s1"]);
    });

    it("loadCalendar pomija szkice", async () => {
      const sesje = fakeTable({ data: [] });
      await loadCalendar(klient({ sport_sessions: sesje }), "u1", LISTOPAD, profil, "2026-11-18");
      expect(sesje.eq).toHaveBeenCalledWith("draft", false);
    });

    it("wystąpienie szablonu w przyszłym czwartku jest planem z godziną i szacowanym czasem szablonu", async () => {
      const wynik = await loadCalendar(
        klient({
          workout_templates: fakeTable({ data: [szablon] }),
          workout_template_items: fakeTable({ data: [{ template_id: "t1", sets_count: 4, rest_s: 120 }] }),
        }),
        "u1",
        { from: "2026-11-16", to: "2026-11-22" },
        profil,
        "2026-11-18",
      );
      expect(wynik.sport).toEqual([
        expect.objectContaining({
          key: "t:t1:2026-11-19",
          date: "2026-11-19",
          startMin: 18 * 60 + 30,
          durationMin: 16,
          planned: true,
        }),
      ]);
    });

    it("sesja przeniesiona z zakresu (start poza nim) tylko blokuje wystąpienie", async () => {
      const wynik = await loadCalendar(
        klient({
          sport_sessions: fakeTable({
            data: [
              sesja({
                id: "s4",
                type: "gym",
                start_local: "2026-11-24T10:00:00",
                template_id: "t1",
                template_date: "2026-11-19",
              }),
            ],
          }),
          workout_templates: fakeTable({ data: [szablon] }),
        }),
        "u1",
        { from: "2026-11-16", to: "2026-11-22" },
        profil,
        "2026-11-18",
      );
      expect(wynik.sport).toEqual([]);
    });
  });
});

describe("loadRenewals", () => {
  // Strona Subscriptions: Nazwa, Kwota, Data odnowienia (cykl z kwoty, „Aktywna”), Kategoria, Aktywna
  const poleOdnowienia = (config: Record<string, unknown> = {}) => ({
    id: "f-ren",
    block_id: "b1",
    name: "Data odnowienia",
    config: { cycle_field_id: "f-kw", active_field_id: "f-akt", ...config },
    page_blocks: {
      id: "b1",
      page_id: "p1",
      deleted_at: null,
      pages: {
        id: "p1",
        title: "Subscriptions",
        deleted_at: null,
        is_system: false,
      },
    },
  });
  const polaTabeli = (renewalConfig: Record<string, unknown> = {}) => [
    {
      id: "f-nazwa",
      block_id: "b1",
      name: "Nazwa",
      type: "text",
      config: { empty_label: "Bez nazwy" },
      position: 0,
      is_title: true,
    },
    {
      id: "f-kw",
      block_id: "b1",
      name: "Kwota cykliczna",
      type: "recurring",
      config: { default_cycle: "month" },
      position: 1,
      is_title: false,
    },
    {
      id: "f-ren",
      block_id: "b1",
      name: "Data odnowienia",
      type: "renewal",
      config: {
        cycle_field_id: "f-kw",
        active_field_id: "f-akt",
        ...renewalConfig,
      },
      position: 2,
      is_title: false,
    },
    {
      id: "f-kat",
      block_id: "b1",
      name: "Kategoria",
      type: "select",
      config: { options: [{ id: "o1", label: "Rozrywka", color: "" }] },
      position: 3,
      is_title: false,
    },
    {
      id: "f-akt",
      block_id: "b1",
      name: "Aktywna",
      type: "checkbox",
      config: {},
      position: 4,
      is_title: false,
    },
  ];
  const netflix = {
    id: "r1",
    block_id: "b1",
    values: {
      "f-nazwa": "Netflix",
      "f-kw": { amount: 43, cycle: "month" },
      "f-ren": "2026-10-21",
      "f-kat": "o1",
      "f-akt": true,
    },
  };

  // page_fields jest pytane dwa razy: najpierw pola odnowienia (z osadzoną stroną), potem pola bloków
  function klientOdnowien(
    pierwsze: ReturnType<typeof fakeTable>,
    drugie: ReturnType<typeof fakeTable>,
    wiersze: ReturnType<typeof fakeTable>,
  ) {
    let pytaniaOPola = 0;
    return {
      from: (nazwa: string) => {
        if (nazwa === "page_fields") {
          pytaniaOPola += 1;
          return pytaniaOPola === 1 ? pierwsze : drugie;
        }
        if (nazwa === "page_rows") return wiersze;
        return fakeTable({ data: [] });
      },
    } as never;
  }

  it("czyta wiersze stronami po 1000", async () => {
    const pelna = Array.from({ length: 1000 }, (_, i) => ({
      ...netflix,
      id: `w${i}`,
    }));
    const wynik = await loadRenewals(
      klientOdnowien(
        fakeTable({ data: [poleOdnowienia()] }),
        fakeTable({ data: polaTabeli() }),
        fakeTable({ pages: [pelna, [netflix]] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(wynik.items).toHaveLength(1001);
  });

  it("liczy miesięczne wystąpienia w zakresie tygodnia i miesiąca", async () => {
    const tydzien = await loadRenewals(
      klientOdnowien(
        fakeTable({ data: [poleOdnowienia()] }),
        fakeTable({ data: polaTabeli() }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(tydzien.items).toEqual([
      {
        key: "f-ren:r1:2026-11-21",
        fieldId: "f-ren",
        pageId: "p1",
        pageTitle: "Subscriptions",
        rowId: "r1",
        date: "2026-11-21",
        next: "2026-12-21",
        title: "Netflix",
        amount: 43,
        cycle: "month",
        categoryName: "Kategoria",
        categoryLabel: "Rozrywka",
      },
    ]);
    expect(tydzien.sources).toEqual([
      expect.objectContaining({
        fieldId: "f-ren",
        pageId: "p1",
        name: "Subscriptions",
        shown: true,
      }),
    ]);

    const miesiac = await loadRenewals(
      klientOdnowien(
        fakeTable({ data: [poleOdnowienia()] }),
        fakeTable({ data: polaTabeli() }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2026-09-28", to: "2026-11-08" },
    );
    // Przed kotwicą nic, potem 21.10 (kotwica)
    expect(miesiac.items.map((i) => i.date)).toEqual(["2026-10-21"]);
  });

  it("pomija nieaktywny wiersz i pyta tylko o nieusunięte bloki, strony i wiersze", async () => {
    const pierwsze = fakeTable({ data: [poleOdnowienia()] });
    const wiersze = fakeTable({
      data: [
        netflix,
        {
          ...netflix,
          id: "r2",
          values: { ...netflix.values, "f-nazwa": "Disney+", "f-akt": false },
        },
      ],
    });
    const wynik = await loadRenewals(
      klientOdnowien(pierwsze, fakeTable({ data: polaTabeli() }), wiersze),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(wynik.items.map((i) => i.title)).toEqual(["Netflix"]);
    expect(pierwsze.eq).toHaveBeenCalledWith("type", "renewal");
    expect(pierwsze.is).toHaveBeenCalledWith("page_blocks.deleted_at", null);
    expect(pierwsze.is).toHaveBeenCalledWith(
      "page_blocks.pages.deleted_at",
      null,
    );
    // Dawne strony Książek i Projektów mają własne moduły
    expect(pierwsze.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects)", { referencedTable: "page_blocks.pages" });
    expect(wiersze.is).toHaveBeenCalledWith("deleted_at", null);
    // wyłączone „w kalendarzu” przy subskrypcji
    expect(wiersze.eq).toHaveBeenCalledWith("remind", true);
  });

  it("show_in_calendar:false daje shown=false, a wystąpienia zostają policzone", async () => {
    const wynik = await loadRenewals(
      klientOdnowien(
        fakeTable({ data: [poleOdnowienia({ show_in_calendar: false })] }),
        fakeTable({ data: polaTabeli({ show_in_calendar: false }) }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(wynik.sources[0].shown).toBe(false);
    expect(wynik.items).toHaveLength(1);
  });

  it("next liczy od kotwicy, nie od wystąpienia (31.01 → 28.02, następne 31.03)", async () => {
    const wynik = await loadRenewals(
      klientOdnowien(
        fakeTable({ data: [poleOdnowienia()] }),
        fakeTable({ data: polaTabeli() }),
        fakeTable({
          data: [
            {
              ...netflix,
              values: { ...netflix.values, "f-ren": "2027-01-31" },
            },
          ],
        }),
      ),
      "u1",
      { from: "2027-02-01", to: "2027-02-28" },
    );
    expect(wynik.items).toHaveLength(1);
    expect(wynik.items[0]).toMatchObject({
      date: "2027-02-28",
      next: "2027-03-31",
    });
  });

  it("bez pola kwoty amount to null, a cykl bierze się z własnego cyklu", async () => {
    const wynik = await loadRenewals(
      klientOdnowien(
        fakeTable({
          data: [poleOdnowienia({ cycle_field_id: undefined, cycle: "year" })],
        }),
        fakeTable({
          data: polaTabeli({ cycle_field_id: undefined, cycle: "year" }).filter(
            (f) => f.id !== "f-kw",
          ),
        }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2027-10-01", to: "2027-10-31" },
    );
    expect(wynik.items).toHaveLength(1);
    expect(wynik.items[0]).toMatchObject({
      amount: null,
      cycle: "year",
      date: "2027-10-21",
      next: "2028-10-21",
    });
  });

  it("bez pól odnowienia zwraca puste listy bez dalszych zapytań", async () => {
    const drugie = fakeTable({ data: [] });
    const wiersze = fakeTable({ data: [] });
    const wynik = await loadRenewals(
      klientOdnowien(fakeTable({ data: [] }), drugie, wiersze),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(wynik).toEqual({ items: [], sources: [] });
    expect(drugie.select).not.toHaveBeenCalled();
    expect(wiersze.select).not.toHaveBeenCalled();
  });

  it("kilka pól odnowienia na stronie: nazwa źródła z nazwą pola; błąd zapytania rzuca", async () => {
    const drugiePole = {
      ...poleOdnowienia(),
      id: "f-ren2",
      name: "Koniec próby",
    };
    const wynik = await loadRenewals(
      klientOdnowien(
        fakeTable({ data: [poleOdnowienia(), drugiePole] }),
        fakeTable({ data: polaTabeli() }),
        fakeTable({ data: [] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(wynik.sources.map((z) => z.name)).toEqual([
      "Subscriptions · Data odnowienia",
      "Subscriptions · Koniec próby",
    ]);
    await expect(
      loadRenewals(
        klientOdnowien(
          fakeTable({ data: null, error: { message: "boom" } }),
          fakeTable({ data: [] }),
          fakeTable({ data: [] }),
        ),
        "u1",
        { from: "2026-11-16", to: "2026-11-22" },
      ),
    ).rejects.toThrow("boom");
  });
});

describe("loadTerms", () => {
  const wiersz = (id: string, kurs: unknown) => ({
    id,
    course_id: "c1",
    name: "Test modułu 7",
    date: "2026-11-19",
    start_min: 1020,
    done_at: null,
    learn_courses: kurs,
  });

  it("mapuje terminy na wpisy z tytułem kursu", async () => {
    const wynik = await loadTerms(
      klient({ learn_terms: fakeTable({ data: [wiersz("t1", { title: "CCNA 1", deleted_at: null }), { ...wiersz("t2", { title: "CCNA 1" }), start_min: null, done_at: "2026-11-20T10:00:00Z" }] }) }),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(wynik).toEqual([
      { key: "term:t1", id: "t1", courseId: "c1", courseTitle: "CCNA 1", name: "Test modułu 7", date: "2026-11-19", startMin: 1020, done: false },
      { key: "term:t2", id: "t2", courseId: "c1", courseTitle: "CCNA 1", name: "Test modułu 7", date: "2026-11-19", startMin: null, done: true },
    ]);
  });

  it("błąd odczytu daje pustą listę i log, nie wyjątek", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const wynik = await loadTerms(
      klient({ learn_terms: fakeTable({ data: null, error: { message: "boom" } }) }),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(wynik).toEqual([]);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("loadPageDates", () => {
  const strona = { deleted_at: null, pages: { id: "p1", title: "Zakupy" } };
  const pole = (id: string, over: Record<string, unknown> = {}) => ({
    id, block_id: "b1", name: id, type: "date", config: { show_in_calendar: true }, is_title: false, page_blocks: strona, ...over,
  });
  const TYTUL = pole("nazwa", { type: "text", is_title: true, config: { empty_label: "Bez nazwy" } });
  const tydzien = { from: "2026-11-16", to: "2026-11-22" };

  it("tylko kolumny z włączonym „Pokaż w Kalendarzu” i daty z zakresu, rosnąco", async () => {
    const wiersze = fakeTable({
      data: [
        { id: "r1", block_id: "b1", values: { nazwa: "Krzesło", termin: "2026-11-20", start: "2026-11-16", bez: "2026-11-18", off: "2026-11-18" } },
        // Druga kolumna poza zakresem, pusta nazwa
        { id: "r2", block_id: "b1", values: { termin: "2026-11-17", start: "2026-12-24" } },
        // Niepoprawna wartość
        { id: "r3", block_id: "b1", values: { nazwa: "Zła", termin: "2026-11-99" } },
      ],
    });
    const pola = fakeTable({ data: [TYTUL, pole("termin"), pole("start"), pole("bez", { config: {} }), pole("off", { config: { show_in_calendar: false } })] });
    const wynik = await loadPageDates(klient({ page_fields: pola, page_rows: wiersze }), "u1", tydzien);
    expect(wynik.map((d) => [d.date, d.title, d.fieldName])).toEqual([
      ["2026-11-16", "Krzesło", "start"],
      ["2026-11-17", "Bez nazwy", "termin"],
      ["2026-11-20", "Krzesło", "termin"],
    ]);
    expect(wynik[2]).toEqual({
      key: "page:termin:r1", rowId: "r1", pageId: "p1", pageTitle: "Zakupy", fieldId: "termin", fieldName: "termin", title: "Krzesło", date: "2026-11-20",
    });
    // Kosz, strony systemowe i przeniesione do modułów odcina zapytanie, zakres dat też
    expect(pola.is).toHaveBeenCalledWith("page_blocks.deleted_at", null);
    expect(pola.is).toHaveBeenCalledWith("page_blocks.pages.deleted_at", null);
    expect(pola.eq).toHaveBeenCalledWith("page_blocks.pages.is_system", false);
    expect(pola.or).toHaveBeenCalledWith(expect.stringContaining("not.in.(books,projects)"), { referencedTable: "page_blocks.pages" });
    expect(wiersze.is).toHaveBeenCalledWith("deleted_at", null);
    expect(wiersze.or).toHaveBeenCalledWith(
      "and(values->>termin.gte.2026-11-16,values->>termin.lte.2026-11-22),and(values->>start.gte.2026-11-16,values->>start.lte.2026-11-22)",
    );
  });

  it("bez kolumn z przełącznikiem nie czyta wierszy", async () => {
    const wiersze = fakeTable({ data: [] });
    expect(await loadPageDates(klient({ page_fields: fakeTable({ data: [TYTUL, pole("bez", { config: {} })] }), page_rows: wiersze }), "u1", tydzien)).toEqual([]);
    expect(wiersze.select).not.toHaveBeenCalled();
  });

  it.each(["page_fields", "page_rows"])("błąd odczytu %s daje pustą listę i log, nie wyjątek", async (tabela) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const tabele = { page_fields: fakeTable({ data: [TYTUL, pole("termin")] }), [tabela]: fakeTable({ data: null, error: { message: "boom" } }) };
    expect(await loadPageDates(klient(tabele), "u1", tydzien)).toEqual([]);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
