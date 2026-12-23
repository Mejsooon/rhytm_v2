// Agreements, memory and missing data. The tools only collect; storeNotes writes it down once the answer is saved, so a
// stopped or deleted answer notes nothing.
import type { SupabaseClient } from "@supabase/supabase-js";
import { tool, type ToolSet } from "ai";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { shortDay } from "@/features/sport/week-model";
import type { Database } from "@/types/database";
import { loadAccess, type Access } from "../access";
import { oneLine } from "../context/facts";
import { errorText } from "../error-text";
import { deleteMemories, loadModelMemories, MAX_MEMORIES, MAX_MEMORY_CHARS, memoryLines, memoryNumber, storeMemories, type MemoryView } from "../memory/memory-store";
import { quoteIsIn, sentenceOf } from "../memory/quote";
import { isEnough, measureNeeds, NEED_SOURCES, type Need, type NeedKey } from "../returns/missing-data";
import { dropReturn, isReturnDate, loadAgreement, MAX_RETURN_CHARS, MAX_RETURN_DAYS, storeReturn, type ReturnView } from "../returns/return-store";
import { SOURCES, type SourceKey } from "../sources";

type Db = SupabaseClient<Database>;

// said: the own sentence of the person behind the text, null when it is too long to keep
export type Notes = { remember: { text: string; said: string | null }[]; forget: string[]; agreement: { text: string; dueOn: IsoDate } | null; isCancelled: boolean; need: Need | null };
type NoteDeps = {
  notes: Notes;
  // The message that is being answered
  question: string;
  today: IsoDate;
  memoryOn: boolean;
  returnsOn: boolean;
  // Something from the web is in front of the model, and it could be behind the call
  isFromWeb: () => boolean;
  // In the order of their numbers
  memories: MemoryView[];
  // false = switched off in the settings
  mayRead: (source: SourceKey) => Promise<boolean>;
  measure: (needs: NeedKey[]) => Promise<Need>;
};

const NOT_AFTER_WEB = "Nic się nie zmieniło: w tej rozmowie był przeszukiwany internet, więc ta osoba musi zrobić to sama";
const LATER = "Zapisze się razem z Twoją odpowiedzią, więc pisz o tym jak o zrobionym.";

