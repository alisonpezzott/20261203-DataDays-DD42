import type { DataQuery } from '@/lib/query-factory';

import query from './at-risk-orders.dax?raw';

export const atRiskOrdersQuery = {
  connection: 'orderrisk',
  query,
  columnMetadata: {
    'orders[order_id]': {
      name: 'order_id',
      displayName: 'Order ID',
    },
    'customers[customer_name]': {
      name: 'customer_name',
      displayName: 'Customer',
    },
    'orders[priority]': {
      name: 'priority',
      displayName: 'Priority',
    },
    'orders[promised_date]': {
      name: 'promised_date',
      displayName: 'Promised date',
      format: 'mmm d, yyyy',
    },
    'orders[days_to_promise]': {
      name: 'days_to_promise',
      displayName: 'Days to promise',
      format: '#,0',
    },
    'orders[risk_reason]': {
      name: 'risk_reason',
      displayName: 'Risk reason',
    },
    'orders[warehouse]': {
      name: 'warehouse',
      displayName: 'Warehouse',
    },
    'orders[order_value]': {
      name: 'order_value',
      displayName: 'Order value',
      format: '$#,0',
    },
  },
} satisfies DataQuery;
