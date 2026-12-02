import type { SemanticModelQueryResult } from '@microsoft/rayfin-connector-fabric-semanticmodel';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryMocks = vi.hoisted(() => ({
  useSemanticModelQuery: vi.fn(),
}));

vi.mock('@/hooks/use-semantic-model-query', () => ({
  useSemanticModelQuery: queryMocks.useSemanticModelQuery,
}));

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
    queryMocks.useSemanticModelQuery.mockReset();
    queryMocks.useSemanticModelQuery.mockImplementation(
      ({ query }: { query: string }) => ({
        data: query.includes("'orders'[order_id]") ? orderResult : kpiResult,
        isLoading: false,
        error: undefined,
        refetch: vi.fn(async () => undefined),
      })
    );
  });

  it('shows source-backed KPI callouts and the at-risk order queue', () => {
    render(<App />);

    expect(screen.getByText('Order Desk')).toBeVisible();
    expect(screen.getByText('48')).toBeVisible();
    expect(screen.getByText('$677,770')).toBeVisible();
    expect(screen.getByText('32')).toBeVisible();
    expect(screen.getByText('Showing 2 of 2 flagged orders')).toBeVisible();
    expect(screen.getByLabelText('Priority')).toBeVisible();
    expect(screen.getByLabelText('Warehouse')).toBeVisible();
    expect(screen.getByLabelText('Risk reason')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /claim|escalate|close/i })
    ).toBeNull();
  });

  it.each([
    ['Priority', 'Standard', 'Beta Publishing'],
    ['Warehouse', 'Seattle', 'Alpha Industries'],
    ['Risk reason', 'Stock shortage', 'Beta Publishing'],
  ])('filters the queue by %s without another model query', (label, value, customer) => {
    render(<App />);
    const callsBeforeFilter = queryMocks.useSemanticModelQuery.mock.calls.length;

    fireEvent.change(screen.getByLabelText(label), { target: { value } });

    expect(screen.getByText('Showing 1 of 2 flagged orders')).toBeVisible();
    expect(screen.getByText(customer)).toBeVisible();
    expect(queryMocks.useSemanticModelQuery).toHaveBeenCalledTimes(callsBeforeFilter);
  });
});
