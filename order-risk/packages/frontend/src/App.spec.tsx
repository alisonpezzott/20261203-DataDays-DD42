import type { SemanticModelQueryResult } from '@microsoft/rayfin-connector-fabric-semanticmodel';
import type { VegaVisualProps } from '@microsoft/fabric-visuals';
import { isDataTable } from '@microsoft/fabric-visuals-core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderActionRecord } from '@rayfin-app/shared';

const queryMocks = vi.hoisted(() => ({
  useSemanticModelQuery: vi.fn(),
  querySemanticModel: vi.fn(),
}));
const actionMocks = vi.hoisted(() => ({
  loadOrderActions: vi.fn(),
  saveOrderAction: vi.fn(),
}));

vi.mock('@/hooks/auth.context', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1', email: 'alex@example.com' } } }),
}));

vi.mock('@/lib/order-actions', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/order-actions')>(),
  loadOrderActions: actionMocks.loadOrderActions,
  saveOrderAction: actionMocks.saveOrderAction,
}));

vi.mock('@/hooks/use-semantic-model-query', () => ({
  useSemanticModelQuery: queryMocks.useSemanticModelQuery,
  querySemanticModel: queryMocks.querySemanticModel,
}));

vi.mock('@microsoft/fabric-visuals', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@microsoft/fabric-visuals')>();
  return {
    ...actual,
    VegaVisual: ({ data, onInteraction, selections }: VegaVisualProps) => {
      if (!isDataTable(data)) return null;
      return (
        <div>
          {data.rows.map(([reason, count]) => (
            <button
              key={String(reason)}
              onClick={() => onInteraction?.([{
                action: 'select',
                selections: [{
                  predicates: [{
                    type: 'set',
                    fieldId: 'risk_reason',
                    values: reason === null
                      ? [{ kind: 'blank' }]
                      : [{ kind: 'value', value: String(reason) }],
                  }],
                }],
              }])}
              type="button"
            >
              {String(reason)}: {String(count)}
            </button>
          ))}
          {selections?.length ? (
            <button onClick={() => onInteraction?.([{ action: 'clear' }])} type="button">
              Clear chart selection
            </button>
          ) : null}
        </div>
      );
    },
  };
});

import App from '@/App';

const kpiResult: SemanticModelQueryResult = {
  status: 'success',
  requestId: 'kpi-query',
  table: {
    columns: [
      { name: '[At Risk Orders]', dataType: 'Int64' },
      { name: '[At Risk Value]', dataType: 'Double' },
      { name: '[Priority At Risk]', dataType: 'Int64' },
    ],
    rows: [[48, 677770, 32]],
  },
};

const orderResult: SemanticModelQueryResult = {
  status: 'success',
  requestId: 'orders-query',
  table: {
    columns: [
      { name: 'orders[order_id]', dataType: 'String' },
      { name: 'customers[customer_name]', dataType: 'String' },
      { name: 'orders[priority]', dataType: 'String' },
      { name: 'orders[promised_date]', dataType: 'DateTime' },
      { name: 'orders[days_to_promise]', dataType: 'Int64' },
      { name: 'orders[risk_reason]', dataType: 'String' },
      { name: 'orders[warehouse]', dataType: 'String' },
      { name: 'orders[order_value]', dataType: 'Double' },
    ],
    rows: [
      [
        'SO-12192',
        'Alpha Industries',
        'Priority',
        '2026-11-24T00:00:00.000',
        -7,
        'Carrier delay',
        'Seattle',
        50490,
      ],
      [
        'SO-12203',
        'Beta Publishing',
        'Standard',
        '2026-11-25T00:00:00.000',
        -6,
        'Stock shortage',
        'Rotterdam',
        8260,
      ],
    ],
  },
};

