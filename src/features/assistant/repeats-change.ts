type Answer = { id?: string; details: unknown };
type Saved = { messageId: string | null; state: string; appliedAt: string | null };

// Answering a question again repeats the change it asked for. The card "Uzupełnij" asks for none, so only one that was
// saved counts: it would be gone from the conversation. answers: the messages from the question on, so the last answer
// for "Odpowiedz jeszcze raz", and everything after an edited question
export const repeatsChange = (answers: Answer[], changes: Saved[] = []): boolean =>
  answers.some(({ id, details }) => {
    const { change } = (details ?? {}) as { change?: { card?: { type?: string } } };
    if (!change) return false;
    return change.card?.type !== "fill" || changes.some((c) => c.messageId === id && (c.appliedAt !== null || c.state === "applying"));
  });
