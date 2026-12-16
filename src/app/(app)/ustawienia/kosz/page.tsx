import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { loadTrash } from "@/features/pages/actions";
import { TrashList } from "@/features/settings/trash-list";
import { safeTimezone } from "@/lib/time/timezones";
import { createClient } from "@/lib/supabase/server";

// Kosz (S2Trash): usunięte strony, wiersze, książki, kursy, projekty, zadania, wyjazdy, przepisy i produkty z ostatnich 30 dni
async function Kosz() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data: profil } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const kosz = await loadTrash();
  return (
    <TrashList
      pages={kosz.ok ? kosz.pages : []}
      databases={kosz.ok ? kosz.databases : []}
      rows={kosz.ok ? kosz.rows : []}
      learn={kosz.ok ? kosz.learn : []}
      projects={kosz.ok ? kosz.projects : []}
      travel={kosz.ok ? kosz.travel : []}
      food={kosz.ok ? kosz.food : []}
      timeZone={safeTimezone(profil?.timezone)}
      loadError={!kosz.ok}
    />
  );
}

export default function KoszPage() {
  return (
    <>
      <ModuleHeader title="Kosz" webParent="Ustawienia" />
      <div className="flex w-full max-w-[1400px] flex-col px-6 py-7 gap-5 pt-[30px] pb-10">
        <div>
          <h2 className="m-0 text-2xl font-semibold tracking-[-0.02em]">Kosz</h2>
          <p className="m-0 mt-1 text-muted-foreground">
            Usunięte strony, bazy danych, ich wiersze, książki, kursy, projekty, zadania, wyjazdy z planem i rezerwacjami, przepisy i produkty zostają tu 30 dni. Potem znikają na stałe.
          </p>
        </div>
        <Suspense fallback={null}>
          <Kosz />
        </Suspense>
        <p className="m-0 text-xs text-muted-foreground">
          Do kosza wchodzisz z Ustawienia → Ogólne albo z linku na stronie 404. Przywrócona strona wraca na koniec
          listy w pasku bocznym.
        </p>
      </div>
    </>
  );
}
