// Rozmyty szkielet pod kartą sejfu (CMPasswords .lk-bg): same kształty, żadnych danych wpisów
export function VaultBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none flex flex-col gap-4 opacity-60 blur-[5px] select-none">
      <div className="flex flex-col gap-2.5 pt-2 pb-1">
        <i className="h-2.5 w-[260px] rounded-[2px] bg-[#e4e4e7]" />
        <i className="h-10 w-[340px] rounded-md bg-[#e4e4e7]" />
      </div>
      <div className="grid h-[120px] grid-cols-6 rounded-[12px] border border-black/[.07] bg-white">
        {Array.from({ length: 6 }, (_, i) => (
          <i key={i} className="border-l border-black/[.07] first:border-l-0" />
        ))}
      </div>
      <div className="flex flex-col overflow-hidden rounded-[12px] border border-black/[.07] bg-white">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex h-11 items-center gap-3 border-t border-black/[.07] px-6 first:border-t-0 first:bg-[#fafafa]">
            <i className="size-6 rounded-md bg-[#e7efe9]" />
            <i className="h-2 w-2/5 rounded-[2px] bg-[#ececef]" />
          </div>
        ))}
      </div>
    </div>
  );
}