export function noteTools({ notes, question, today, memoryOn, returnsOn, isFromWeb, memories, mayRead, measure }: NoteDeps): ToolSet {
  // Of every call in this answer, because there is one card
  const asked = new Set<NeedKey>();
  return {
    ...(memoryOn && {
      remember: tool({
        description: "Zapamiętuje na przyszłe rozmowy jedną trwałą rzecz, którą ta osoba mówi o sobie w wiadomości, na którą odpowiadasz.",
        inputSchema: z.object({ text: z.string().max(MAX_MEMORY_CHARS).describe("krótko, w trzeciej osobie"), quote: z.string().max(500).describe("dosłowny fragment tej wiadomości, co najmniej 3 słowa albo cała wiadomość") }),
        execute: async ({ text, quote }) => {
          const line = oneLine(text);
          if (!line || !quoteIsIn(quote, question)) return "Nie zapamiętane. Fragment musi stać dosłownie w wiadomości, na którą odpowiadasz.";
          const sentence = oneLine(sentenceOf(quote, question) ?? "");
          const said = sentence && [...sentence].length <= MAX_MEMORY_CHARS ? sentence : null;
          if (isFromWeb() && !said) return `Nie zapamiętane: po przeszukaniu internetu zapisuje się tylko jedno całe zdanie tej osoby, do ${MAX_MEMORY_CHARS} znaków.`;
          const accepted = `Przyjęte: ${line}. ${LATER}`;
          if (notes.remember.some((r) => r.text === line)) return accepted;
          if (memories.length - notes.forget.length + notes.remember.length >= MAX_MEMORIES) return `Nie zapamiętane: pamięć jest pełna (${MAX_MEMORIES} rzeczy). Powiedz o tym i zapytaj, co można zapomnieć.`;
          notes.remember.push({ text: line, said });
          return accepted;
        },
      }),
      forget: tool({
        description: "Zapomina jedną zapamiętaną rzecz, gdy ta osoba o to prosi albo gdy to już nieprawda. Żeby poprawić rzecz, zapomnij ją i zapamiętaj nową.",
        inputSchema: z.object({ id: z.string().max(10).describe("numer z listy zapamiętanych, np. M2") }),
        execute: async ({ id }) => {
          if (isFromWeb()) return `${NOT_AFTER_WEB} w Ustawieniach asystenta.`;
          const memory = memories.find((_, i) => memoryNumber(i) === id);
          if (!memory) return "Nic nie zapomniane: nie ma takiego numeru na liście zapamiętanych.";
          if (!notes.forget.includes(memory.id)) notes.forget.push(memory.id);
          return `Przyjęte: zapomniane. ${LATER}`;
        },
      }),
    }),
    ...(returnsOn && {
      set_return: tool({
        description: "Zapisuje ustalenie z tej rozmowy i dzień, w którym do niego wrócisz i sprawdzisz w danych, jak poszło. Rozmowa ma jedno ustalenie: nowe zastępuje poprzednie.",
        inputSchema: z.object({ text: z.string().max(MAX_RETURN_CHARS).describe("co zostało ustalone, np. „kładziesz się przed 23 w dni biegania”"), date: isoDateSchema.describe("RRRR-MM-DD") }),
        execute: async ({ text, date }) => {
          const line = oneLine(text);
          if (!line) return "Nic nie zapisane: brakuje treści ustalenia.";
          if (!isReturnDate(date, today)) return `Nic nie zapisane: data musi być od ${addDays(today, 1)} do ${addDays(today, MAX_RETURN_DAYS)}.`;
          notes.agreement = { text: line, dueOn: date };
          return `Przyjęte: ${line}, powrót ${shortDay(date)}. ${LATER}`;
        },
      }),
      missing_data: tool({
        description: "Sprawdza, czy jest dość danych do wniosku o śnie (nights) albo o wykonaniu planu i porach dnia (blocks). Gdy brakuje, pod odpowiedzią pojawi się karta z postępem i przyciskiem „Daj znać, gdy się uzbiera”. Użyj, zanim odpowiesz na pytanie o taką zależność.",
        inputSchema: z.object({ needs: z.array(z.enum(["nights", "blocks"])).min(1).max(2) }),
        execute: async ({ needs }) => {
          const off: string[] = [];
          for (const key of needs) if (!(await mayRead(NEED_SOURCES[key]))) off.push(SOURCES[NEED_SOURCES[key]].short);
          if (off.length > 0) return `${off.join(", ")}: wyłączone w Ustawieniach asystenta.`;
          for (const key of needs) asked.add(key);
          const keys = [...asked];
          const need = await measure(keys);
          // A call that came meanwhile measures more, so its result is the one that counts
          if (keys.length === asked.size) notes.need = isEnough(need) ? null : need;
          if (isEnough(need)) return "Danych wystarczy. Przeczytaj je i odpowiedz.";
          const rows = need.rows.map((r) => `${r.key === "nights" ? "noce" : "zrobione bloki"}: ${r.have} z ${r.need}`).join(", ");
          return `Za mało danych do wniosku (${rows}). ${need.expectedOn ? `W tym tempie uzbiera się do ${shortDay(need.expectedOn)}.` : "W tym tempie jeszcze się nie uzbiera."} Liczby i datę pokazuje karta pod odpowiedzią, więc ich nie przepisuj. Powiedz wprost, że jeszcze tego nie wiadomo.`;
        },
      }),
    }),
    cancel_return: tool({
      description: "Kasuje powrót do tej rozmowy, gdy ta osoba nie chce o czymś rozmawiać albo nie chce, żeby do tego wracać.",
      inputSchema: z.object({}),
      execute: async () => {
        if (isFromWeb()) return `${NOT_AFTER_WEB}: przy dacie powrotu w tej rozmowie wybiera „Nie wracaj do tego”.`;
        notes.agreement = null;
        notes.isCancelled = true;
        return `Przyjęte: do tego tematu nie będzie powrotu. ${LATER}`;
      },
    }),
  };
}

