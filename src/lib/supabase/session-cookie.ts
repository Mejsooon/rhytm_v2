// „Nie wylogowuj mnie na tym urządzeniu” odznaczone: znacznik sprawia, że ciasteczka sesji Supabase nie mają terminu,
// więc znikają razem z zamknięciem przeglądarki. Sam znacznik też jest sesyjny. Nie jest httpOnly, bo token odświeża też
// klient w przeglądarce.
export const SHORT_SESSION_COOKIE = "rhytm_krotka_sesja";

export function sessionCookieOptions<T extends { maxAge?: number; expires?: Date }>(options: T, short: boolean): T {
  // maxAge 0 kasuje ciasteczko i musi zostać
  if (!short || options.maxAge === 0) return options;
  const wynik = { ...options };
  delete wynik.maxAge;
  delete wynik.expires;
  return wynik;
}
