// Only for looking at the screens in a browser on a computer
let saved: string | null = null;
export const canUseFace = () => true;
export const forgetFaceKey = async () => void (saved = null);
export const saveFaceKey = async (value: string) => {
  saved = value;
  return true;
};
export const readFaceKey = async () => (saved === null ? ("gone" as const) : { value: saved });
