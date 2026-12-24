# Telefon (Expo)

- Projekt: `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`. Wygląd: artefakt „Rhytm Mobile Design”. Makieta wygrywa z poradami Expo o natywnych kontrolkach.
- Expo zmienia się co wydanie. Przed użyciem API czytaj `https://docs.expo.dev/versions/v58.0.0/` (dopisz `.md` do adresu), nie pamięć.
- Paczki dodawaj przez `pnpm exec expo install <paczka>`, nie przez `pnpm add`.
- `@/…` to wspólny kod webu (`../src`), tylko pliki bez Next.js, Reacta i przeglądarki. Pilnuje tego `src/shared.test.ts`. `~/…` to kod telefonu.
- `ios/` i `android/` nie trafiają do repo. Ustawienia systemowe są w `app.json`.
- Sprawdzanie: `pnpm test`, `pnpm typecheck`, `pnpm lint`. Wersja webowa (`pnpm web`) służy tylko do zrzutów.
