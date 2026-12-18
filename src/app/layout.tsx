import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { DM_Sans } from "next/font/google";
import "@fontsource-variable/inter";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// DM Sans for titles; the opsz axis tightens large text as in the mockups
const dmSans = DM_Sans({ subsets: ["latin", "latin-ext"], axes: ["opsz"], variable: "--font-dm-sans" });

export const metadata: Metadata = {
  title: "rhytm",
  description: "Organizer życia",
  // Tab icon (separate for a light and a dark bar) and the iOS home screen icon. After changing an image raise ?v=,
  // because the browser remembers the icon by its address.
  icons: {
    icon: [
      { url: "/icons/karta-jasna.png?v=4", type: "image/png", media: "(prefers-color-scheme: light)" },
      { url: "/icons/karta-ciemna.png?v=4", type: "image/png", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/icons/apple-touch-icon.png?v=3",
  },
  appleWebApp: {
    capable: true,
    title: "rhytm",
    statusBarStyle: "default",
  },
};

// viewport-fit=cover: without it env(safe-area-inset-*) is always 0, so the bottom bar would not move away from the
// iPhone gesture bar. The top inset is not needed: statusBarStyle "default" keeps the status bar above the page
// (content does not go under it or under the notch).
export const viewport: Viewport = {
  themeColor: "#ffffff",
  viewportFit: "cover",
};

// Runs before the first paint: marks on <html> that the sidebar is hidden, so the sidebar skeleton (Suspense fallback)
// does not flash on reload. AppShell reads the real state.
const SIDEBAR_SCRIPT =
  'if(/(?:^|; )rhytm_sidebar=collapsed/.test(document.cookie))document.documentElement.dataset.sidebar="collapsed"';

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pl"
      // The script below adds data-sidebar before hydration
      suppressHydrationWarning
      className={`${GeistMono.variable} ${dmSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_SCRIPT }} />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
