// Sending an e-mail takes a while and an address without an account sends nothing, so the answer comes no sooner than
// after this time; otherwise its speed would tell whether the account exists.
const MIN_ANSWER_MS = 2000;

export async function evenAnswer<T>(work: Promise<T>): Promise<T> {
  const [result] = await Promise.all([work, new Promise((resolve) => setTimeout(resolve, MIN_ANSWER_MS))]);
  return result;
}
