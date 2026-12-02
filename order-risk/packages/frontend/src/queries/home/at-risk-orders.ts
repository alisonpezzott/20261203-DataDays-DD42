import type { DataQuery } from '@/lib/query-factory';
import { insertInteractionFilters } from '@/lib/query-factory';
import type { ManagedQueryFactoryParams } from '@microsoft/fabric-interaction-manager';

import query from './at-risk-orders.dax?raw';

export const atRiskOrdersQuery = {
  connection: 'orderrisk',
  query: insertInteractionFilters(query, [], '/*__INTERACTION_FILTERS__*/', 'beforeMeasures'),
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

export function filteredAtRiskOrdersQuery(
  { interactionFilters = [] }: ManagedQueryFactoryParams = {}
): DataQuery {
  return {
    ...atRiskOrdersQuery,
    query: insertInteractionFilters(
      query,
      interactionFilters,
      '/*__INTERACTION_FILTERS__*/',
      'beforeMeasures'
    ),
  };
}
