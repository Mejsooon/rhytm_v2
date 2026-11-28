import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { MHelp } from "@/features/help/mobile/m-help";
import { createClient } from "@/lib/supabase/server";

// „Pomoc i opinie” na telefonie; web ma to w menu paska bocznego.
async function Pomoc() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return <MHelp email={user.email ?? ""} />;
}

export default function PomocPage() {
  return (
    <Suspense>
      <Pomoc />
    </Suspense>
  );
}
