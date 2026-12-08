// Wejście kart Dziś (motion): karta wsuwa się o 10 px. Bez opacity w `initial`, bo styl startowy
// trafia do HTML z serwera i treść byłaby niewidoczna aż do hydratacji.
export function wejscie(delay: number) {
  return {
    "data-wejscie": "",
    initial: { y: 10 },
    animate: { y: 0 },
    transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] as const, delay },
  };
}
