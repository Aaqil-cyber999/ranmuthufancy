import { describe, it, expect, beforeEach } from 'vitest';
import { realtimeHub } from '../src/realtime/hub';

function fakeRes() {
  const writes: string[] = [];
  return {
    writes,
    write(chunk: string) {
      writes.push(chunk);
    },
  };
}

describe('realtime hub', () => {
  beforeEach(() => {
    expect(realtimeHub.clientCount).toBe(0);
  });

  it('broadcasts an event to every subscriber', () => {
    const a = fakeRes();
    const b = fakeRes();
    realtimeHub.subscribe(a as any);
    realtimeHub.subscribe(b as any);

    realtimeHub.broadcast({ type: 'sale', saleId: 'abc', productIds: ['p1'] });

    expect(a.writes).toHaveLength(1);
    expect(b.writes).toHaveLength(1);
    const parsed = JSON.parse(a.writes[0].replace(/^data: /, '').trim());
    expect(parsed.type).toBe('sale');
    expect(parsed.saleId).toBe('abc');
    expect(parsed.productIds).toEqual(['p1']);

    realtimeHub.unsubscribe(a as any);
    realtimeHub.unsubscribe(b as any);
  });

  it('drops a subscriber whose socket write throws', () => {
    const broken = {
      writes: [] as string[],
      write() {
        throw new Error('socket gone');
      },
    };
    const ok = fakeRes();
    realtimeHub.subscribe(broken as any);
    realtimeHub.subscribe(ok as any);

    expect(() => realtimeHub.broadcast({ type: 'inventory', productIds: ['p'] })).not.toThrow();
    expect(realtimeHub.clientCount).toBe(1);
    expect(ok.writes).toHaveLength(1);

    realtimeHub.unsubscribe(ok as any);
  });

  it('does not throw when there are no subscribers', () => {
    expect(() => realtimeHub.broadcast({ type: 'product', productIds: [] })).not.toThrow();
  });
});
