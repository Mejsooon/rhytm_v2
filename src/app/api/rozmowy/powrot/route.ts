import { makeDailyCard } from "@/features/assistant/returns/daily-card";
import { createClient } from "@/lib/supabase/server";

// Longer than the timeout of a prepared return
export const maxDuration = 60;

const reply = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Prepares the card of the day when the today screen is opened. A request of its own, because a server action would hold up the clicks.
export async function POST(request: Request): Promise<Response> {
  // A form on another site cannot send JSON
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return reply(415, { code: "input" });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return reply(401, { code: "session" });
  try {
    return reply(200, { card: await makeDailyCard(supabase, user.id) });
  } catch (error) {
    // Other messages could quote the conversation
    console.error("Assistant card failed", error instanceof Error && error.message.startsWith("Assistant") ? error.message : (error as Error)?.name);
    return reply(500, { code: "server" });
  }
}
