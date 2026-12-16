import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { DM_Sans } from "next/font/google";
import "@fontsource-variable/inter";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// DM Sans do tytułów (Rhytm Data Design), jako zmienna --font-dm-sans; oś opsz ścieśnia duże napisy tak jak w makietach
const dmSans = DM_Sans({ subsets: ["latin", "latin-ext"], axes: ["opsz"], variable: "--font-dm-sans" });

export const metadata: Metadata = {
  title: "rhytm",
  description: "Organizer życia",
  // Ikonka karty (osobna na jasny i ciemny pasek) oraz ikona na ekranie głównym iOS.
  // Po zmianie obrazka podnieś ?v=, bo przeglądarka pamięta ikonkę po adresie.
  icons: {
    icon: [
      { url: "/icons/karta-jasna.png?v=4", type: "image/png", media: "(prefers-color-scheme: light)" },
      { url: "/icons/karta-ciemna.png?v=4", type: "image/png", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/icons/apple-touch-icon.png?v=3",
  },
  // Tryb aplikacji po dodaniu do ekranu głównego na iOS
  appleWebApp: {
    capable: true,
    title: "rhytm",
    statusBarStyle: "default",
  },
};

// Kolor paska przeglądarki zgodny z tłem aplikacji.
// viewport-fit=cover: bez tego env(safe-area-inset-*) zawsze daje 0, więc dolny pasek nie
// odsuwałby się od paska gestów iPhone'a. Górnego wcięcia nie potrzeba: statusBarStyle „default”
// zostawia pasek stanu nad stroną (treść nie wchodzi pod niego ani pod notch).
export const viewport: Viewport = {
  themeColor: "#ffffff",
  viewportFit: "cover",
};

// Wykonuje się przed pierwszym malowaniem: zaznacza na <html>, że pasek boczny jest schowany,
// żeby szkielet paska (fallback Suspense) nie mignął na przeładowaniu. Prawdziwy stan czyta AppShell.
const SKRYPT_PASKA =
  'if(/(?:^|; )rhytm_sidebar=collapsed/.test(document.cookie))document.documentElement.dataset.sidebar="collapsed"';

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pl"
      // Skrypt poniżej dopisuje data-sidebar przed hydratacją
      suppressHydrationWarning
      className={`${GeistMono.variable} ${dmSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: SKRYPT_PASKA }} />
        {children}
        {/* Jedno miejsce na powiadomienia (toast) w całej aplikacji */}
        <Toaster />
      </body>
    </html>
  );
}
