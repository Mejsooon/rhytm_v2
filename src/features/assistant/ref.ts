// No imports: client screens use it, and the actions' import graph reaches server-only code.
// "#1a2b3c4d": the start of the id, short enough to repeat without a mistake
export const refOf = (id: string) => `#${id.slice(0, 8)}`;
