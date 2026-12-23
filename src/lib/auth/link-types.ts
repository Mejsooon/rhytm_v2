// Allowed types of email links: only these reach verifyOtp (no arbitrary values from the address)
const LINK_TYPES = ["signup", "email", "recovery", "email_change"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export const findLinkType = (value: unknown): LinkType | undefined => LINK_TYPES.find((type) => type === value);

// Confirming a new account: the person also gives the password
export const isSignupLink = (type: LinkType): type is "signup" | "email" => type === "signup" || type === "email";
