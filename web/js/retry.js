// Phones drop connections. Everything the app downloads is tried a few times before giving up.
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function attempt(work, { tries = 4, wait = 500, limit = 30000 } = {}) {
  for (let n = 0; ; n++) {
    let timer;
    try {
      return await Promise.race([work(n), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Took too long")), limit); })]);
    } catch (error) {
      if (n + 1 >= tries) throw error;
      await pause(wait * 2 ** n);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Every other time, a file that failed is asked for under a new address, because browsers remember failed scripts. */
export const again = (url, n) => (n % 2 && !url.startsWith("data:") ? `${url}?try=${n}` : url);
