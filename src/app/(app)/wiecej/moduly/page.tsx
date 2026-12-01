import { Suspense } from "react";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { MModules } from "@/features/modules/mobile/m-modules";
import { loadPages } from "@/features/pages/load-pages";

// Zarządzanie modułami (MNModules): włączanie, ukrywanie i kolejność
async function Moduly() {
  await connection();
  return <MModules pages={await loadPages()} />;
}

export default function ModulyPage() {
  return (
    <Suspense
      fallback={<ModuleHeader title="Moduły" webParent="Więcej" phoneBack={{ href: "/wiecej", label: "Wstecz" }} phoneCenterTitle />}
    >
      <Moduly />
    </Suspense>
  );
}
