// Reads emails from Mailpit (local Supabase: http://127.0.0.1:54324)
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type Message = { ID: string };

// Newest first
async function messagesTo(email: string): Promise<Message[]> {
  const response = await fetch(
    `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  if (!response.ok) throw new Error(`Mailpit: search returned ${response.status}`);
  const data = (await response.json()) as { messages?: Message[] };
  return data.messages ?? [];
}

// Lets a test wait for a new email after sending again
export async function countMailsFor(email: string): Promise<number> {
  return (await messagesTo(email)).length;
}

// The first /auth/confirm link from the newest message (its HTML has &amp; instead of &)
export const latestLinkFor = (email: string, minimum = 1) =>
  waitForMatch(email, minimum, /https?:\/\/[^\s"'<>]*\/auth\/confirm[^\s"'<>]*/).then((t) => t.replace(/&amp;/g, "&"));

// Six digits of the code from the confirmation email (in the template they stand alone between tags)
export const latestCodeFor = (email: string, minimum = 1) =>
  waitForMatch(email, minimum, />\s*\d{6}\s*</).then((t) => t.replace(/\D/g, ""));

// Waits up to 20 s for an email to `email` (for `minimum` emails when it is above 1) and returns the pattern match from
// the newest message
async function waitForMatch(email: string, minimum: number, pattern: RegExp): Promise<string> {
  const address = email.trim().toLowerCase();
  const deadline = Date.now() + 20_000;

  while (Date.now() < deadline) {
    const messages = await messagesTo(address);
    if (messages.length >= minimum) {
      const response = await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
      if (!response.ok)
        throw new Error(`Mailpit: reading the message returned ${response.status}`);
      const content = (await response.json()) as { HTML?: string; Text?: string };
      const source = `${content.HTML ?? ""}\n${content.Text ?? ""}`;
      const match = source.match(pattern);
      if (match) return match[0];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(
    `Mailpit: no email with ${pattern} reached ${address}`,
  );
}
