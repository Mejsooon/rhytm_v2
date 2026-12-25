// Signing in with Google and Apple. The code that comes back opens only with its other half (PKCE), which stays on this
// phone, so another app that catches it, or a link from a stranger, gets nothing.
import * as AppleAuthentication from "expo-apple-authentication";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { isProviderOn, openWithAppleToken, openWithCode, providerPage } from "./session";

export type Provider = "google" | "apple";
// The account screen: Android opens the address in the app as well, and there the user already is
const RETURN = "pl.rhytm.app://konto";

const NAMES: Record<Provider, string> = { google: "Google", apple: "Apple" };
const failure = (provider: Provider) => `Nie udało się zalogować z ${NAMES[provider]}. Spróbuj ponownie albo użyj e-maila.`;
export const CODE_FAILED = "Nie udało się dokończyć logowania. Spróbuj ponownie albo użyj e-maila.";
// Supabase says "access_denied" for its own refusals too, and then adds a code
export const isRefusal = (error: string | null | undefined, code: string | null | undefined) => !!error && (error !== "access_denied" || !!code);

const taken = new Set<string>();
// On Android the same code can come twice: from the browser and as an address of the app. null = already taken care of,
// or nobody asked for it.
export async function finishWithCode(code: string): Promise<boolean | null> {
  if (taken.has(code)) return null;
  taken.add(code);
  return openWithCode(code);
}

async function askApple(): Promise<string | null> {
  const nonce = Crypto.randomUUID();
  const { identityToken } = await AppleAuthentication.signInAsync({
    requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce),
  });
  return identityToken && (await openWithAppleToken(identityToken, nonce)) ? null : failure("apple");
}

async function askInBrowser(provider: Provider): Promise<string | null> {
  const result = await WebBrowser.openAuthSessionAsync(await providerPage(provider, RETURN), RETURN);
  if (result.type !== "success") return null;
  const answer = new URL(result.url).searchParams;
  const code = answer.get("code");
  if (code) return (await finishWithCode(code)) === false ? failure(provider) : null;
  return isRefusal(answer.get("error"), answer.get("error_code")) ? failure(provider) : null;
}

// The welcome and the login screen have the same buttons, and a second request would spoil the first
let isAsking = false;
// The reason it did not work, in words. null = signed in, or the user has changed their mind.
export async function signInWith(provider: Provider): Promise<string | null> {
  // Expo Go has no address of its own to come back to
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return `Logowanie z ${NAMES[provider]} działa tylko w pełnej wersji aplikacji. Użyj e-maila.`;
  if (isAsking) return null;
  isAsking = true;
  try {
    // The browser would show a page of an error instead
    if (!(await isProviderOn(provider))) return `Logowanie z ${NAMES[provider]} jeszcze nie działa. Użyj e-maila.`;
    return await (provider === "apple" && Platform.OS === "ios" ? askApple() : askInBrowser(provider));
  } catch (error) {
    return (error as { code?: string }).code === "ERR_REQUEST_CANCELED" ? null : failure(provider);
  } finally {
    isAsking = false;
  }
}
