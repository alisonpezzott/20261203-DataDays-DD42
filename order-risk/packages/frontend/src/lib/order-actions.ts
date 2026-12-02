import type { OrderActionKind, OrderActionRecord, OrderStatus } from '@rayfin-app/shared';

import { getRayfinClient } from '@/lib/rayfin-client';

const fields = [
  'id', 'orderId', 'action', 'status', 'ownerName', 'user_id',
  'deduplicationKey', 'note', 'createdAt', 'updatedAt',
] as const;

export async function loadOrderActions(): Promise<OrderActionRecord[]> {
  const client = await getRayfinClient();
  const records: OrderActionRecord[] = [];
  let cursor: string | undefined;
  for (;;) {
    let query = client.data.OrderAction.select([...fields]).orderBy({ id: 'asc' }).first(500);
    if (cursor) query = query.after(cursor);
    const page = await query.executePaginated();
    records.push(...page.items.map((item) => ({
      ...item,
      createdAt: new Date(item.createdAt),
      updatedAt: new Date(item.updatedAt),
    })));
    if (!page.hasNextPage) return records;
    if (!page.endCursor || page.endCursor === cursor) {
      throw new Error('Action history pagination did not advance.');
    }
    cursor = page.endCursor;
  }
}

export interface OrderState {
  owner?: string;
  ownerId?: string;
  status: OrderStatus;
  notes: OrderActionRecord[];
  resolvedAt?: Date;
}

export function summarizeActions(actions: OrderActionRecord[]): Map<string, OrderState> {
  const result = new Map<string, OrderState>();
  const ordered = [...actions].sort((a, b) =>
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
    a.id.localeCompare(b.id)
  );
  for (const action of ordered) {
    const state = result.get(action.orderId) ?? { status: 'Open', notes: [] };
    if (action.action === 'Claim' && !state.ownerId) {
      state.owner = action.ownerName;
      state.ownerId = action.user_id;
    }
    if (action.action === 'Note') {
      state.notes.unshift(action);
    } else {
      state.status = action.status;
      if (action.action === 'Close') state.resolvedAt = new Date(action.createdAt);
    }
    result.set(action.orderId, state);
  }
  return result;
}

export async function saveOrderAction(input: {
  orderId: string;
  action: OrderActionKind;
  status: OrderStatus;
  ownerName: string;
  user_id: string;
  note?: string;
}): Promise<void> {
  const client = await getRayfinClient();
  const now = new Date();
  await client.data.OrderAction.create({
    ...input,
    deduplicationKey: input.action === 'Claim'
      ? `claim:${input.orderId}`
      : `event:${crypto.randomUUID()}`,
    createdAt: now,
    updatedAt: now,
  });
}
