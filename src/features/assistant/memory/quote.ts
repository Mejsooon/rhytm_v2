const wordsOf = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Whether the person really wrote it: the model gives the quote together with what it wants to remember. One or two words
// can be found in almost any message, so they have to be the whole of it.
export function quoteIsIn(quote: string, message: string): boolean {
  const [part, whole] = [wordsOf(quote), wordsOf(message)];
  if (!part) return false;
  return part.split(" ").length < 3 ? part === whole : ` ${whole} `.includes(` ${part} `);
}

// The whole sentence around the quote, because a part of it can say the opposite: "mam alergii" from "nie mam alergii".
// null = the quote goes over several sentences.
export const sentenceOf = (quote: string, message: string): string | null =>
  message.split(/(?<=[.!?…])\s+(?=\p{Lu})|\n+/u).find((sentence) => quoteIsIn(quote, sentence))?.trim() ?? null;
