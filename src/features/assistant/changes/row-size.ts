// The table of changes holds at most 20 000 bytes of the card and of the operations, each as the text of jsonb, which
// has a space after every ":" and ",". Measured as the text of JSON with a margin for them.
const ROW_LIMIT = 20_000;
const MARGIN = 1.15;
export const fitsLimit = (...values: unknown[]) => values.every((value) => new TextEncoder().encode(JSON.stringify(value)).length * MARGIN <= ROW_LIMIT);
