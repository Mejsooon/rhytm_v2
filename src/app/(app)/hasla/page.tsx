import { Suspense } from "react";
import { connection } from "next/server";

import { ModuleHeader } from "@/components/shell/module-header";
import { LoadFailed } from "@/features/passwords/load-failed";
import { loadPasswords } from "@/features/passwords/load-passwords";
import { PasswordsView } from "@/features/passwords/passwords-view";

async function Passwords() {
  await connection();
  const data = await loadPasswords();
  // Also when a fixed column is missing: a message instead of a screen that would lose values
  if (!data)
    return (
      <>
        <ModuleHeader title="Hasła" />
        <LoadFailed />
      </>
    );
  return <PasswordsView data={data} />;
}

export default function PasswordsPage() {
  return (
    <Suspense fallback={<ModuleHeader title="Hasła" />}>
      <Passwords />
    </Suspense>
  );
}
