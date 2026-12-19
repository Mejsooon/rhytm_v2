// An answer without its [[K3]] citation markers, for copying and for the preview on the list
export const plainAnswer = (text: string) => text.replace(/ *\[\[[^\]]*\]\]/g, "").trim();
