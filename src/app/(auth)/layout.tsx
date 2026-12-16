import { AuthFrame } from "@/components/auth/auth-frame";

// Ekrany konta: jedna ramka, żeby tydzień 3D żył dalej przy przejściu np. z logowania do rejestracji
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
