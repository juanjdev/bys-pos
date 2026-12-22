import { describe, expect, it } from 'vitest';
import { SerialQueue } from './queue.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('SerialQueue', () => {
  it('runs tasks one at a time, in push order, even when an earlier one is slower', async () => {
    const queue = new SerialQueue();
    const order: number[] = [];

    const a = queue.push(async () => {
      await sleep(20);
      order.push(1);
    });
    const b = queue.push(async () => {
      order.push(2);
    });

    await Promise.all([a, b]);
    expect(order).toEqual([1, 2]);
  });

  it('keeps running later tasks after an earlier one rejects', async () => {
    const queue = new SerialQueue();
    const order: string[] = [];

    const a = queue.push(async () => {
      order.push('a');
      throw new Error('boom');
    });
    const b = queue.push(async () => {
      order.push('b');
    });

    await expect(a).rejects.toThrow('boom');
    await b;
    expect(order).toEqual(['a', 'b']);
  });

  it('returns each task its own result', async () => {
    const queue = new SerialQueue();

    const a = queue.push(async () => 1);
    const b = queue.push(async () => 2);

    expect(await a).toBe(1);
    expect(await b).toBe(2);
  });
});
