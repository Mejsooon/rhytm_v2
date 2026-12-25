const NAMES = ["toSorted", "toReversed", "toSpliced", "with"] as const;

test("an engine without the copying methods of arrays gets them", () => {
  const real = NAMES.map((name) => [name, Object.getOwnPropertyDescriptor(Array.prototype, name)!] as const);
  for (const name of NAMES) delete (Array.prototype as Partial<unknown[]>)[name];
  try {
    jest.isolateModules(() => require("./array-copies"));
    const list = [3, 1, 2];
    expect(list.toSorted()).toEqual([1, 2, 3]);
    expect(list.toSorted((a, b) => b - a)).toEqual([3, 2, 1]);
    expect(list.toReversed()).toEqual([2, 1, 3]);
    expect(list.toSpliced(1, 1)).toEqual([3, 2]);
    expect(list.toSpliced(1, 0, 9)).toEqual([3, 9, 1, 2]);
    expect(list.toSpliced(1)).toEqual([3]);
    expect(list.with(-1, 7)).toEqual([3, 1, 7]);
    expect(() => list.with(3, 0)).toThrow(RangeError);
    expect(list).toEqual([3, 1, 2]);
    expect(Object.keys(Array.prototype)).toEqual([]);
  } finally {
    for (const [name, descriptor] of real) Object.defineProperty(Array.prototype, name, descriptor);
  }
});
