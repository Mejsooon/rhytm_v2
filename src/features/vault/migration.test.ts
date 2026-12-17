// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A static test of the vault migration text (without a database): checks the shape of the SQL.
const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261121180000_vault.sql"), "utf8");
const withoutComments = sql.replace(/--.*$/gm, "");

describe("vault migration", () => {
  it("creates the vaults table with all columns", () => {
    expect(withoutComments).toMatch(/create table public\.vaults\s*\(/i);
    expect(withoutComments).toMatch(/user_id uuid primary key references auth\.users \(id\) on delete cascade default auth\.uid\(\)/i);
    expect(withoutComments).toMatch(/status text not null default 'active' check \(status in \('active', 'reset'\)\)/i);
    expect(withoutComments).toMatch(/kdf jsonb not null default '\{\}'/i);
    expect(withoutComments).toMatch(/wrapped_key text not null default ''/i);
    expect(withoutComments).toMatch(/wrap_iv text not null default ''/i);
    expect(withoutComments).toMatch(/generation int not null default 1 check \(generation >= 1\)/i);
    expect(withoutComments).toMatch(/created_at timestamptz not null default now\(\)/i);
    expect(withoutComments).toMatch(/updated_at timestamptz not null default now\(\)/i);
  });

  it("turns on RLS and has 3 policies by auth.uid(), without DELETE (the account is deleted by cascade)", () => {
    expect(withoutComments).toMatch(/alter table public\.vaults enable row level security/i);
    for (const op of ["select", "insert", "update"]) {
      expect(withoutComments).toMatch(new RegExp(`create policy "vaults_${op}_own" on public\\.vaults\\s+for ${op}`, "i"));
    }
    expect(withoutComments).not.toMatch(/vaults_delete_own/i);
    expect(withoutComments).not.toMatch(/for delete[\s\S]*?on public\.vaults|on public\.vaults\s+for delete/i);
    const policies = withoutComments.match(/create policy "vaults_[a-z]+_own"[\s\S]*?;/gi) ?? [];
    expect(policies).toHaveLength(3);
    for (const p of policies) expect(p).toMatch(/user_id = \(select auth\.uid\(\)\)/);
    // authenticated without the DELETE right
    expect(withoutComments).toMatch(/grant select, insert, update on public\.vaults to authenticated;/i);
    expect(withoutComments).not.toMatch(/grant[^;]*delete[^;]*on public\.vaults to authenticated/i);
  });

  it("the trigger blocks changing a field type to secret and from secret (also through change_field_type)", () => {
    const f = withoutComments.match(/create function public\.page_fields_secret_type_guard\(\)[\s\S]*?\$\$;/i);
    expect(f).not.toBeNull();
    expect(f![0]).toMatch(/returns trigger/i);
    expect(f![0]).toMatch(/language plpgsql/i);
    expect(f![0]).toMatch(/security invoker/i);
    expect(f![0]).toMatch(/set search_path = ''/i);
    expect(f![0]).toMatch(/\(old\.type = 'secret' or new\.type = 'secret'\) and old\.type <> new\.type/i);
    expect(f![0]).toMatch(/raise exception/i);
    expect(withoutComments).toMatch(
      /create trigger \w+\s+before update of type on public\.page_fields\s+for each row execute function public\.page_fields_secret_type_guard\(\)/i,
    );
  });

  it("the trigger blocks lowering vaults.generation", () => {
    const f = withoutComments.match(/create function public\.vaults_generation_guard\(\)[\s\S]*?\$\$;/i);
    expect(f).not.toBeNull();
    expect(f![0]).toMatch(/returns trigger/i);
    expect(f![0]).toMatch(/security invoker/i);
    expect(f![0]).toMatch(/set search_path = ''/i);
    expect(f![0]).toMatch(/new\.generation < old\.generation/i);
    expect(f![0]).toMatch(/raise exception/i);
    expect(withoutComments).toMatch(
      /create trigger \w+\s+before update on public\.vaults\s+for each row execute function public\.vaults_generation_guard\(\)/i,
    );
  });

  it("extends the page_fields.type check with 'secret'", () => {
    expect(withoutComments).toMatch(/alter table public\.page_fields drop constraint if exists page_fields_type_check/i);
    expect(withoutComments).toMatch(/add constraint page_fields_type_check[\s\S]*?'rating', 'secret'\)/i);
  });

  it("defines reset_vault and count_secrets as security invoker", () => {
    for (const name of ["reset_vault", "count_secrets"]) {
      const m = withoutComments.match(new RegExp(`create function public\\.${name}\\(\\)[\\s\\S]*?\\$\\$;`, "i"));
      expect(m, name).not.toBeNull();
      expect(m![0]).toMatch(/returns int/i);
      expect(m![0]).toMatch(/security invoker/i);
      expect(m![0]).toMatch(/set search_path = ''/i);
    }
  });

  it("reset_vault clears secrets (also in the trash) and raises generation without deleting the row", () => {
    const m = withoutComments.match(/create function public\.reset_vault\(\)[\s\S]*?\$\$;/i)![0];
    expect(m).toMatch(/f\.type = 'secret'/);
    expect(m).not.toMatch(/deleted_at is null/i);
    expect(m).toMatch(/status = 'reset'/);
    expect(m).toMatch(/generation = (v\.)?generation \+ 1/);
    expect(m).toMatch(/kdf = '\{\}'::jsonb/);
    expect(m).toMatch(/wrapped_key = ''/);
    expect(m).toMatch(/wrap_iv = ''/);
    expect(m).not.toMatch(/delete from public\.vaults/i);
  });

  it("uses an explicit AS for table aliases", () => {
    expect(withoutComments).not.toMatch(/\b(from|join|update)\s+public\.\w+\s+(?!as\b|set\b|where\b|on\b|using\b|for\b)[a-z]\w*\b/i);
  });
});
