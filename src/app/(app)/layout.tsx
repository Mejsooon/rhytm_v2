import { AppShell } from "@/components/shell/app-shell";

// Układ aplikacji po zalogowaniu: pasek boczny + treść modułu
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
