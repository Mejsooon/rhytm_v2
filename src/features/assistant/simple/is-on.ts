import "server-only";

import { isMock } from "./mock-model";

// Without the key of Anthropic nobody can answer
export const isAssistantOn = () => Boolean(process.env.ANTHROPIC_API_KEY) || isMock();
