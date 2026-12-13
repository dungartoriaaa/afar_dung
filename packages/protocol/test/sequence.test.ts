import { describe, expect, it } from 'vitest';
import { BLOCK_SIZE, LEASE_MS, ReplayGuard, SequenceSource, blockOf } from '../src/index.js';

function counter(start = 0) {
  let block = start;
  return async () => block++;
}

describe('SequenceSource', () => {
  it('counts up inside a leased block', async () => {
    const source = new SequenceSource(counter(3));
    expect(await source.next()).toBe(3 * BLOCK_SIZE);
    expect(await source.next()).toBe(3 * BLOCK_SIZE + 1);
  });

  it('leases a fresh block once the lease is old', async () => {
    let now = 0;
    const source = new SequenceSource(counter(), () => now);
    await source.next();
    now = LEASE_MS;
    expect(blockOf(await source.next())).toBe(1);
  });

  it('leases once for concurrent callers and never repeats a number', async () => {
    let leases = 0;
    const source = new SequenceSource(async () => leases++);
    const seqs = await Promise.all(Array.from({ length: 50 }, () => source.next()));
    expect(leases).toBe(1);
    expect(new Set(seqs).size).toBe(50);
  });

  it('refuses a lease that does not move forward', async () => {
    let now = 0;
    const source = new SequenceSource(async () => 4, () => now);
    await source.next();
    now = LEASE_MS;
    await expect(source.next()).rejects.toMatchObject({ code: 'malformed' });
  });
});

describe('ReplayGuard', () => {
  it('accepts interleaved writers and refuses repeats', () => {
    const guard = new ReplayGuard();
    const a = 1 * BLOCK_SIZE;
    const b = 2 * BLOCK_SIZE;
    expect([a, b + 5, a + 1, b + 6].map(seq => guard.accept(seq))).toEqual([true, true, true, true]);
    expect(guard.accept(a + 1)).toBe(false);
    expect(guard.accept(b + 2)).toBe(false);
  });

  it('survives a restart through its state', () => {
    const guard = new ReplayGuard();
    guard.accept(7);
    const restored = new ReplayGuard(JSON.parse(JSON.stringify(guard.state())));
    expect(restored.accept(7)).toBe(false);
    expect(restored.accept(8)).toBe(true);
  });

  it('forgets the oldest block past the window and refuses it afterwards', () => {
    const guard = new ReplayGuard(undefined, 2);
    guard.accept(0);
    guard.accept(BLOCK_SIZE);
    guard.accept(2 * BLOCK_SIZE);
    expect(guard.state().floor).toBe(1);
    expect(guard.accept(5)).toBe(false);
    expect(guard.accept(BLOCK_SIZE + 1)).toBe(true);
  });
});
