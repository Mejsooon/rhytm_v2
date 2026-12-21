// For the log. Our own errors carry only a code; any other message could quote the conversation or the data.
export const errorText = (error: unknown): string | undefined => (error instanceof Error && error.message.startsWith("Assistant") ? error.message : (error as Error | null)?.name);
