// Clears the demo account and fills it again. `db` works as the demo user, so the database itself keeps it away from
// every other account.
import { buildTemplateBlocks } from "@/features/pages/templates";
import { createVaultMaterial, encryptSecret } from "@/features/vault/crypto";
import { buildDemo, DEMO_NAME } from "./data";

type Row = Record<string, unknown>;
export type Db = {
  select: (table: string, columns: string, equals?: Row) => Promise<Row[]>;
  insert: (table: string, rows: Row[]) => Promise<void>;
  update: (table: string, values: Row, equals: Row) => Promise<void>;
  remove: (table: string, equals: Row) => Promise<void>;
  rpc: (name: string, args?: Row) => Promise<unknown>;
};

// Children first; the rest goes with its parents
const CLEARED = [
  "tasks", "block_statuses", "block_exceptions", "habit_blocks", "habits", "blocks", "sleep_logs", "sport_sessions", "workout_templates", "exercises", "activity_kinds", "sport_views",
  "money_transactions", "money_limits", "money_settings", "money_accounts", "trips", "money_categories", "projects", "project_areas", "project_settings",
  "learn_lesson_log", "learn_courses", "learn_books", "learn_genres", "learn_settings", "food_entries", "food_shopping", "food_recipes", "food_products", "food_goals",
  "assistant_conversations", "trash_items", "trash_restores", "categories",
];

// vaultPassword null = passwords are left alone
export async function fillAccount(db: Db, userId: string, clock: { today: string; nowMin: number }, vaultPassword: string | null): Promise<Record<string, number>> {
  const [profile] = await db.select("profiles", "display_name", { user_id: userId });
  const used = await db.select("blocks", "id", { user_id: userId });
  if (!profile || (used.length > 0 && profile.display_name !== DEMO_NAME)) throw new Error("To nie jest konto pokazowe: ma już własne dane. Nic nie zmieniono.");

  for (const table of CLEARED) await db.remove(table, { user_id: userId });
  await db.remove("pages", { user_id: userId, is_system: false });

  const demo = buildDemo({ ...clock, userId });
  await db.update("profiles", { ...demo.profile, onboarded_at: new Date().toISOString() }, { user_id: userId });

  const subscriptionsPage = (await db.rpc("ensure_subscriptions_page", { p_blocks: buildTemplateBlocks("subscriptions", () => crypto.randomUUID()) })) as string;
  const [subsBlock] = await db.select("page_blocks", "id", { page_id: subscriptionsPage });
  const subsFields = await db.select("page_fields", "id, name, config", { block_id: subsBlock.id });
  const field = (name: string) => subsFields.find((f) => f.name === name)! as { id: string; config: { options?: { id: string; label: string }[] } };
  await db.remove("page_rows", { block_id: subsBlock.id });
  await db.insert("page_rows", demo.subscriptions.map((s, position) => ({
    id: s.id, block_id: subsBlock.id, user_id: userId, position, created_at: `${s.anchor}T08:00:00Z`,
    values: { [field("Nazwa").id]: s.name, [field("Kwota cykliczna").id]: { amount: s.amount, cycle: s.cycle }, [field("Data odnowienia").id]: s.anchor, [field("Kategoria").id]: field("Kategoria").config.options!.find((o) => o.label === s.kind)!.id, [field("Aktywna").id]: s.active },
  })));

  const counts: Record<string, number> = { page_rows: demo.subscriptions.length };
  for (const { table, rows } of demo.seed) {
    for (let i = 0; i < rows.length; i += 500) await db.insert(table, rows.slice(i, i + 500));
    counts[table] = (counts[table] ?? 0) + rows.length;
  }

  // The vault is made once: its key is known only to the person who typed the password
  const vaults = await db.select("vaults", "status", { user_id: userId });
  if (vaultPassword && vaults.length === 0) {
    const { material, key } = await createVaultMaterial(vaultPassword);
    await db.insert("vaults", [{ user_id: userId, ...material }]);
    const page = (await db.rpc("ensure_passwords_page")) as string;
    const [block] = await db.select("page_blocks", "id", { page_id: page });
    const fields = await db.select("page_fields", "id, name, config", { block_id: block.id });
    const column = (name: string) => fields.find((f) => f.name === name)! as { id: string; config: { options?: { id: string; label: string }[] } };
    const rows = [];
    for (const [position, p] of demo.passwords.entries())
      rows.push({
        block_id: block.id, user_id: userId, position,
        values: { [column("Serwis").id]: p.service, [column("Login").id]: p.login, [column("Hasło").id]: await encryptSecret(key, p.password, 1), [column("URL").id]: p.url, [column("Kategoria").id]: column("Kategoria").config.options!.find((o) => o.label === p.category)!.id, [column("Zmienione").id]: p.changed, [column("2FA").id]: p.tfa },
      });
    await db.insert("page_rows", rows);
    counts.passwords = rows.length;
  }
  return counts;
}
