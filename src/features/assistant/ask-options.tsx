"use client";

import { MessageCircleQuestionMark } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CARD_BOX, CARD_FOOT, CardHead } from "./draft-card";
import type { Question } from "./simple/plans/question";

// The question before a plan. A click sends the answer; the person can also write another one.
export function AskOptions({ question: { title, options }, onAnswer }: { question: Question; onAnswer: (text: string) => void }) {
  return (
    <div role="group" aria-label={title} className={CARD_BOX}>
      <CardHead icon={MessageCircleQuestionMark} color="#3f3f46" title={title} tone="gray" status="czekam na wybór" />
      <div className={CARD_FOOT}>
        {options.map((option) => (
          <Button key={option} type="button" size="sm" variant="outline" onClick={() => onAnswer(option)} className="h-auto min-h-8 max-w-full bg-white py-1 text-[13.5px] break-words whitespace-normal">
            {option}
          </Button>
        ))}
      </div>
    </div>
  );
}
