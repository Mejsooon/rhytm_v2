import type { Metadata } from "next";

import { ResetSteps } from "@/features/auth/reset-steps";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Reset hasła — ${APP_NAME}` };

export default function ResetPasswordPage() {
  return <ResetSteps />;
}
