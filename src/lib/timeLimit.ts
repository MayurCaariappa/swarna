/** Waits for `work`, but no longer than `ms`. The work itself isn't cancelled. */
export async function withTimeLimit(work: Promise<unknown>, ms: number) {
  let limit: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      work,
      new Promise<void>((resolve) => {
        limit = setTimeout(resolve, ms);
      }),
    ]);
  } finally {
    clearTimeout(limit);
  }
}
