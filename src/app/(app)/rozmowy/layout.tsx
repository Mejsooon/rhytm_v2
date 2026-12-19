import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { ChatScreen } from "@/features/assistant/chat-screen";
import { loadChat } from "@/features/assistant/load-chat";
import { createClient } from "@/lib/supabase/server";

async function Chat({ children }: { children: ReactNode }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const data = await loadChat(supabase, user.id);
  if (!data) notFound();
  // key: on a shared computer a hidden screen must not keep the texts of another person
  return (
    <ChatScreen key={user.id} data={data}>
      {children}
    </ChatScreen>
  );
}

// The whole screen is here and not in the pages, so an answer survives the change of the address to /rozmowy/<id>
export default function ChatLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ModuleHeader title="Rozmowy" />}>
      <Chat>{children}</Chat>
    </Suspense>
  );
}