describe('Order Desk', () => {
  beforeEach(() => {
    let records: OrderActionRecord[] = [];
    actionMocks.loadOrderActions.mockReset();
    actionMocks.saveOrderAction.mockReset();
    actionMocks.loadOrderActions.mockImplementation(async () => [...records]);
    actionMocks.saveOrderAction.mockImplementation(async (input: Omit<OrderActionRecord, 'id' | 'deduplicationKey' | 'createdAt' | 'updatedAt'>) => {
      const now = new Date();
      records = [...records, { ...input, id: String(records.length), deduplicationKey: String(records.length), createdAt: now, updatedAt: now }];
    });
    queryMocks.useSemanticModelQuery.mockReset();
    queryMocks.useSemanticModelQuery.mockImplementation(
      ({ query }: { query: string }) => ({
        data: query.includes("'orders'[order_id]") ? orderResult : kpiResult,
        isLoading: false,
        error: undefined,
        refetch: vi.fn(async () => undefined),
      })
    );
    queryMocks.querySemanticModel.mockReset();
    queryMocks.querySemanticModel.mockImplementation(async (_connection: string, query: string) => ({
      ...orderResult,
      table: {
        ...orderResult.table,
        rows: orderResult.table.rows.filter((row) =>
          query.includes('Carrier delay') ? row[5] === 'Carrier delay' :
            query.includes('Stock shortage') ? row[5] === 'Stock shortage' : true
        ),
      },
    }));
  });

  it('shows source-backed KPI callouts and the at-risk order queue', async () => {
    render(<App />);

    expect(screen.getByText('Order Desk')).toBeVisible();
    expect(screen.getByText('48')).toBeVisible();
    expect(screen.getByText('$677,770')).toBeVisible();
    expect(screen.getByText('32')).toBeVisible();
    expect(await screen.findByText('Showing 2 of 2 flagged orders')).toBeVisible();
    expect(screen.getByLabelText('Priority')).toBeVisible();
    expect(screen.getByLabelText('Warehouse')).toBeVisible();
    expect(screen.getByLabelText('Risk reason')).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Claim' })).toHaveLength(2);
  });

  it('renders labeled icon actions and opens notes from the order ID', async () => {
    render(<App />);
    const orderId = await screen.findByRole('button', { name: 'SO-12192' });

    for (const name of ['Claim', 'Escalate', 'Close']) {
      const button = screen.getAllByRole('button', { name })[0];
      expect(button).toHaveAttribute('title', name);
      expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(button).not.toHaveTextContent(name);
    }

    fireEvent.click(orderId);
    expect(screen.getByText('Order notes · SO-12192')).toBeVisible();
  });

  it.each([
    ['Priority', 'Standard', 'Beta Publishing'],
    ['Warehouse', 'Seattle', 'Alpha Industries'],
    ['Risk reason', 'Stock shortage', 'Beta Publishing'],
  ])('filters the queue by %s without another model query', async (label, value, customer) => {
    render(<App />);
    await screen.findByText('Showing 2 of 2 flagged orders');
    const callsBeforeFilter = queryMocks.querySemanticModel.mock.calls.length;

    fireEvent.change(screen.getByLabelText(label), { target: { value } });

    expect(screen.getByText('Showing 1 of 2 flagged orders')).toBeVisible();
    expect(screen.getByText(customer)).toBeVisible();
    expect(queryMocks.querySemanticModel).toHaveBeenCalledTimes(callsBeforeFilter);
  });

  it('filters, replaces, and clears a chart selection while respecting the other filters', async () => {
    render(<App />);
    await screen.findByText('Showing 2 of 2 flagged orders');
    expect(screen.getByRole('button', { name: 'Carrier delay: 1' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Stock shortage: 1' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Carrier delay: 1' }));
    expect(await screen.findByText('Showing 1 of 2 flagged orders')).toBeVisible();
    expect(screen.getByText('Alpha Industries')).toBeVisible();
    expect(screen.queryByText('Beta Publishing')).toBeNull();
    expect(queryMocks.querySemanticModel.mock.calls.at(-1)?.[1]).toContain('Carrier delay');

    fireEvent.click(screen.getByRole('button', { name: 'Stock shortage: 1' }));
    await waitFor(() => expect(screen.getByText('Beta Publishing')).toBeVisible());
    expect(screen.queryByText('Alpha Industries')).toBeNull();

    fireEvent.change(screen.getByLabelText('Warehouse'), { target: { value: 'Seattle' } });
    expect(screen.getByText('No orders match these filters')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Stock shortage: 1' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Showing 2 of 2 flagged orders')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Stock shortage: 1' })).toBeVisible();
  });

  it('clears the chart selection when the risk reason dropdown changes', async () => {
    render(<App />);
    await screen.findByText('Showing 2 of 2 flagged orders');
    fireEvent.click(screen.getByRole('button', { name: 'Carrier delay: 1' }));
    await screen.findByText('Alpha Industries');
    await waitFor(() => expect(screen.queryByText('Beta Publishing')).toBeNull());

    fireEvent.change(screen.getByLabelText('Risk reason'), { target: { value: 'Stock shortage' } });
    await waitFor(() => expect(screen.getByText('Beta Publishing')).toBeVisible());
    expect(screen.queryByRole('button', { name: 'Clear chart selection' })).toBeNull();
  });

  it('labels retained orders as stale when a chart-filtered query fails', async () => {
    render(<App />);
    await screen.findByText('Showing 2 of 2 flagged orders');
    queryMocks.querySemanticModel.mockRejectedValueOnce(new Error('Query failed'));

    fireEvent.click(screen.getByRole('button', { name: 'Carrier delay: 1' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('displayed orders are stale');
    expect(screen.getByText('Showing 2 of 2 flagged orders')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry queue' }));
    expect(await screen.findByText('Showing 1 of 2 flagged orders')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('claims an order and filters to my orders', async () => {
    render(<App />);
    await screen.findByText('Showing 2 of 2 flagged orders');
    fireEvent.click(screen.getAllByRole('button', { name: 'Claim' })[0]);
    await waitFor(() => expect(actionMocks.saveOrderAction).toHaveBeenCalledWith(expect.objectContaining({
      orderId: 'SO-12192', action: 'Claim', status: 'In progress', ownerName: 'alex@example.com', user_id: 'user-1',
    })));
    await screen.findByText('alex@example.com');
    expect(screen.getAllByRole('button', { name: 'Claim' })).toHaveLength(1);
    fireEvent.click(screen.getByLabelText('My orders'));
    expect(screen.getByText('Showing 1 of 2 flagged orders')).toBeVisible();
    expect(screen.queryByText('Beta Publishing')).toBeNull();
  });

  it('opens the notes panel when an order row is selected', async () => {
    render(<App />);
    fireEvent.click(await screen.findByText('Alpha Industries'));
    expect(await screen.findByText('Order notes · SO-12192')).toBeVisible();
  });

  it('escalates, adds a note without changing status, and resolves an order', async () => {
    render(<App />);
    await screen.findByText('Showing 2 of 2 flagged orders');
    fireEvent.click(screen.getAllByRole('button', { name: 'Escalate' })[0]);
    fireEvent.change(screen.getByLabelText('Reason for escalation'), { target: { value: 'Carrier response needed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save escalation' }));
    await screen.findByText('Escalated orders: 1');
    fireEvent.click(screen.getByRole('button', { name: 'SO-12192' }));
    fireEvent.change(screen.getByLabelText('Add a note'), { target: { value: 'Called the carrier' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    await screen.findByText('Called the carrier');
    expect(actionMocks.saveOrderAction).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'Note', status: 'Escalated' }));
    expect(screen.getByText('Escalated orders: 1')).toBeVisible();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.change(screen.getByLabelText('Resolution'), { target: { value: 'Shipped' } });
    fireEvent.click(screen.getByRole('button', { name: 'Resolve order' }));
    await screen.findByText('Resolved today: 1');
    expect(screen.queryByText('Alpha Industries')).toBeNull();
    fireEvent.click(screen.getByLabelText('Show resolved'));
    expect(screen.getByText('Alpha Industries')).toBeVisible();
  });

  it('surfaces a failure to load action history instead of displaying invented statuses', async () => {
    actionMocks.loadOrderActions.mockRejectedValueOnce(new Error('unavailable'));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load order actions");
    expect(screen.queryByText('Alpha Industries')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry actions' }));
    expect(await screen.findByText('Alpha Industries')).toBeVisible();
  });
});
