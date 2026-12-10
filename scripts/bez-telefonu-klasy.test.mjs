import { describe, expect, it } from "vitest";
import { mapClasses, mapSource } from "./bez-telefonu-klasy.mjs";

const klasy = (s) => mapClasses(s).napis;

describe("bez-telefonu-klasy", () => {
  it("usuwa tokeny telefonu bez podwójnych spacji", () => {
    expect(klasy("flex max-[799px]:hidden gap-2")).toBe("flex gap-2");
    expect(klasy("max-[799px]:px-4 flex")).toBe("flex");
    expect(klasy("flex max-[799px]:px-4")).toBe("flex");
    expect(klasy("max-[799px]:px-4")).toBe("");
    expect(klasy("a max-[799px]:b max-[799px]:c d")).toBe("a d");
  });

  it("min-[800px]:X → X, także z kolejnymi wariantami i w selektorach", () => {
    expect(klasy("flex min-[800px]:hover:bg-muted")).toBe("flex hover:bg-muted");
    expect(klasy("min-[800px]:[&>[data-slot=card]]:grid")).toBe("[&>[data-slot=card]]:grid");
    expect(klasy("max-[1100px]:min-[800px]:grid-cols-1")).toBe("max-[1100px]:grid-cols-1");
    expect(klasy("group-hover:min-[800px]:opacity-100")).toBe("group-hover:opacity-100");
    expect(klasy("max-[799px]:[&_svg]:size-5 min-[800px]:[&_svg]:size-4")).toBe("[&_svg]:size-4");
  });

  it("usuwa klasę bazową przykrytą na webie przez awansowaną", () => {
    expect(mapClasses("px-6 min-[800px]:px-8")).toEqual({ napis: "px-8", przykryte: ["px-6"] });
    expect(klasy("flex min-[800px]:hidden")).toBe("hidden");
    expect(klasy("hover:bg-a min-[800px]:hover:bg-b bg-c")).toBe("hover:bg-b bg-c");
    // max-* jest w CSS przed min-[800px], więc na webie przegrywał
    expect(klasy("max-[1100px]:gap-2 min-[800px]:gap-4")).toBe("gap-4");
    // p-4 przykrywał px-6 (twMerge), ale px-6 nie przykrywa p-4
    expect(klasy("px-6 min-[800px]:p-4")).toBe("p-4");
    expect(klasy("p-4 min-[800px]:px-6")).toBe("p-4 px-6");
    // leading-* zostaje mimo text-[…] (tailwind-merge je łączy, CSS nie)
    expect(klasy("leading-none min-[800px]:text-[96px]")).toBe("leading-none text-[96px]");
  });

  it("zostawia klasy z innymi wariantami i bez konfliktu", () => {
    expect(klasy("hover:bg-a min-[800px]:bg-b")).toBe("hover:bg-a bg-b");
    expect(klasy("min-[1101px]:gap-6 min-[800px]:gap-4")).toBe("min-[1101px]:gap-6 gap-4");
    expect(klasy("sm:px-2 min-[800px]:px-4")).toBe("sm:px-2 px-4");
    expect(klasy("text-sm  font-medium")).toBe("text-sm  font-medium");
  });

  it("zmienia tylko napisy z wariantami, linia z samym tokenem znika", () => {
    const src = 'cn("flex max-[799px]:hidden", a && "min-[800px]:px-2", "x")\nconst T = `a\n  max-[799px]:b\n  c`;';
    expect(mapSource(`"flex max-[799px]:before:content-[''] gap-2 after:content-['']"`).src).toBe(`"flex gap-2 after:content-['']"`);
    expect(mapSource(src).src).toBe('cn("flex", a && "px-2", "x")\nconst T = `a\n  c`;');
  });

  it("sprząta puste napisy: atrybut, argument, asercję o samych klasach telefonu", () => {
    expect(mapSource('<div className="max-[799px]:px-4" id="a" />').src).toBe('<div id="a" />');
    expect(mapSource('cn("flex", ok && "max-[799px]:px-4")').src).toBe('cn("flex")');
    expect(mapSource('cn("max-[799px]:px-4", "flex")').src).toBe('cn("flex")');
    const test = 'it("x", () => {\n    expect(a).toHaveClass("max-[799px]:h-11", "max-[799px]:px-2");\n    expect(\n      b,\n    ).not.toHaveClass("max-[799px]:hidden");\n    expect(c).toHaveClass("h-7", "max-[799px]:h-11");\n});';
    expect(mapSource(test).src).toBe('it("x", () => {\n    expect(c).toHaveClass("h-7");\n});');
    // czego sprzątanie nie obejmuje, zostaje jako "" i trafia do raportu
    expect(mapSource('f("max-[799px]:px-4")')).toMatchObject({ src: 'f("")', puste: 1 });
  });
});
