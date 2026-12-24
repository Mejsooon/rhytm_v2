import { useAccount } from "~/auth/session";
import { SignedIn } from "~/screens/account/signed-in";
import { SignedOut } from "~/screens/account/signed-out";

export default function AccountRoute() {
  const account = useAccount();
  if (account.status === "loading") return null;
  return account.status === "out" ? <SignedOut /> : <SignedIn account={account} />;
}
