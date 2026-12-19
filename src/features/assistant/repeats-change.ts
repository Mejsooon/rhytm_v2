// Answering a question again repeats the change it asked for; the card "Uzupełnij" asks for none. answers: the messages
// from the question on, so the last answer for "Odpowiedz jeszcze raz", and everything after an edited question
export const repeatsChange = (answers: { details: unknown }[]): boolean =>
  answers.some(({ details }) => {
    const { change } = (details ?? {}) as { change?: { card?: { type?: string } } };
    return Boolean(change) && change?.card?.type !== "fill";
  });