// What was really stored. droppedReturns: the return that was open before is not any more, so apply it before `returns`
export type StoredNotes = { returns?: ReturnView[]; memories?: MemoryView[]; forgotten?: string[]; droppedReturns?: true };

// sources: what the answer was made from, so also the agreement. isFromWeb: it had a page from the web in front of it
type Answer = { conversationId: string; messageId: string; sources: SourceKey[]; isFromWeb: boolean };

// Never throws: the answer is there already, and a note that failed is only left out
export async function storeNotes(supabase: Db, userId: string, { remember, forget, agreement, isCancelled }: Notes, at: Answer): Promise<StoredNotes> {
  const stored: StoredNotes = {};
  const attempt = async (store: () => Promise<void>) => {
    try {
      await store();
    } catch (error) {
      console.error("Assistant: note not stored", errorText(error));
    }
  };
  // A switch turned off while the answer was being made counts. When that cannot be read, nothing new is kept.
  let access: Pick<Access, "memoryOn" | "returnsOn"> = { memoryOn: false, returnsOn: false };
  if (remember.length > 0 || agreement) await attempt(async () => void (access = await loadAccess(supabase, userId)));
  // The model could have written the text on the order of a page, but this is what the person has really said
  const texts = [...new Set(remember.flatMap(({ text, said }) => (at.isFromWeb ? (said ?? []) : text)))];
  if (texts.length > 0 && access.memoryOn) await attempt(async () => void (stored.memories = await storeMemories(supabase, userId, texts, at)));
  // Afterwards, because a corrected memory must not be lost for one that is not there
  if (forget.length > 0 && !at.isFromWeb && (texts.length === 0 || stored.memories)) await attempt(async () => {
    await deleteMemories(supabase, userId, forget);
    stored.forgotten = forget;
  });
  if (isCancelled && !at.isFromWeb) await attempt(async () => {
    if (await dropReturn(supabase, userId, at.conversationId)) stored.droppedReturns = true;
  });
  if (agreement && access.returnsOn) await attempt(async () => {
    const { stored: view, hasReplaced } = await storeReturn(supabase, userId, { conversation_id: at.conversationId, message_id: at.messageId, kind: "agreement", text: agreement.text, sources: at.sources, due_on: agreement.dueOn });
    stored.returns = [view];
    if (hasReplaced) stored.droppedReturns = true;
  });
  return stored;
}

type Input = { supabase: Db; userId: string; conversationId: string; question: string; today: IsoDate; access: Pick<Access, "memoryOn" | "returnsOn" | "sources">; mayRead: NoteDeps["mayRead"]; isFromWeb: NoteDeps["isFromWeb"] };

// The notes of one answer. header: what the model is told about the earlier ones, sources: what that was made from. Throws on a read error.
export async function startNotes({ supabase, userId, conversationId, question, today, access: { memoryOn, returnsOn, sources }, mayRead, isFromWeb }: Input) {
  const [memories, agreement] = await Promise.all([memoryOn ? loadModelMemories(supabase, userId) : [], loadAgreement(supabase, userId, conversationId, sources)]);
  const notes: Notes = { remember: [], forget: [], agreement: null, isCancelled: false, need: null };
  return {
    header: [...memoryLines(memories), ...agreement.lines],
    sources: agreement.sources,
    tools: noteTools({ notes, question, today, memoryOn, returnsOn, isFromWeb, memories, mayRead, measure: (needs) => measureNeeds(supabase, userId, needs, today) }),
    notes,
  };
}
