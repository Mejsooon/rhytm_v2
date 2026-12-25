// Expo Go on an iPhone runs an engine without these, and neither TypeScript nor the tests notice. Not listed by
// `for…in`, like the real ones.
const copies = {
  toSorted(this: unknown[], compare?: (a: unknown, b: unknown) => number) {
    return [...this].sort(compare);
  },
  toReversed(this: unknown[]) {
    return [...this].reverse();
  },
  toSpliced(this: unknown[], ...change: [start: number, count: number, ...added: unknown[]]) {
    const copy = [...this];
    copy.splice(...change);
    return copy;
  },
  with(this: unknown[], index: number, value: unknown) {
    const at = index < 0 ? this.length + index : index;
    if (at < 0 || at >= this.length) throw new RangeError("Invalid index");
    const copy = [...this];
    copy[at] = value;
    return copy;
  },
};

for (const [name, value] of Object.entries(copies)) {
  // eslint-disable-next-line no-extend-native -- only what is missing
  if (!(name in Array.prototype)) Object.defineProperty(Array.prototype, name, { value, configurable: true, writable: true });
}
