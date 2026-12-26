import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { z } from "zod";

import { isPhoneToken, sendToPhones } from "@/features/notifications/expo-push";
import { currentTitle } from "@/lib/brand";

// No `export const runtime`: with cacheComponents Next uses Node.js by default and rejects this export in a route
// handler

// Rows from claim_due_notifications (one per reminder and device pair); limits as in the database
// (push_subscriptions_lengths) with room for the text
const rowSchema = z.object({
  endpoint: z.string().min(1).max(1000).refine((endpoint) => endpoint.startsWith("https://") || isPhoneToken(endpoint)),
  p256dh: z.string().min(1).max(1000),
  auth: z.string().min(1).max(1000),
  kind: z.string().min(1).max(50),
  title: z.string().transform((text) => currentTitle(text).slice(0, 300)),
  body: z.string().transform((text) => text.slice(0, 1000)),
  tag: z.string().max(300),
  url: z.string().max(500),
});
// Rows are checked one by one: a request holds reminders of many accounts, so a bad row must not stop the others
const bodySchema = z.object({ notifications: z.array(z.unknown()) });

const KNOWN_KINDS: string[] = [
  ...["habit", "block", "renewal", "sport", "renewed", "record", "streak"],
  ...["today", "summary", "ask", "week", "limit", "risk", "meal", "flight", "checkin", "payment", "bedtime", "night"],
];

// How many notifications are sent at once (each has its own 10 s timeout)
const BATCH_SIZE = 50;

// Called by pg_cron/pg_net (dispatch_notifications in Supabase): body { notifications: [...] }, header Authorization:
// Bearer <CRON_SECRET>. Response { sent, failed, removed }. pg_net waits for the response at most 10 s
// (timeout_milliseconds) but does not repeat the request: the reminders are already marked in push_log. A longer send
// (many batches) still continues on Vercel, and its result stays only in the function logs; the trace in the database
// is net._http_response with a timeout error.
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  // Exactly "Bearer <secret>" is required; compared in constant time (the length is not a secret)
  const header = request.headers.get("authorization") ?? "";
  const tokenBytes = Buffer.from(header);
  const secretBytes = Buffer.from(`Bearer ${cronSecret ?? ""}`);
  if (
    !cronSecret ||
    tokenBytes.length !== secretBytes.length ||
    !timingSafeEqual(tokenBytes, secretBytes)
  ) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const validRows = parsed.data.notifications.flatMap((row) => rowSchema.safeParse(row).data ?? []);
  const invalid = parsed.data.notifications.length - validRows.length;
  if (invalid > 0) console.error(`Pominięto nieprawidłowe powiadomienia: ${invalid}`);
  // An unknown kind comes from a newer database than this code
  const notifications = validRows.filter((n) => KNOWN_KINDS.includes(n.kind));
  const skipped = validRows.length - notifications.length;
  if (skipped > 0) console.error(`Pominięto powiadomienia o nieznanym rodzaju: ${skipped}`);

  // A missing configuration is revealed only after a valid token. The Supabase variables are checked before sending,
  // because without them expired subscriptions cannot be removed.
  const vapidSubject = process.env.VAPID_SUBJECT;
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!vapidSubject || !vapidPublicKey || !vapidPrivateKey) {
    console.error(
      "Brak konfiguracji VAPID (VAPID_SUBJECT, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)",
    );
    return Response.json({ error: "vapid not configured" }, { status: 500 });
  }
  if (!supabaseUrl || !supabaseKey) {
    console.error(
      "Brak konfiguracji Supabase (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)",
    );
    return Response.json({ error: "supabase not configured" }, { status: 500 });
  }
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const browsers = notifications.filter(({ endpoint }) => !isPhoneToken(endpoint));
  const phones = sendToPhones(notifications.filter(({ endpoint }) => isPhoneToken(endpoint)));

  // In batches, so that hundreds at once do not open hundreds of connections
  const results: PromiseSettledResult<unknown>[] = [];
  for (let start = 0; start < browsers.length; start += BATCH_SIZE) {
    const batch = await Promise.allSettled(
      browsers.slice(start, start + BATCH_SIZE).map((n) =>
        webpush.sendNotification(
          { endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } },
          JSON.stringify({ title: n.title, body: n.body, tag: n.tag, url: n.url }),
          // timeout: a hung push server must not stop the whole send
          { TTL: 3600, timeout: 10000 },
        ),
      ),
    );
    results.push(...batch);
  }

  let sent = 0;
  let failed = 0;
  const expiredEndpoints: string[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      sent += 1;
      return;
    }
    failed += 1;
    const endpoint = browsers[index].endpoint;
    const statusCode = (result.reason as { statusCode?: number })?.statusCode;
    // Logs contain only the status and the push server's origin, without keys, the endpoint path and the text
    let origin = "unknown";
    try {
      origin = new URL(endpoint).origin;
    } catch {}
    console.error(`Web Push nie powiódł się: status ${statusCode}, ${origin}`);
    // 404/410 = the subscription expired or was revoked in the browser
    if (
      (statusCode === 404 || statusCode === 410) &&
      !expiredEndpoints.includes(endpoint)
    ) {
      expiredEndpoints.push(endpoint);
    }
  });

  const toPhones = await phones;
  sent += toPhones.sent;
  failed += toPhones.failed;
  expiredEndpoints.push(...toPhones.expired);

  let removed = 0;
  if (expiredEndpoints.length > 0) {
    // Public key without a session (anon role): remove_push_subscriptions itself checks the secret from Vault
    try {
      const supabase = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabase.rpc("remove_push_subscriptions", {
        p_secret: cronSecret,
        p_endpoints: expiredEndpoints,
      });
      if (error) {
        console.error(`Usuwanie wygasłych subskrypcji nie powiodło się: ${error.code ?? "błąd"}`);
      } else {
        removed = typeof data === "number" ? data : 0;
      }
    } catch {
      // A network error to Supabase does not break the response: the send has already happened
      console.error("Usuwanie wygasłych subskrypcji nie powiodło się: błąd połączenia");
    }
  }

  return Response.json({ sent, failed, removed });
}
