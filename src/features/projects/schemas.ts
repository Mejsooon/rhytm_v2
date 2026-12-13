// Walidacja zapisów Projektów (lustro reguł z migracji projekty.sql). To, co zależy od zapisanego projektu
// (długa nazwa, miniony termin, repo, kamienie, stały blok), sprawdzają akcje.
import { z } from "zod";

import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { BLAD_ZAPISU } from "@/features/pages/messages";

export { idSchema };

export const BRAK_DNI = "Wybierz przynajmniej jeden dzień.";
export const ZLA_GODZINA = "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.";
export const ZAJETY_OBSZAR = "Taki obszar już jest.";

// Repozytorium nowego projektu: nazwa, właściciel/nazwa albo adres
export const ZLE_REPO = "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji.";
export const repoOk = (r: string) => /^[\w.-]+(\/[\w.-]+)?$/.test(r) || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(r);

const calkowita = (min: number, max: number, blad: string) => z.number(blad).int(blad).min(min, blad).max(max, blad);

export const projectInputSchema = z.object({
  title: z.string().trim().min(1, "Podaj nazwę projektu."),
  areaId: z.uuid("Wybierz obszar z listy."),
  status: z.enum(["plan", "wip", "hold", "done"]),
  start: isoDateSchema.nullable(),
  due: isoDateSchema.nullable(),
  repo: z.string().trim(),
  description: z.string().trim().max(2000, "Opis może mieć maksymalnie 2000 znaków."),
  planHours: calkowita(1, 40, "Plan od 1 do 40 godzin w tygodniu."),
  series: z
    .object({
      days: z
        .array(calkowita(1, 7, BLAD_ZAPISU))
        .min(1, BRAK_DNI)
        .refine((d) => new Set(d).size === d.length, BLAD_ZAPISU),
      startMin: calkowita(0, 1439, ZLA_GODZINA),
    })
    .nullable(),
  milestones: z.array(
    z.object({
      id: idSchema.nullable(),
      name: z.string().trim().max(80, "Nazwa kamienia może mieć maksymalnie 80 znaków."),
      from: isoDateSchema,
      to: isoDateSchema,
    }),
  ),
});

// Lustro ProjectChange z project-change.ts
const leave = z.object({ closeOpen: z.boolean(), removeCalendar: z.boolean() }).optional();
export const projectChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("status"), to: z.enum(["plan", "wip", "hold", "done"]), leave }),
  z.object({ kind: z.literal("edit"), values: projectInputSchema, leave }),
  z.object({ kind: z.literal("delete"), leave }),
]);

// Wolne 2 h z „Wymaga uwagi”; freeSlots daje najwyżej 14
export const slotsSchema = z
  .array(z.object({ date: isoDateSchema, startMin: calkowita(0, 1440 - 120, BLAD_ZAPISU) }))
  .min(1, BLAD_ZAPISU)
  .max(14, BLAD_ZAPISU);

export const taskStatusSchema = z.enum(["todo", "doing", "done"]);
const taskBlockSchema = z
  .object({
    date: isoDateSchema,
    startMin: calkowita(0, 1439, "Podaj godziny gg:mm, koniec po początku."),
    endMin: calkowita(0, 1440, "Podaj godziny gg:mm, koniec po początku."),
  })
  .refine((b) => b.endMin > b.startMin, { error: "Podaj godziny gg:mm, koniec po początku.", abort: true })
  .refine((b) => b.endMin - b.startMin >= 15, "Blok musi trwać co najmniej 15 minut.")
  .nullable();
export const taskInputSchema = z.object({
  title: z.string().trim().min(1, "Wpisz nazwę zadania.").max(200, "Nazwa zadania może mieć maksymalnie 200 znaków."),
  milestoneId: idSchema.nullable(),
  status: taskStatusSchema,
  priority: z.enum(["hi", "mid", "lo"]),
  due: isoDateSchema.nullable(),
  note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
  block: taskBlockSchema,
});
// Zadanie, jakie widziało okno przy otwarciu
export const taskSeenSchema = z.object({ updatedAt: z.string(), block: taskBlockSchema });

export const areaInputSchema = z.object({
  id: idSchema.nullable(),
  name: z
    .string()
    .trim()
    .min(1, "Wpisz nazwę obszaru.")
    .max(30, "Nazwa może mieć maksymalnie 30 znaków.")
    // nazwa filtra
    .refine((n) => n.toLowerCase() !== "wszystkie", ZAJETY_OBSZAR),
});

// „Cofnij” wraca z przeglądarki: wynik save_project i delete_project_area. Daty zostają tekstem (mikrosekundy).
const chwila = z.iso.datetime({ offset: true });
const wiersze = z.array(z.looseObject({}));
const zId = z.looseObject({ id: idSchema });
export const projectUndoSchema = z
  .looseObject({
    id: idSchema,
    created: z.boolean(),
    saved_at: chwila,
    before: zId.nullable(),
    milestones: z.array(zId).nullable(),
    tasks_before: z.array(zId),
    tasks_after: z.record(idSchema, chwila),
    tasks_created: z.array(idSchema),
    log_ids: z.array(idSchema),
    blocks_before: z.array(z.looseObject({ block: zId, exceptions: wiersze, tasks: wiersze, statuses: wiersze, habit_blocks: wiersze })),
    blocks_created: z.array(idSchema),
    habits_before: wiersze,
    titles_before: z.record(idSchema, z.string()),
  })
  .refine((u) => !u.created || u.before === null);

export const areaUndoSchema = z.looseObject({
  area: z.looseObject({ id: idSchema, name: z.string() }),
  to: idSchema,
  projects: z.array(z.looseObject({ id: idSchema, old_at: chwila, new_at: chwila })),
});
