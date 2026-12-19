// Until the screen draws Markdown
export const withoutBold = (text: string) => text.replaceAll("**", "");
// An answer without its [[K3]] citation markers, for copying and for the preview on the list
export const plainAnswer = (text: string) => withoutBold(text.replace(/ *\[\[[^\]]*\]\]/g, "")).trim();
