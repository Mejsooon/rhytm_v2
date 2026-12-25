import { useEffect, useState } from "react";

import type { PhoneMoneySearch } from "@/features/phone/contract";

import { run } from "~/auth/session";

const PAUSE_MS = 300;
const LEAST = 2;

type Answer = { key: string; query: string; found: PhoneMoneySearch | null };
// Transactions of all months. `version`: another one asks again, after a change.
export function useMoneySearch(query: string, version: string) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [tries, setTries] = useState(0);
  const isLong = query.length >= LEAST;
  const key = `${query} ${version} ${tries}`;
  useEffect(() => {
    if (!isLong) return;
    let isLate = false;
    const timer = setTimeout(() => {
      void run("searchMoney", query).then((reply) => {
        if (!isLate) setAnswer({ key, query, found: reply.ok && "result" in reply ? reply.result : null });
      });
    }, PAUSE_MS);
    return () => {
      isLate = true;
      clearTimeout(timer);
    };
  }, [query, isLong, key]);
  // While the same words are asked again after a change, the last results stay
  return { found: isLong && answer?.query === query ? answer.found : null, hasFailed: isLong && answer?.key === key && answer.found === null, retry: () => setTries((count) => count + 1), isShort: !isLong };
}
