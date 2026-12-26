import "server-only";

// Sends to phones through the Expo push service, which passes the message on to Apple or Google. A phone is a row of
// push_subscriptions with an Expo token in place of a browser address (save_phone_device).

export type PhonePush = { endpoint: string; kind: string; title: string; body: string; tag: string; url: string };

export const isPhoneToken = (endpoint: string) => /^Expo(nent)?PushToken\[[\w-]+\]$/.test(endpoint);

const SEND_URL = "https://exp.host/--/api/v2/push/send";
// The most messages Expo takes in one request
const MOST = 100;

// Others can see the lock screen, so amounts stay in the app
export function lockScreenText({ kind, title, body }: Pick<PhonePush, "kind" | "title" | "body">): { title: string; body: string } {
  const parts = body.split(" · ");
  switch (kind) {
    // The habit's name instead of the name of the app
    case "habit":
      return { title: body, body: "Przypomnienie nawyku" };
    case "ask":
      return { title, body: parts[0] };
    case "renewal":
      return { title, body: title.startsWith("Dziś") ? parts[0] : `${parts[0]}. Możesz jeszcze zrezygnować.` };
    case "renewed":
      return { title, body: "Subskrypcja przedłużona" };
    case "limit":
      return { title, body: "Szczegóły są w Pieniądzach" };
    case "payment":
      return { title, body: parts.slice(1).join(", ") };
    default:
      return { title, body: parts.join(", ") };
  }
}

// `categoryId`: the buttons under a held notification, set up by the app
const CATEGORIES: Record<string, string> = { ask: "ask", habit: "habit" };

const messageOf = (push: PhonePush) => ({
  to: push.endpoint,
  ...lockScreenText(push),
  data: { kind: push.kind, tag: push.tag, url: push.url, sentAt: new Date().toISOString() },
  categoryId: CATEGORIES[push.kind],
  channelId: "reminders",
  sound: "default",
  priority: "high",
  ttl: 3600,
});

type Ticket = { status?: string; details?: { error?: string } };
type Answer = { data?: Ticket[]; errors?: { code?: string; details?: Record<string, string[]> }[] };

// Owner and slug from mobile/app.json
const EXPERIENCE = "@rhytm/rhytm";

async function post(batch: PhonePush[]): Promise<{ tickets: Ticket[]; foreign: string[] }> {
  try {
    const response = await fetch(SEND_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(batch.map(messageOf)),
      signal: AbortSignal.timeout(10_000),
    });
    const answer = (await response.json()) as Answer;
    if (response.ok && Array.isArray(answer.data)) return { tickets: answer.data, foreign: [] };
    const mixed = answer.errors?.find(({ code }) => code === "PUSH_TOO_MANY_EXPERIENCE_IDS")?.details;
    // Without our own name in the answer nobody can tell whose tokens are foreign
    if (mixed?.[EXPERIENCE]) return { tickets: [], foreign: Object.entries(mixed).flatMap(([name, tokens]) => (name === EXPERIENCE ? [] : tokens)) };
    console.error(`Expo push failed: status ${response.status}`);
  } catch {
    console.error("Expo push failed: connection");
  }
  return { tickets: [], foreign: [] };
}

// shortcut: delivery receipts are not read, so a removed app is noticed only when Expo refuses its token in a ticket;
// read them once many phones are uninstalled at a time
export async function sendToPhones(pushes: PhonePush[]): Promise<{ sent: number; failed: number; expired: string[] }> {
  const result = { sent: 0, failed: 0, expired: [] as string[] };
  for (let start = 0; start < pushes.length; start += MOST) {
    let batch = pushes.slice(start, start + MOST);
    let { tickets, foreign } = await post(batch);
    if (foreign.length > 0) {
      // Anyone can save a token of another app, and Expo then refuses the whole request, also for everyone else
      const isForeign = ({ endpoint }: PhonePush) => foreign.includes(endpoint);
      result.failed += batch.filter(isForeign).length;
      result.expired.push(...batch.filter(isForeign).map(({ endpoint }) => endpoint));
      batch = batch.filter((push) => !isForeign(push));
      ({ tickets, foreign } = await post(batch));
    }
    batch.forEach(({ endpoint }, i) => {
      if (tickets[i]?.status === "ok") return void (result.sent += 1);
      result.failed += 1;
      const error = tickets[i]?.details?.error;
      if (error === "DeviceNotRegistered") result.expired.push(endpoint);
      // The code only: the message of a ticket has the token in it
      else if (error) console.error(`Expo push refused: ${error}`);
    });
  }
  result.expired = [...new Set(result.expired)];
  return result;
}
