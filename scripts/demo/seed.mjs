// Creates the demo account (plan Ultra, the assistant switched on) and fills it with data up to today.
// Run again before a recording: it refreshes the dates and leaves the password and the vault as they were.
// From the main folder: node --env-file=.env.local <path to this file>
import "./alias.mjs";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

const { fillAccount } = await import("./fill.ts");

const EMAIL = "demo@rhytm.pl";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !publishable || !secret) throw new Error("Brak ustawień bazy. Uruchom z --env-file=.env.local z głównego folderu.");

// What is typed does not show on the screen
function askSecret(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // On its own line: readline clears the line the cursor is on
    console.log(question);
    rl._writeToOutput = () => {};
    rl.question("", (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}
async function newPassword(name) {
  for (;;) {
    const first = await askSecret(`${name} (min. 12 znaków, nie widać wpisywania): `);
    if (first.length < 12) console.log("Za krótkie.");
    else if ((await askSecret("Jeszcze raz: ")) !== first) console.log("Hasła się różnią.");
    else return first;
  }
}
const ok = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

const session = { auth: { persistSession: false, autoRefreshToken: false } };
// The secret key serves only to set up this one account; all data goes in as the demo user
const admin = createClient(url, secret, session);

let user = null;
for (let page = 1; !user; page++) {
  const { users } = ok(await admin.auth.admin.listUsers({ page, perPage: 1000 }), "Lista kont");
  user = users.find((u) => u.email === EMAIL) ?? null;
  if (users.length < 1000) break;
}
if (!user) {
  console.log(`Zakładam konto ${EMAIL}.`);
  const password = await newPassword("Hasło do logowania");
  user = ok(await admin.auth.admin.createUser({ email: EMAIL, password, email_confirm: true }), "Zakładanie konta").user;
}
ok(await admin.from("profiles").update({ plan: "ultra", assistant_enabled: true, age_confirmed_at: new Date().toISOString(), health_consent: true, health_consent_version: 1 }).eq("user_id", user.id), "Plan Ultra");

const link = ok(await admin.auth.admin.generateLink({ type: "magiclink", email: EMAIL }), "Logowanie");
const client = createClient(url, publishable, session);
ok(await client.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token }), "Logowanie");

const db = {
  select: async (table, columns, equals = {}) => ok(await client.from(table).select(columns).match(equals).limit(1000), table),
  insert: async (table, rows) => void ok(await client.from(table).insert(rows, { defaultToNull: false }), table),
  update: async (table, values, equals) => void ok(await client.from(table).update(values).match(equals), table),
  remove: async (table, equals) => void ok(await client.from(table).delete().match(equals), table),
  rpc: async (name, args) => ok(await client.rpc(name, args), name),
};

const hasVault = (await db.select("vaults", "status", { user_id: user.id })).length > 0;
const vaultPassword = hasVault ? null : await newPassword("Osobne hasło do sejfu");

const now = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" }).format(new Date());
console.log("Wypełniam konto…");
const counts = await fillAccount(db, user.id, { today: now.slice(0, 10), nowMin: Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16)) }, vaultPassword);
await client.auth.signOut({ scope: "local" });
console.log(`Gotowe: ${Object.values(counts).reduce((a, b) => a + b, 0)} wpisów w ${Object.keys(counts).length} miejscach. Zaloguj się jako ${EMAIL}.`);
