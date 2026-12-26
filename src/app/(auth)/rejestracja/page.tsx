import type { Metadata } from "next";

import { RegisterForm } from "@/features/auth/register-form";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Rejestracja — ${APP_NAME}` };

export default function RegisterPage() {
  return <RegisterForm />;
}
