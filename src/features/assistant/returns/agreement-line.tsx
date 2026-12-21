import { Flag } from "lucide-react";

// After the answer that made it
export function AgreementLine({ text }: { text: string }) {
  return (
    <div role="note" className="flex items-center gap-2.5 text-[12.5px] leading-[18px] text-[#2f5239] before:h-px before:min-w-3 before:flex-1 before:bg-brand/25 before:content-[''] after:h-px after:min-w-3 after:flex-1 after:bg-brand/25 after:content-['']">
      <span className="flex min-w-0 items-start gap-1.5 px-1">
        <Flag size={13} aria-hidden="true" className="mt-[2.5px] flex-none" />
        <span className="min-w-0 break-words">
          <b className="mr-0.5 font-medium">Ustalenie</b> {text}
        </span>
      </span>
    </div>
  );
}
