/**
 * Order sync with the server (ADR-002 §5: Ready never runs ahead of the server).
 */

/**
 * Runs async tasks one after another, in the order they were added, so an older order sync can
 * never land on the server after a newer one or after Ready. A failed task does not stop the next.
 */
export function createSerialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task);
    tail = run.catch(() => undefined);
    return run;
  };
}

/**
 * Marks ready only once the server has accepted the orders. Returns the server's ready flag, or
 * null when the orders were not accepted (then Ready is not sent).
 */
export async function readyAfterSync(sync: () => Promise<boolean>, markReady: () => Promise<boolean>): Promise<boolean | null> {
  if (!(await sync())) return null;
  return markReady();
}
