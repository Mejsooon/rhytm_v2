import { AuthFrame } from "@/components/auth/auth-frame";

// Account screens share one frame, so the landscape keeps living when moving for example from login to registration
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
