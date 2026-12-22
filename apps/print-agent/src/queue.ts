// Runs tasks one at a time, in the order they were pushed. A slow or stuck task never lets a
// later one jump ahead, and a failing task never stops the queue: the queue only orders work,
// it never decides what a failure means.
export class SerialQueue {
  #tail: Promise<void> = Promise.resolve();

  push<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#tail.then(task);
    this.#tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
