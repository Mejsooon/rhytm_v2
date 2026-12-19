// Answering a question again repeats the change it asked for. answers: the messages from the question on, so the last
// answer for "Odpowiedz jeszcze raz", and everything after an edited question
export const repeatsChange = (answers: { details: unknown }[]): boolean => answers.some(({ details }) => Boolean((details as { change?: unknown } | null)?.change));
