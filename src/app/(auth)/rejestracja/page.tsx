import type { Metadata } from "next";

import { RegisterForm } from "@/features/auth/register-form";

export const metadata: Metadata = { title: "Rejestracja — rhytm" };

export default function RejestracjaPage() {
  return <RegisterForm />;
}
