// The weight, for advice about food and training. It belongs to the consent for Food and never goes into a search.
export const weightText = (kg: number) => `Waga tej osoby: ${String(kg).replace(".", ",")} kg.`;

// Forms that tell the gender, only counted in the evaluation: "dodał(a)", "zrobiłeś(-aś)", "jadłeś/aś", "spałeś"
const BRACKETS = /\p{L}+(?:\((?:-?aś|-?eś|-?am|-?em|a|y|e)\)|\/-?(?:aś|eś|am|em|a)(?!\p{L}))/giu;
const VERBS = /(?<!\p{L})\p{L}{2,}(?:łeś|łaś|łbyś|łabyś)(?!\p{L})/giu;
export const genderedForms = (text: string): string[] => [...new Set([...(text.match(BRACKETS) ?? []), ...(text.match(VERBS) ?? [])])];
