/**
 * Runs work beside the requests, again and again, never two at once. Returns the way to stop it.
 * The work looks after its own errors.
 */
export function every(ms: number, work: () => Promise<void>): () => void {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void work().finally(() => { busy = false; });
  }, ms);
  timer.unref();
  return () => clearInterval(timer);
}
