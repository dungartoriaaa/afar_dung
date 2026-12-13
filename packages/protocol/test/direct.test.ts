import { describe, expect, it } from 'vitest';
import {
  ACK_BLOCKS, BLOCK_SIZE, DIRECT_MESSAGE_BYTES, DirectPath, FrameJoiner, RELAY_GRACE_MS, ReplayGuard, STUCK_MS,
  ackFrame, covers, recentMarks, splitEnvelope, type Marks,
} from '../src/index.js';

const envelope = (ct: string) => JSON.stringify({ v: 1, room: 'r', from: 'computer', to: 'p', seq: 1, iv: 'i', ct });

describe('frames', () => {
  it('sends a small envelope whole and a large one in parts that join back', () => {
    const small = envelope('x');
    expect(splitEnvelope(small, 1)).toEqual([small]);
    const large = envelope('B'.repeat(200 * 1024));
    const parts = splitEnvelope(large, 9);
    expect(parts.length).toBe(Math.ceil(large.length / 15_000));
    for (const part of parts) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(DIRECT_MESSAGE_BYTES);
    const joiner = new FrameJoiner();
    for (const part of parts.slice(0, -1)) expect(joiner.push(part)).toBeUndefined();
    expect(joiner.push(parts.at(-1)!)).toEqual({ t: 'envelope', json: large });
    expect(joiner.push(small)).toEqual({ t: 'envelope', json: small });
  });

  it('reads the helper\'s parts, whose keys come sorted', () => {
    const joiner = new FrameJoiner();
    expect(joiner.push('{"d":"{\\"v\\":1,","i":0,"id":3,"n":2,"t":"p"}')).toBeUndefined();
    expect(joiner.push('{"d":"\\"ct\\":\\"x\\"}","i":1,"id":3,"n":2,"t":"p"}')).toEqual({ t: 'envelope', json: '{"v":1,"ct":"x"}' });
  });

  it('reads control frames and refuses anything else', () => {
    const joiner = new FrameJoiner();
    expect(joiner.push('{"t":"hb"}')).toEqual({ t: 'hb' });
    expect(joiner.push('{"t":"bye"}')).toEqual({ t: 'bye' });
    expect(joiner.push(ackFrame([[3, 3 * BLOCK_SIZE + 2]]))).toEqual({ t: 'ack', marks: [[3, 3 * BLOCK_SIZE + 2]] });
    const parts = splitEnvelope(envelope('C'.repeat(40_000)), 4);
    for (const bad of [
      'not json', '[]', '{"t":"hb","x":1}', '{"t":"ack","marks":[[1,-1]]}', '{"t":"nope"}', parts[1]!,
      '{"t":"p","id":1,"i":0,"n":1,"d":"x"}',
    ]) expect(() => new FrameJoiner().push(bad), bad).toThrow();
    const interrupted = new FrameJoiner();
    interrupted.push(parts[0]!);
    expect(() => interrupted.push(envelope('y'))).toThrow();
  });
});

describe('marks', () => {
  it('names the newest blocks a guard keeps', () => {
    const guard = new ReplayGuard();
    for (let block = 0; block < ACK_BLOCKS + 5; block++) guard.accept(block * BLOCK_SIZE + 1);
    const marks = recentMarks(guard.state());
    expect(marks.length).toBe(ACK_BLOCKS);
    expect(marks[0]).toEqual([ACK_BLOCKS + 4, (ACK_BLOCKS + 4) * BLOCK_SIZE + 1]);
  });

  it('covers a number its block reached, and an old block\'s once the marks are full of newer ones', () => {
    const marks: Marks = [[5, 5 * BLOCK_SIZE + 10]];
    expect(covers(marks, 5 * BLOCK_SIZE + 10)).toBe(true);
    expect(covers(marks, 5 * BLOCK_SIZE + 11)).toBe(false);
    expect(covers(marks, 4 * BLOCK_SIZE)).toBe(false);
    const full: Marks = Array.from({ length: ACK_BLOCKS }, (_, i) => [10 + i, (10 + i) * BLOCK_SIZE]);
    expect(covers(full, 9 * BLOCK_SIZE + 99)).toBe(true);
    expect(covers(full, 50 * BLOCK_SIZE)).toBe(false);
  });
});

