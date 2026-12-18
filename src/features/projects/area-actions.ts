"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { Area } from "./model";
import { areaInputSchema, areaUndoSchema, idSchema, AREA_TAKEN } from "./schemas";

const AREA_NOT_FOUND = "Nie znaleziono obszaru.";

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function refresh() {
  for (const path of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) revalidatePath(path);
  revalidatePath("/projekty/[id]", "page");
}

// Undoing a change = saveArea with `before`, undoing a new area = deleteArea(id, null)
export async function saveArea(i: { id: string | null; name: string }): Promise<ActionResult & { id?: string; before?: Area }> {
  const { supabase, userId } = await authenticate();
  const parsed = areaInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { id, name } = parsed.data;

  if (id === null) {
    const { data: last, error: positionError } = await supabase.from("project_areas").select("position").eq("user_id", userId).order("position", { ascending: false }).limit(1).maybeSingle();
    if (positionError) return { ok: false, message: BLAD_ZAPISU };
    const { data, error } = await supabase
      .from("project_areas")
      .insert({ user_id: userId, name, position: (last?.position ?? -1) + 1 })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: error?.code === "23505" ? AREA_TAKEN : BLAD_ZAPISU };
    refresh();
    return { ok: true, id: data.id };
  }

  const { data: saved, error: readError } = await supabase.from("project_areas").select("id, name").eq("id", id).eq("user_id", userId).maybeSingle();
  if (readError) return { ok: false, message: BLAD_ZAPISU };
  if (!saved) return { ok: false, message: AREA_NOT_FOUND };
  const { data, error } = await supabase.from("project_areas").update({ name }).eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error) return { ok: false, message: error.code === "23505" ? AREA_TAKEN : BLAD_ZAPISU };
  if (!data) return { ok: false, message: AREA_NOT_FOUND };
  refresh();
  return { ok: true, id, before: { id: saved.id, name: saved.name } };
}

// to: where the projects go; null only for an area without live projects
export async function deleteArea(id: string, to: string | null): Promise<ActionResult & { undo?: Json }> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: AREA_NOT_FOUND };
  if (to !== null) {
    // The database rejects a wrong target only when it moves a project; it would silently delete an empty last area
    if (to === id || !idSchema.safeParse(to).success) return { ok: false, message: "Wybierz obszar z listy." };
    const target = await supabase.from("project_areas").select("id").eq("id", to).eq("user_id", userId).maybeSingle();
    if (target.error) return { ok: false, message: BLAD_ZAPISU };
    if (!target.data) return { ok: false, message: "Wybierz obszar z listy." };
  }
  const { data, error } = await supabase.rpc("delete_project_area", { p_id: id, p_to: to });
  if (error) {
    const messages: Record<string, string> = {
      area_not_found: AREA_NOT_FOUND,
      area_not_empty: "Ten obszar ma projekty. Wybierz, dokąd je przenieść.",
      last_area: "Ostatniego obszaru nie da się usunąć.",
    };
    return { ok: false, message: messages[error.message] ?? BLAD_ZAPISU };
  }
  refresh();
  return { ok: true, undo: data };
}

export async function undoDeleteArea(undo: Json): Promise<ActionResult> {
  const { supabase } = await authenticate();
  const parsed = areaUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_delete_project_area", { p_undo: undo });
  // The name was taken in the meantime
  if (error) return { ok: false, message: error.code === "23505" ? `Nie można cofnąć: obszar „${parsed.data.area.name}” już jest.` : BLAD_ZAPISU };
  refresh();
  return { ok: true };
}
