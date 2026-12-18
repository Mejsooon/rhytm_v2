"use client";

// An error in the root layout itself: replaces the whole document, so it has its own <html> and <body> (without the
// shell, data and providers, only the styles and the Toaster for the feedback dialog)
import "@fontsource-variable/inter";
import { GeistMono } from "geist/font/mono";
import { ServerError } from "@/components/errors/server-error";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pl" className={`${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <main className="flex min-h-dvh flex-1 flex-col bg-white text-foreground">
          <ServerError error={error} retry={retry} />
        </main>
        <Toaster />
      </body>
    </html>
  );
}
