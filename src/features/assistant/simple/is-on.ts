import "server-only";

import { isMock } from "../mock-answer";

// With the key of Anthropic the simple agent answers, without it the assistant from before
export const isSimpleAgentOn = () => Boolean(process.env.ANTHROPIC_API_KEY) && !isMock();
