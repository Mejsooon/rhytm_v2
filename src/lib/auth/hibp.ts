// Have I Been Pwned with k-anonymity: only 5 characters of the hash leave the server. Server-only module, do not import
// it from client components.

/** Fail-open: a network error or a non-2xx response returns false and logs a warning, so that an outage of an external API does not block sign-up. */
export async function isPasswordPwned(
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const digest = await crypto.subtle.digest(
      "SHA-1",
      new TextEncoder().encode(password),
    );
    const hash = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    )
      .join("")
      .toUpperCase();
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);

    // Add-Padding: the response has filler entries with count 0. The 5 s limit keeps a stuck API from blocking sign-up
    // (a timeout counts as a network error → fail-open)
    const res = await fetchFn(
      `https://api.pwnedpasswords.com/range/${prefix}`,
      {
        headers: { "Add-Padding": "true" },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!res.ok) {
      console.warn(`HIBP: odpowiedź ${res.status}, pomijam sprawdzenie`);
      return false;
    }

    const body = await res.text();
    for (const line of body.split(/\r?\n/)) {
      const [lineSuffix, count] = line.trim().split(":");
      if (lineSuffix === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch (error) {
    console.warn("HIBP: błąd sieci, pomijam sprawdzenie", error);
    return false;
  }
}
