import type { Metadata } from "next";

import { AuthAside, AuthWeekPreview } from "@/components/auth/auth-aside";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/features/auth/register-form";

export const metadata: Metadata = { title: "Rejestracja — rhytm" };

export default function RejestracjaPage() {
  return (
    <AuthShell
      headerAction={{ href: "/logowanie", label: "Zaloguj się" }}
      phoneBack="/logowanie"
      aside={
        <AuthAside
          pill="Plan Free · bez karty"
          title="Zacznij od dobrego tygodnia."
          text="Konfiguracja zajmuje 2 minuty. 5 stron i wszystkie moduły za darmo."
          label="Podgląd aplikacji rhytm"
        >
          <AuthWeekPreview
            chips={[
              { t: "Bieg 10 km zakończony", s: "52:14 · tempo 5:13 /km", left: 36, top: 470 },
              { t: "Woda 2 l", s: "seria 12 dni", right: 40, top: 300 },
            ]}
          />
        </AuthAside>
      }
    >
      <RegisterForm />
    </AuthShell>
  );
}
