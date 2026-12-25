import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { PhoneFunctions } from "@/features/phone/contract";

import { accountOwner, currentAccount, run, useAccount } from "~/auth/session";
import { storage } from "~/auth/storage";

import { onStale } from "./changes";
import { isOutdated } from "./freshness";
import { onNetwork, isOnline } from "./network";

const KEPT_MS = 30 * 24 * 60 * 60 * 1000;
// Going back to a tab after a moment does not ask again
const FRESH_MS = 60_000;

type Copy<Data> = { data: Data; loadedAt: number };
type Shown<Data> = { key: string; copy: Copy<Data> | null; hasFailed: boolean };

const fileOf = async (key: string) => `screen-${await digestStringAsync(CryptoDigestAlgorithm.SHA256, key)}`;

// After a deletion the copy would still show what is gone
export async function forgetScreen<Name extends keyof PhoneFunctions>(name: Name, ...args: Parameters<PhoneFunctions[Name]>) {
  await storage.removeItem(await fileOf(JSON.stringify([accountOwner(currentAccount()), name, args])));
}

export const removeOldScreens = () => storage.removeAll("screen-", ({ lastModified }) => lastModified > Date.now() - KEPT_MS).catch(() => {});

// The last copy at once, also without the internet, then one call for a new one. `loadedAt` goes to useShown().
export function useScreen<Name extends keyof PhoneFunctions>(name: Name, ...args: Parameters<PhoneFunctions[Name]>) {
  type Data = ReturnType<PhoneFunctions[Name]>;
  const owner = accountOwner(useAccount());
  const key = JSON.stringify([owner, name, args]);
  const [shown, setShown] = useState<Shown<Data>>({ key, copy: null, hasFailed: false });
  const wanted = useRef(key);
  const askedAt = useRef(0);

  const show = useCallback((from: string, change: (now: Shown<Data>) => Partial<Shown<Data>>) => {
    // A late answer for another day or account
    if (wanted.current !== from) return;
    setShown((now) => {
      const own = now.key === from ? now : { key: from, copy: null, hasFailed: false };
      return { ...own, ...change(own) };
    });
  }, []);

  const refresh = useCallback(async () => {
    const [from, ...call] = JSON.parse(key) as [string | null, Name, Parameters<PhoneFunctions[Name]>];
    if (!from) return;
    const loadedAt = Date.now();
    askedAt.current = loadedAt;
    const answer = await run(call[0], ...call[1]);
    if (!answer.ok || !("result" in answer)) {
      if (wanted.current === key) askedAt.current = 0;
      return show(key, () => ({ hasFailed: true }));
    }
    const copy = { data: answer.result, loadedAt };
    show(key, (now) => (now.copy && now.copy.loadedAt > loadedAt ? {} : { copy, hasFailed: false }));
    const file = await fileOf(key);
    if (accountOwner(currentAccount()) === from) await storage.setItem(file, JSON.stringify(copy)).catch(() => {});
  }, [key, show]);

  useEffect(() => {
    wanted.current = key;
    askedAt.current = 0;
    void fileOf(key)
      .then(storage.getItem)
      .then((saved) => saved && show(key, (now) => (now.copy ? {} : { copy: JSON.parse(saved) as Copy<Data> })))
      .catch(() => {});
  }, [key, show]);

  // Only the screen in front asks
  useFocusEffect(
    useCallback(() => {
      if (Date.now() - askedAt.current > FRESH_MS || isOutdated(askedAt.current)) void refresh();
      const stops = [onNetwork(() => void (isOnline() && refresh())), onStale(() => void refresh())];
      const app = AppState.addEventListener("change", (state) => void (state === "active" && refresh()));
      return () => {
        stops.forEach((stop) => stop());
        app.remove();
      };
    }, [refresh]),
  );

  const { copy, hasFailed } = shown.key === key ? shown : { copy: null, hasFailed: false };
  return { data: copy?.data ?? null, loadedAt: copy?.loadedAt ?? 0, hasFailed, refresh };
}
