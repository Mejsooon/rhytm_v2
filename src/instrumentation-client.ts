import { z } from "zod";

// Without this zod tries `new Function` when a schema is built, and the Content-Security-Policy reports it as blocked
z.config({ jitless: true });
