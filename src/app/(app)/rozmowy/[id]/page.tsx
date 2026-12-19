import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { LoadedConversation } from "@/features/assistant/chat-screen";
import { loadConversation } from "@/features/assistant/load-conversations";
import { createClient } from "@/lib/supabase/server";

type Params = Promise<{ id: string }>;

async function OpenConversation({ params }: { params: Params }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { id } = await params;
  const conversation = await loadConversation(supabase, user.id, id);
  // A missing conversation or someone else's
  if (!conversation) notFound();
  return <LoadedConversation conversation={conversation} />;
}

export default function ConversationPage({ params }: { params: Params }) {
  return (
    <Suspense>
      <OpenConversation params={params} />
    </Suspense>
  );
}
