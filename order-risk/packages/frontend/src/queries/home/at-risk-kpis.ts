import type { DataQuery } from '@/lib/query-factory';

import query from './at-risk-kpis.dax?raw';

export const atRiskKpisQuery = {
  connection: 'orderrisk',
  query,
  columnMetadata: {
    '[At Risk Orders]': {
      name: 'at_risk_orders',
      displayName: 'At Risk Orders',
      format: '#,0',
    },
    '[At Risk Value]': {
      name: 'at_risk_value',
      displayName: 'At Risk Value',
      format: '$#,0',
    },
    '[Priority At Risk]': {
      name: 'priority_at_risk',
      displayName: 'Priority At Risk',
      format: '#,0',
    },
  },
} satisfies DataQuery;
