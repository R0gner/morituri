import { afterEach, describe, expect, it, vi } from 'vitest';

const opened: { options: { direct?: boolean }; allowDirect: ReturnType<typeof vi.fn>; leave: ReturnType<typeof vi.fn> }[] = [];
vi.mock('couchgames-sdk/net', async (actual) => {
  const real = await actual<typeof import('couchgames-sdk/net')>();
  return {
    ...real,
    open: (options: { direct?: boolean }) => {
      const allowDirect = vi.fn(), leave = vi.fn();
      opened.push({ options, allowDirect, leave });
      return {
        status: 'on', computes: 'server', relayed: false, way: null, code: '', token: '', place: 1, reachable: true, directAllowed: options.direct ?? true,
        send: () => undefined, allowDirect, leave,
      };
    },
  };
});

vi.stubGlobal('__RULES__', 'test');
vi.stubGlobal('location', { href: 'https://morituri.example/' });

const { Line } = await import('../../../src/line');
const { options, choose } = await import('../../../src/ui/options');

afterEach(() => {
  opened.length = 0;
  choose({ direct: true });
});

describe('Direct hosting option', () => {
  it('defaults to enabled in options and forwards initial value and live toggles to couchgames-sdk/net', () => {
    expect(options.direct).toBe(true);
    const line = new Line({ into: () => ({ create: true }), seats: () => [] }, options.direct);
    line.pass(0.016, () => ({}));
    expect(opened).toHaveLength(1);
    expect(opened[0]!.options.direct).toBe(true);
    expect(line.directAllowed).toBe(true);

    line.allowDirect(false);
    expect(line.directAllowed).toBe(false);
    expect(opened[0]!.allowDirect).toHaveBeenCalledWith(false);

    line.allowDirect(true);
    expect(line.directAllowed).toBe(true);
    expect(opened[0]!.allowDirect).toHaveBeenCalledWith(true);
    line.close();
  });

  it('respects direct: false when opening a line', () => {
    const line = new Line({ into: () => ({ create: true }), seats: () => [] }, false);
    line.pass(0.016, () => ({}));
    expect(opened[0]!.options.direct).toBe(false);
    line.close();
  });
});
