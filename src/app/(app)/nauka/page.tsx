import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { BooksView } from "@/features/learn/books-view";
import { loadLearn } from "@/features/learn/load-learn";
import { createClient } from "@/lib/supabase/server";

// Dane zależą od ciasteczek (i zakładają moduł przy pierwszym wejściu) → connection + Suspense (jak /pieniadze)
async function Ksiazki() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  return <BooksView data={await loadLearn(supabase, user.id)} />;
}

export default function NaukaPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Książki" webParent="Nauka" />}>
      <Ksiazki />
    </Suspense>
  );
}
