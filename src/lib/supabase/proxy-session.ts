import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@/types/database";
import { SHORT_SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";

// Odświeża sesję Supabase w proxy (Next 16) i zwraca odpowiedź z zaktualizowanymi cookies.
// Odpowiedź z tej funkcji trzeba zwrócić z proxy (albo skopiować z niej cookies i nagłówki no-cache).
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  // Nagłówki no-cache (Cache-Control, Expires, Pragma), które Supabase podaje przy zapisie ciasteczek sesji.
  // Biblioteka przekazuje je tylko przy pierwszym setAll, a odpowiedź tworzymy od nowa przy każdym — więc je zbieramy.
  // Bez nich CDN mógłby zapamiętać odpowiedź z ciasteczkami jednego użytkownika i podać ją innemu.
  const naglowkiBezCache: Record<string, string> = {};
  // GoTrue przy odświeżaniu tokenu nadpisuje user_agent sesji — bez User-Agenta przeglądarki zapisałby UA serwera
  // i po ~1 h każda sesja w Ustawieniach byłaby „Przeglądarka · nieznany system” (jak w lib/supabase/server.ts)
  const userAgent = request.headers.get("user-agent");

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: userAgent ? { headers: { "User-Agent": userAgent } } : undefined,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          const krotka = Boolean(request.cookies.get(SHORT_SESSION_COOKIE)?.value);
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, sessionCookieOptions(options, krotka)),
          );
          Object.assign(naglowkiBezCache, headers);
          Object.entries(naglowkiBezCache).forEach(([klucz, wartosc]) =>
            response.headers.set(klucz, wartosc),
          );
        },
      },
    },
  );

  // Nie wstawiaj kodu między createServerClient a getUser() — sesja mogłaby się gubić.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, user, supabase };
}
