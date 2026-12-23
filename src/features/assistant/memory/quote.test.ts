import { expect, it } from "vitest";

import { quoteIsIn, sentenceOf } from "./quote";

const MESSAGE = "W środy rano pracuję nad „rhytm”,\n a wieczorem   biegam. Kofeiny nie piję po 14:00!";

it("accepts what the person wrote, whatever the case, spaces and marks", () => {
  for (const quote of ["W środy rano pracuję nad rhytm", "w ŚRODY rano\npracuję nad \"rhytm\"", "kofeiny nie piję po 14.00", MESSAGE, "nad rhytm a wieczorem".normalize("NFD")]) expect(quoteIsIn(quote, MESSAGE), quote).toBe(true);
});

it("refuses other words, a part of a word, an empty quote and words from different places", () => {
  for (const quote of ["W środy rano śpię", "środy rano prac", "", " „” ", "W środy rano biegam", "rano nad rhytm"]) expect(quoteIsIn(quote, MESSAGE), quote).toBe(false);
});

it("a quote of one or two words has to be the whole message", () => {
  expect(quoteIsIn("kofeiny nie", MESSAGE)).toBe(false);
  expect(quoteIsIn("jestem weganką", "Jestem weganką.")).toBe(true);
  expect(quoteIsIn("weganką", "Jestem weganką.")).toBe(false);
});

it("a quote is kept with its whole sentence, so that nothing is turned around", () => {
  const message = "Hej! Nie mam alergii na orzechy, np. na laskowe. Mam psa.\nBiegam rano";
  expect(sentenceOf("mam alergii na orzechy", message)).toBe("Nie mam alergii na orzechy, np. na laskowe.");
  expect(sentenceOf("laskowe. Mam psa", message)).toBeNull();
});
