/**
 * Sends quickly changing numbers to the server without losing the last one. Requests go out one at a
 * time, so an older answer can never overwrite a newer one, and a number typed while another is on
 * its way is sent right after it.
 */
export class LatestSender {
  private readonly wanted = new Map<string, number>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private line: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly send: (id: string, value: number) => Promise<void>,
    /** `latest` is false when a newer number is already waiting, so an error about this one is old news. */
    private readonly settled: (id: string, result: { value: number; latest: boolean; error?: unknown }) => void,
    private readonly wait = 450,
  ) {}

  set(id: string, value: number) {
    this.wanted.set(id, value);
    clearTimeout(this.timers.get(id));
    this.timers.set(id, setTimeout(() => void this.sendNow(id), this.wait));
  }

  /** Any other change to the same record, in line with the rest. */
  run<T>(job: () => Promise<T>): Promise<T> {
    const result = this.line.then(job);
    this.line = result.catch(() => undefined);
    return result;
  }

  /** Forget a number that no longer matters, for example because its line is being removed. */
  drop(id: string) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.wanted.delete(id);
  }

  /** Numbers that have not been handed to the server yet, for the moment the page goes away. */
  waiting(): [string, number][] { return [...this.wanted]; }

  /** Send everything now and wait until the server has it. */
  async flush() {
    for (const id of [...this.wanted.keys()]) void this.sendNow(id);
    await this.line;
  }

  private sendNow(id: string) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    return this.run(async () => {
      const value = this.wanted.get(id);
      if (value === undefined) return;
      let error: unknown;
      try { await this.send(id, value); } catch (e) { error = e ?? new Error('failed'); }
      const latest = this.wanted.get(id) === value;
      if (latest) this.wanted.delete(id);
      this.settled(id, { value, latest, error });
    });
  }
}