describe('DirectPath', () => {
  const at = (seq: number) => ({ seq });
  const B = 7 * BLOCK_SIZE;
  const none = { direct: false, resend: [], replay: [] };
  const keeping = (now: () => number) => {
    const path = new DirectPath<{ seq: number }>(now);
    path.keepsTail = true;
    return path;
  };

  it('moves to a link at once, writing first what the relay took and the receiver has not confirmed', () => {
    const path = keeping(() => 0);
    expect(path.plan(undefined)).toEqual(none);
    path.sent(at(B + 1), false);
    path.sent(at(B + 2), false);
    path.sent(at(B + 3), false);
    path.acked([[7, B + 1]]);
    expect(path.plan('link')).toEqual({ direct: true, resend: [], replay: [at(B + 2), at(B + 3)] });
    expect(path.current).toBe('link');
    // The replayed messages wait for the link's acknowledgement like any other.
    expect(path.waiting).toBe(2);
    expect(path.plan('link')).toEqual({ direct: true, resend: [], replay: [] });
  });

  it('with everything confirmed, moves without writing anything again', () => {
    const path = keeping(() => 0);
    path.sent(at(B + 1), false);
    path.acked([[7, B + 1]]);
    expect(path.plan('link')).toEqual({ direct: true, resend: [], replay: [] });
  });

  it('while the tail is longer than it keeps, waits for the acknowledgement or the grace', () => {
    let now = 0;
    const path = keeping(() => now);
    for (let seq = 1; seq <= 600; seq++) path.sent(at(B + seq), false);
    expect(path.plan('link')).toEqual(none);
    // The receiver confirmed past what the tail let go of: the rest is replayed.
    path.acked([[7, B + 100]]);
    const plan = path.plan('link');
    expect([plan.direct, plan.replay.length, plan.replay[0]]).toEqual([true, 500, at(B + 101)]);

    const late = keeping(() => now);
    for (let seq = 1; seq <= 600; seq++) late.sent(at(B + seq), false);
    now = RELAY_GRACE_MS - 1;
    expect(late.plan('link').direct).toBe(false);
    now = RELAY_GRACE_MS;
    expect(late.plan('link')).toEqual({ direct: true, resend: [], replay: [] });
  });

  it('sends again, first and in order, what the link took and did not confirm when it goes', () => {
    const path = keeping(() => 0);
    path.plan('one');
    for (const seq of [1, 2, 3, 4]) path.sent(at(B + seq), true);
    expect(path.acked([[7, B + 2]])).toEqual([at(B + 1), at(B + 2)]);
    // The link closed: 3 and 4 go by the relay, and the next link gets them again first.
    expect(path.plan(undefined)).toEqual({ ...none, resend: [at(B + 3), at(B + 4)] });
    path.sent(at(B + 5), false);
    expect(path.plan('two')).toEqual({ direct: true, resend: [], replay: [at(B + 3), at(B + 4), at(B + 5)] });
  });

  it('moving from one link straight to another, writes the leftovers of the old one on the new one only', () => {
    const path = keeping(() => 0);
    path.plan('one');
    path.sent(at(B + 1), true);
    path.sent(at(B + 2), true);
    path.acked([[7, B + 1]]);
    expect(path.plan('two')).toEqual({ direct: true, resend: [], replay: [at(B + 2)] });
  });

  it('gives up on a link that acknowledged nothing for STUCK_MS, and never takes a failed link again', () => {
    let now = 0;
    const path = keeping(() => now);
    path.plan('one');
    expect(path.waitedMs).toBe(0);
    path.sent(at(B + 1), true);
    now = STUCK_MS - 1;
    expect([path.plan('one').direct, path.waitedMs]).toEqual([true, STUCK_MS - 1]);
    now = STUCK_MS;
    expect(path.plan('one')).toEqual({ ...none, resend: [at(B + 1)], close: 'one' });
    // Still listed as open a moment later, it is not taken again; a new link is, with the resend first.
    expect(path.plan('one')).toEqual(none);
    expect(path.plan('two')).toEqual({ direct: true, resend: [], replay: [at(B + 1)] });
  });

  it('hands back a failed batch with what came before it, and stays off that link', () => {
    const path = keeping(() => 0);
    path.plan('one');
    path.sent(at(B + 1), true);
    path.sent(at(B + 2), true);
    expect(path.fallback()).toEqual([at(B + 1), at(B + 2)]);
    expect(path.current).toBeUndefined();
    expect(path.plan('one').direct).toBe(false);
  });

  it('keeps nothing while no link may come, so a link then waits for the acknowledgement', () => {
    const path = new DirectPath<{ seq: number }>(() => 0);
    path.sent(at(B + 1), false);
    path.sent(at(B + 2), false);
    expect(path.plan('link')).toEqual(none);
    path.acked([[7, B + 2]]);
    expect(path.plan('link')).toEqual({ direct: true, resend: [], replay: [] });
  });

  it('keeps at most 256 KiB of the tail, and drops it when no link is coming any more', () => {
    const big = (seq: number) => ({ seq, ct: 'x'.repeat(100_000) });
    const path = new DirectPath<{ seq: number; ct: string }>(() => 0);
    path.keepsTail = true;
    for (const seq of [1, 2, 3, 4]) path.sent(big(B + seq), false);
    expect(path.plan('link').direct).toBe(false);
    // The receiver has the two it let go of: the two it kept are written on the link.
    path.acked([[7, B + 2]]);
    expect(path.plan('link').replay.map(e => e.seq)).toEqual([B + 3, B + 4]);

    const off = new DirectPath<{ seq: number }>(() => 0);
    off.keepsTail = true;
    off.sent(at(B + 1), false);
    off.keepsTail = false;
    expect(off.plan('link')).toEqual(none);
  });
});

