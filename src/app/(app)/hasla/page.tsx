import { Suspense } from "react";
import { connection } from "next/server";

import { EmptyModule, ModuleHeader } from "@/components/shell/module-header";
import { loadPasswords } from "@/features/passwords/load-passwords";
import { PasswordsView } from "@/features/passwords/passwords-view";

// Dane zależą od ciasteczek (i tworzą stronę systemową przy pierwszym wejściu) → connection + Suspense (jak /kalendarz)
async function Hasla() {
  await connection();
  const dane = await loadPasswords();
  // Także brak którejś ze stałych kolumn: komunikat zamiast ekranu, który zgubiłby wartości
  if (!dane)
    return (
      <>
        <ModuleHeader title="Hasła" />
        <EmptyModule>Nie udało się wczytać haseł. Odśwież stronę.</EmptyModule>
      </>
    );
  return <PasswordsView data={dane} />;
}

export default function HaslaPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Hasła" />}>
      <Hasla />
    </Suspense>
  );
}
