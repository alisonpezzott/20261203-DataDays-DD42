import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderActionRecord } from '@rayfin-app/shared';

const mocks = vi.hoisted(() => ({ getRayfinClient: vi.fn() }));
vi.mock('@/lib/rayfin-client', () => ({ getRayfinClient: mocks.getRayfinClient }));

import { loadOrderActions, saveOrderAction, summarizeActions } from './order-actions';

function record(overrides: Partial<OrderActionRecord>): OrderActionRecord {
  return {
    id: '1', orderId: 'SO-1', action: 'Claim', status: 'In progress',
    ownerName: 'alex@example.com', user_id: 'user-1', deduplicationKey: 'claim:SO-1',
    createdAt: new Date('2026-01-01T10:00:00Z'), updatedAt: new Date('2026-01-01T10:00:00Z'),
    ...overrides,
  };
}

describe('order actions', () => {
  beforeEach(() => mocks.getRayfinClient.mockReset());

  it('reads all pages and rejects a cursor that does not advance', async () => {
    const executePaginated = vi.fn()
      .mockResolvedValueOnce({ items: [record({ id: '1' })], hasNextPage: true, endCursor: 'next' })
      .mockResolvedValueOnce({ items: [record({ id: '2' })], hasNextPage: false });
    const after = vi.fn().mockReturnThis();
    const query = { orderBy: vi.fn().mockReturnThis(), first: vi.fn().mockReturnThis(), after, executePaginated };
    mocks.getRayfinClient.mockResolvedValue({ data: { OrderAction: { select: () => query } } });
    expect(await loadOrderActions()).toHaveLength(2);
    expect(after).toHaveBeenCalledWith('next');
    executePaginated.mockResolvedValue({ items: [], hasNextPage: true, endCursor: 'next' });
    await expect(loadOrderActions()).rejects.toThrow('pagination did not advance');
  });

  it('preserves workflow status and claim ownership when later notes arrive', () => {
    const actions = [
      record({ action: 'Note', status: 'Open', ownerName: 'sam@example.com', note: 'Newer', createdAt: new Date('2026-01-01T12:00:00Z'), id: '3' }),
      record({ action: 'Escalate', status: 'Escalated', ownerName: 'sam@example.com', createdAt: new Date('2026-01-01T11:00:00Z'), id: '2' }),
      record({}),
      record({ action: 'Note', status: 'In progress', note: 'Older', createdAt: new Date('2026-01-01T10:30:00Z'), id: '4' }),
    ];
    const state = summarizeActions(actions).get('SO-1');
    expect(state?.owner).toBe('alex@example.com');
    expect(state?.status).toBe('Escalated');
    expect(state?.notes.map((note) => note.note)).toEqual(['Newer', 'Older']);
  });

  it('uses the same unique key for competing claims', async () => {
    const create = vi.fn().mockResolvedValue({});
    mocks.getRayfinClient.mockResolvedValue({ data: { OrderAction: { create } } });
    const claim = { orderId: 'SO-1', action: 'Claim' as const, status: 'In progress' as const, ownerName: 'alex@example.com', user_id: 'user-1' };
    await saveOrderAction(claim);
    await saveOrderAction({ ...claim, ownerName: 'sam@example.com', user_id: 'user-2' });
    expect(create.mock.calls.map(([input]) => input.deduplicationKey)).toEqual(['claim:SO-1', 'claim:SO-1']);
  });
});
