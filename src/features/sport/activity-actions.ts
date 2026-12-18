"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { isFutureDay } from "@/features/today/away-clock";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { activityKinds } from "./activities";
import { metKcal } from "./kcal";
import { loadSportAll } from "./load-sport";
import { FUTURE_ERROR, formatDuration } from "./model";
import { runRecords } from "./overview-model";
import { idSchema, isoDateSchema } from "./schemas";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

const colorSchema = z.object({
  kind: z.string().trim().min(1, "Wybierz rodzaj aktywności.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
});

const schema = colorSchema
  .extend({
    id: idSchema.optional(),
    hasDistance: z.boolean(),
    done: z.boolean(),
    date: isoDateSchema,
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj godzinę w formacie GG:MM."),
    durationS: z.number().int().min(60, "Podaj czas trwania.").max(86400, "Czas musi być krótszy niż 24 h.").nullable(),
    distanceKm: z.number().positive("Dystans musi być większy od 0.").max(1000, "Za duży dystans.").nullable(),
    difficulty: z.number().int().min(1).max(10).nullable(),
    note: z
      .string()
      .max(1000, "Notatka może mieć maksymalnie 1000 znaków.")
      .transform((n) => (n.trim() === "" ? null : n)),
    showInCalendar: z.boolean(),
  })
  .refine((a) => !a.done || a.durationS !== null, { message: "Podaj czas trwania.", path: ["durationS"] });

// Saves a kind without saving a workout. `hasDistance` only when adding; without it an unknown kind is an error
export async function saveKindColor(kind: string, color: string, hasDistance?: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = colorSchema.safeParse({ kind, color });
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const own = await supabase.from("activity_kinds").select("id, name, color, has_distance").eq("user_id", user.id);
  const known = activityKinds(own.data ?? []).find((k) => k.name.toLowerCase() === parsed.data.kind.toLowerCase());
  const distance = known?.hasDistance ?? hasDistance;
  if (own.error || typeof distance !== "boolean") return { ok: false, message: SAVE_ERROR };
  const name = known?.name ?? parsed.data.kind;
  const row = own.data.find((k) => k.name.toLowerCase() === name.toLowerCase());
  const { error } = row
    ? await supabase.from("activity_kinds").update({ color: parsed.data.color }).eq("id", row.id).eq("user_id", user.id)
    : await supabase.from("activity_kinds").insert({ user_id: user.id, name, color: parsed.data.color, has_distance: distance });
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/sport");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  return { ok: true };
}

export type ActivityInput = z.input<typeof schema>;

// `field` points at the dialog field that shows the error
export async function saveActivity(input: ActivityInput): Promise<ActionResult & { field?: "date" }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const a = parsed.data;

  const [profile, kindsRes] = await Promise.all([
    supabase.from("profiles").select("timezone, weight_kg").eq("user_id", user.id).maybeSingle(),
    supabase.from("activity_kinds").select("id, name, color, has_distance").eq("user_id", user.id),
  ]);
  if (profile.error || kindsRes.error) return { ok: false, message: SAVE_ERROR };
  if (a.done && (await isFutureDay(supabase, user.id, a.date, safeTimezone(profile.data?.timezone)))) return { ok: false, message: FUTURE_ERROR, field: "date" };

  const own = kindsRes.data ?? [];
  const known = activityKinds(own).find((k) => k.name.toLowerCase() === a.kind.toLowerCase());
  const name = known?.name ?? a.kind;
  if (!known || known.color !== a.color) {
    const row = own.find((k) => k.name.toLowerCase() === name.toLowerCase());
    const { error } = row
      ? await supabase.from("activity_kinds").update({ color: a.color }).eq("id", row.id)
      : await supabase
          .from("activity_kinds")
          .insert({ user_id: user.id, name, color: a.color, has_distance: a.hasDistance });
    if (error) return { ok: false, message: SAVE_ERROR };
  }

  // The session before the edit comes back when the activity data is not saved
  let beforeEdit = null;
  // State before the edit: a record notification only when the edit improves it
  let previous: { completed: boolean; kind: string; distance_km: number | null; duration_s: number | null; kcal: number | null } | null = null;
  if (a.id) {
    const [oldSession, oldActivity] = await Promise.all([
      supabase
        .from("sport_sessions")
        .select("title, start_local, end_local, note, completed, show_in_calendar, skipped_at, skip_reason")
        .eq("id", a.id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("activities").select("kind, distance_km, duration_s, kcal").eq("session_id", a.id).eq("user_id", user.id).maybeSingle(),
    ]);
    if (oldSession.error || oldActivity.error) return { ok: false, message: SAVE_ERROR };
    beforeEdit = oldSession.data;
    if (oldSession.data && oldActivity.data) previous = { completed: oldSession.data.completed, ...oldActivity.data };
  }

  const start = `${a.date}T${a.start}:00`;
  let durationS = a.durationS;
  // Editing a plan without a given duration keeps the length of the block, counted from the new start
  if (durationS === null && beforeEdit?.end_local && !beforeEdit.completed)
    durationS = (Date.parse(`${beforeEdit.end_local}Z`) - Date.parse(`${beforeEdit.start_local}Z`)) / 1000;
  const session = {
    title: name,
    start_local: start,
    end_local:
      durationS !== null ? new Date(Date.parse(`${start}Z`) + durationS * 1000).toISOString().slice(0, 19) : null,
    note: a.note,
    completed: a.done,
    show_in_calendar: a.showInCalendar,
    // A result or a new day clears the earlier missed state
    ...((a.done || (beforeEdit && beforeEdit.start_local.slice(0, 10) !== a.date)) && { skipped_at: null, skip_reason: null }),
  };

  let sessionId = a.id;
  if (sessionId) {
    const { data, error } = await supabase
      .from("sport_sessions")
      .update(session)
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .eq("type", "other")
      .select("id");
    if (error || !data?.length) return { ok: false, message: SAVE_ERROR };
  } else {
    const { data, error } = await supabase
      .from("sport_sessions")
      .insert({ ...session, user_id: user.id, type: "other" })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: SAVE_ERROR };
    sessionId = data.id;
  }

  const distance = (known?.hasDistance ?? a.hasDistance) ? a.distanceKm : null;
  // Editing only the note or difficulty does not recalculate kcal of an old workout from today's weight
  const sameKcal = previous?.completed && previous.kcal !== null && previous.kind === name && previous.duration_s === a.durationS;
  const { error } = await supabase.from("activities").upsert(
    {
      session_id: sessionId,
      user_id: user.id,
      kind: name,
      distance_km: distance,
      duration_s: a.durationS,
      difficulty: a.difficulty,
      kcal: !a.done ? null : sameKcal ? previous!.kcal : metKcal(known?.met ?? 5, a.durationS, profile.data?.weight_kg ?? null),
    },
    { onConflict: "session_id" },
  );
  if (error) {
    // A new session without activity data must not stay
    if (!a.id) await supabase.from("sport_sessions").delete().eq("id", sessionId);
    else if (beforeEdit)
      await supabase.from("sport_sessions").update(beforeEdit).eq("id", sessionId).eq("user_id", user.id);
    return { ok: false, message: SAVE_ERROR };
  }

  // The longest route of a kind as a notification, like saveRun (runRecords, key `o:<kind>`, the first result is not a
  // record, an edit without improvement is not either). Best effort in after(): an old database without the function
  // does not break the save.
  if (a.done && distance !== null) {
    const id = sessionId;
    after(async () => {
      try {
        const entries = await loadSportAll(supabase, user.id);
        const thisEntry = entries.find((i) => i.key === `s:${id}`);
        if (!thisEntry) return;
        // This session goes last: on a tie the record stays with the older result
        const rest = entries.filter((i) => i !== thisEntry);
        const before = new Set(runRecords(rest, formatDuration).map((r) => r.key));
        // The version before the edit as a separate entry: a tie with it (no improvement) keeps the record there
        const oldEntry = previous && {
          ...thisEntry,
          key: "previous",
          title: previous.kind,
          distanceKm: previous.distance_km,
          planned: !previous.completed,
        };
        for (const r of runRecords([...rest, ...(oldEntry ? [oldEntry] : []), thisEntry], formatDuration)) {
          if (r.itemKey !== thisEntry.key || !before.has(r.key)) continue;
          // An acronym or a capital inside the first word stays ("BJJ", "CrossFit")
          const name = /\p{Lu}/u.test(r.label.split(" ")[0].slice(1)) ? r.label : r.label.charAt(0).toLocaleLowerCase("pl") + r.label.slice(1);
          const { error: rpcError } = await supabase.rpc("add_event_notification", {
            p_kind: "record",
            p_ref: `${id}:${r.key}`,
            p_title: `Nowy rekord: ${name}`,
            p_body: `Sport · ${r.value}`,
            p_url: "/sport",
          });
          if (rpcError) console.error("add_event_notification (rekord aktywności):", rpcError.message);
        }
      } catch (e) {
        console.error("Powiadomienie o rekordzie aktywności:", e);
      }
    });
  }

  revalidatePath("/sport");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  return { ok: true, id: sessionId };
}
