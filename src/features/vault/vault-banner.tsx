import { TriangleAlert } from "lucide-react";

// Brak WebCrypto (stara przeglądarka albo strona bez HTTPS): sejfu nie da się tu otworzyć
export function VaultBanner() {
  return (
    <div role="alert" className="flex items-center gap-2.5 rounded-[12px] border border-[#fbd9bd] bg-[#fff7ed] px-4 py-3 text-sm text-[#7c2d12]">
      <TriangleAlert aria-hidden="true" className="size-4 flex-none" />
      <b className="font-medium">Sejf wymaga nowoczesnej przeglądarki i połączenia HTTPS.</b>
    </div>
  );
}
