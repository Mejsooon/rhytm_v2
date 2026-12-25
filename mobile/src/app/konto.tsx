import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent } from "react";

import { CODE_FAILED, finishWithCode, isRefusal } from "~/auth/provider";
import { useAccount } from "~/auth/session";
import { useToast } from "~/components/toast";
import { SignedIn } from "~/screens/account/signed-in";
import { SignedOut } from "~/screens/account/signed-out";

export default function AccountRoute() {
  const account = useAccount();
  const toast = useToast();
  // Back from Google or Apple. Android may have closed the app in the meantime, so nobody else is waiting for it.
  const { code, error, error_code: errorCode } = useLocalSearchParams<{ code?: string; error?: string; error_code?: string }>();
  const router = useRouter();
  const { status } = account;
  const finish = useEffectEvent(async () => {
    // Used up at once, so that it does not sign in after a later signing out
    router.setParams({ code: undefined, error: undefined, error_code: undefined });
    if (status !== "out") return;
    if (code ? (await finishWithCode(code)) === false : isRefusal(error, errorCode)) toast(CODE_FAILED);
  });
  const isBack = !!(code || error);
  useEffect(() => {
    if (isBack && status !== "loading") void finish();
  }, [isBack, status]);

  if (status === "loading") return null;
  return account.status === "out" ? <SignedOut /> : <SignedIn account={account} />;
}
