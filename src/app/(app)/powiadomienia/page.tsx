import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { MInbox } from "@/features/notifications/mobile/m-inbox";
import { createClient } from "@/lib/supabase/server";

// Centrum powiadomień na telefonie; web ma je w dymku dzwonka. Dane wczytuje klient z /api/powiadomienia.
async function Powiadomienia() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return <MInbox />;
}

export default function PowiadomieniaPage() {
  return (
    <Suspense>
      <Powiadomienia />
    </Suspense>
  );
}
