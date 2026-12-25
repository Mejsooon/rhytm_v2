import { useLocalSearchParams } from "expo-router";
import { useEffect, useEffectEvent } from "react";

import { CODE_FAILED, finishWithCode } from "~/auth/provider";
import { useAccount } from "~/auth/session";
import { useToast } from "~/components/toast";
import { SignedIn } from "~/screens/account/signed-in";
import { SignedOut } from "~/screens/account/signed-out";

export default function AccountRoute() {
  const account = useAccount();
  const toast = useToast();
  // Back from Google or Apple. Android may have closed the app in the meantime, so nobody else is waiting for it.
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { status } = account;
  const finish = useEffectEvent(async (received: string) => {
    if ((await finishWithCode(received)) === false) toast(CODE_FAILED);
  });
  useEffect(() => {
    if (code && status === "out") void finish(code);
  }, [code, status]);

  if (status === "loading") return null;
  return account.status === "out" ? <SignedOut /> : <SignedIn account={account} />;
}
