// When the last change was saved: a screen loaded earlier asks again when it comes to the front
let changedAt = 0;
export const markChanged = () => {
  changedAt = Date.now();
};
export const isOutdated = (askedAt: number) => askedAt <= changedAt;
