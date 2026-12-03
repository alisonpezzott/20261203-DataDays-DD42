import { DataGrid } from '@microsoft/fabric-datagrid';
import type { GridColumnDef } from '@microsoft/fabric-datagrid';
import { InteractionManager } from '@microsoft/fabric-interaction-manager';
import {
  InteractionManagerProvider,
  useManagedInteractionSource,
} from '@microsoft/fabric-interaction-manager/react';
import { KpiCard, VegaVisual, useCssTheme } from '@microsoft/fabric-visuals';
import type { VisualizationSpec } from '@microsoft/fabric-visuals';
import type { InteractionEvent } from '@microsoft/fabric-visuals-core';
import type { DataTable } from '@microsoft/fabric-visuals-core';
import { CircleCheck, Flag, Moon, RefreshCw, Sun, UserRoundPlus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import type { OrderActionKind, OrderActionRecord, OrderStatus } from '@rayfin-app/shared';

import { OrderActionPanel } from '@/components/order-action-panel';
import { useAuth } from '@/hooks/auth.context';
import { useTheme } from '@/hooks/theme.context';
import { useQueryFactoryTarget } from '@/hooks/use-query-factory-target';
import { useSemanticModelQuery } from '@/hooks/use-semantic-model-query';
import { toDataTable } from '@/lib/to-data-table';
import { loadOrderActions, saveOrderAction, summarizeActions } from '@/lib/order-actions';
import type { OrderState } from '@/lib/order-actions';
import { atRiskKpisQuery, atRiskOrdersQuery, filteredAtRiskOrdersQuery } from '@/queries';
import riskReasonsSpec from '@/queries/home/risk-reasons.json';

const riskReasonsChartSpec: VisualizationSpec = riskReasonsSpec as VisualizationSpec;
const ACTION_COLUMN_WIDTH = 136;
// Match the grid's default minimum width for resizable columns.
const MIN_GRID_COLUMN_WIDTH = 50;

type FilterField = 'priority' | 'warehouse' | 'risk_reason';

interface OrderFilters {
  priority: string;
  warehouse: string;
  risk_reason: string;
}

interface KpiMetric {
  value: number | string | null;
  format?: string;
}

interface KpiMetrics {
  atRiskOrders: KpiMetric;
  atRiskValue: KpiMetric;
  priorityAtRisk: KpiMetric;
}

const EMPTY_FILTERS: OrderFilters = {
  priority: '',
  warehouse: '',
  risk_reason: '',
};

const KPI_COLUMNS = [
  'at_risk_orders',
  'at_risk_value',
  'priority_at_risk',
] as const;

const ORDER_COLUMNS = [
  'order_id',
  'customer_name',
  'priority',
  'promised_date',
  'days_to_promise',
  'risk_reason',
  'warehouse',
  'order_value',
] as const;

function getColumnIndex(table: DataTable, columnName: string): number {
  return table.columns.findIndex((column) => column.name === columnName);
}

function getMetric(
  table: DataTable,
  columnName: string
): KpiMetric | undefined {
  const columnIndex = getColumnIndex(table, columnName);
  if (columnIndex < 0) return undefined;

  const value = table.rows[0]?.[columnIndex];
  if (
    typeof value !== 'number' &&
    typeof value !== 'string' &&
    value !== null
  ) {
    return undefined;
  }

  return {
    value,
    format: table.columns[columnIndex].format,
  };
}

function getKpiMetrics(table: DataTable): KpiMetrics | undefined {
  const atRiskOrders = getMetric(table, 'at_risk_orders');
  const atRiskValue = getMetric(table, 'at_risk_value');
  const priorityAtRisk = getMetric(table, 'priority_at_risk');
  if (!atRiskOrders || !atRiskValue || !priorityAtRisk) return undefined;

  return { atRiskOrders, atRiskValue, priorityAtRisk };
}

function hasColumns(table: DataTable, expectedColumns: readonly string[]) {
  return expectedColumns.every((columnName) =>
    table.columns.some((column) => column.name === columnName)
  );
}

function getFilterOptions(
  table: DataTable | undefined,
  field: FilterField
): string[] {
  if (!table) return [];
  const columnIndex = getColumnIndex(table, field);
  if (columnIndex < 0) return [];

  return [
    ...new Set(
      table.rows
        .map((row) => row[columnIndex])
        .filter((value): value is string => typeof value === 'string')
    ),
  ].sort((left, right) => left.localeCompare(right));
}

function filterOrders(
  table: DataTable | undefined,
  filters: OrderFilters
): DataTable | undefined {
  if (!table) return undefined;

  const activeFilters = Object.entries(filters).filter(([, value]) => value);
  if (activeFilters.length === 0) return table;

  return {
    ...table,
    rows: table.rows.filter((row) =>
      activeFilters.every(([field, value]) => {
        const columnIndex = getColumnIndex(table, field);
        return columnIndex >= 0 && row[columnIndex] === value;
      })
    ),
  };
}

function countRiskReasons(table: DataTable): DataTable {
  const index = getColumnIndex(table, 'risk_reason');
  const counts = new Map<string | null, number>();
  for (const row of table.rows) {
    const value = row[index];
    if (typeof value !== 'string' && value !== null) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return {
    columns: [
      { name: 'risk_reason', displayName: 'Risk reason' },
      { name: 'order_count', displayName: 'At-risk orders', format: '#,0' },
    ],
    rows: [...counts].map(([reason, count]) => [reason, count]),
  };
}

function getErrorMessage(category?: string): string {
  switch (category) {
    case 'api':
      return 'Confirm that your signed-in account has Read and Build access to the Order Risk semantic model, then retry.';
    case 'network':
      return 'Check your network connection, then retry loading the model.';
    case 'query':
      return 'The model rejected this dashboard query. Check that the Order Risk model schema has not changed.';
    case 'overflow':
      return 'The model returned more rows than this view can safely load. Ask the app owner to reduce the query.';
    default:
      return 'Check the model connection and your access, then retry. If the problem continues, contact the app owner.';
  }
}

function FilterSelect({
  field,
  label,
  value,
  options,
  onChange,
}: {
  field: FilterField;
  label: string;
  value: string;
  options: string[];
  onChange: (field: FilterField, value: string) => void;
}) {
  const id = `filter-${field}`;
  const allLabel =
    field === 'risk_reason'
      ? 'All risk reasons'
      : field === 'warehouse'
        ? 'All warehouses'
        : 'All priorities';

  return (
    <label className="grid gap-200 text-200 font-semibold text-muted-foreground" htmlFor={id}>
      <span>{label}</span>
      <select
        className="h-10 min-w-0 rounded-md border border-input bg-card px-300 text-300 font-medium text-card-foreground shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        id={id}
        onChange={(event) => onChange(field, event.target.value)}
        value={value}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function DashboardHeader() {
  const { isDark, toggleTheme } = useTheme();
  const ThemeIcon = isDark ? Sun : Moon;

  return (
    <header className="border-b border-border bg-card">
      <div className="flex w-full items-center justify-between gap-400 px-400 py-300 sm:px-600">
        <div className="flex min-w-0 items-center gap-300">
          <div
            aria-hidden="true"
            className="grid icon-size-500 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"
          >
            <span className="font-numeric text-400 font-bold">OD</span>
          </div>
          <div className="min-w-0">
            <p className="truncate font-heading text-500 font-bold tracking-tight text-foreground">
              Order Desk
            </p>
            <p className="hidden text-200 text-muted-foreground sm:block">
              OPERATIONS · ORDER RISK
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-300">
          <button
            aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
            className="grid icon-size-600 place-items-center rounded-full text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={toggleTheme}
            type="button"
          >
            <ThemeIcon aria-hidden="true" className="icon-size-200" />
          </button>
        </div>
      </div>
    </header>
  );
}

function LoadingState() {
  return (
    <div
      aria-live="polite"
      className="rounded-xl border border-border bg-card p-600 text-300 text-muted-foreground"
      role="status"
    >
      <div className="mb-200 flex items-center gap-200 font-semibold text-foreground">
        <RefreshCw aria-hidden="true" className="icon-size-200 animate-spin motion-reduce:animate-none" />
        Connecting to Order Risk
      </div>
      Loading the live risk metrics and at-risk order queue…
    </div>
  );
}

function QueryError({
  category,
  onRetry,
  retryDisabled,
  message,
}: {
  category?: string;
  onRetry: () => void;
  retryDisabled: boolean;
  message?: string;
}) {
  return (
    <section
      aria-labelledby="query-error-title"
      className="rounded-xl border border-destructive/30 bg-card p-600"
      role="alert"
    >
      <p className="mb-200 text-200 font-bold uppercase tracking-wider text-destructive">
        Data unavailable
      </p>
      <h2
        className="mb-200 font-heading text-500 font-bold text-card-foreground"
        id="query-error-title"
      >
        Couldn't load the Order Risk model
      </h2>
      <p className="mb-400 max-w-2xl text-300 leading-300 text-muted-foreground">
        {message ?? getErrorMessage(category)}
      </p>
      <button
        className="inline-flex items-center gap-200 rounded-md bg-primary px-400 py-300 text-300 font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        disabled={retryDisabled}
        onClick={onRetry}
        type="button"
      >
        <RefreshCw aria-hidden="true" className="icon-size-200" />
        Retry data
      </button>
    </section>
  );
}

function DashboardContent({
  ordersTable,
  metrics,
  theme,
}: {
  ordersTable: DataTable;
  metrics: KpiMetrics;
  theme: ReturnType<typeof useCssTheme>;
}) {
  const [manager] = useState(() => new InteractionManager({
    semanticModelId: '3c1b17f2-9ee9-4c03-bcbb-bf2e47c5fdb1',
    fields: {
      risk_reason: { table: 'orders', column: 'risk_reason', dataType: 'string' },
    },
    components: {
      riskReasons: {
        kind: 'visual',
        selectableFields: ['risk_reason'],
        receivesInteractionsByDefault: false,
      },
      ordersGrid: { kind: 'grid', selectableFields: [] },
    },
  }));
  return (
    <InteractionManagerProvider manager={manager}>
      <DashboardBody metrics={metrics} ordersTable={ordersTable} theme={theme} />
    </InteractionManagerProvider>
  );
}

function DashboardBody({
  ordersTable,
  metrics,
  theme,
}: {
  ordersTable: DataTable;
  metrics: KpiMetrics;
  theme: ReturnType<typeof useCssTheme>;
}) {
  const [filters, setFilters] = useState<OrderFilters>(EMPTY_FILTERS);
  const [gridVersion, setGridVersion] = useState(0);
  const { session } = useAuth();
  const user = session?.user;
  const [actions, setActions] = useState<OrderActionRecord[]>([]);
  const [actionLoading, setActionLoading] = useState(true);
  const [actionsReady, setActionsReady] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [myOrders, setMyOrders] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [panel, setPanel] = useState<{ orderId: string; mode: 'notes' | 'escalate' | 'close' }>();
  const actionStates = useMemo(() => summarizeActions(actions), [actions]);
  const refreshActions = useCallback(() => (
    loadOrderActions().then((loaded) => {
      setActions(loaded);
      setActionsReady(true);
      setActionError('');
      return loaded;
    }, (error: unknown) => {
      console.error('Failed to load order actions', error);
      setActionError("Couldn't load order actions. Retry before acting on the queue.");
      return undefined;
    }).finally(() => setActionLoading(false))
  ), []);
  useEffect(() => { void refreshActions(); }, [refreshActions]);
  const performAction = async (orderId: string, action: OrderActionKind, note?: string): Promise<boolean> => {
    if (!user?.id || !user.email || user.email.length > 200 || user.id.length > 255 || !orderId || orderId.length > 20) {
      setActionError("Can't save this action: the signed-in identity or order ID is missing or exceeds the supported length.");
      return false;
    }
    setBusy(true);
    try {
      const latest = await refreshActions();
      if (!latest) return false;
      const state = summarizeActions(latest).get(orderId);
      if (state?.status === 'Resolved' && action !== 'Note') {
        setActionError('This order is already resolved. The queue has been refreshed.');
        return false;
      }
      if (action === 'Claim' && state?.ownerId) {
        setActionError('This order has already been claimed. The queue has been refreshed.');
        return false;
      }
      const status: OrderStatus = action === 'Claim' ? 'In progress'
        : action === 'Escalate' ? 'Escalated'
          : action === 'Close' ? 'Resolved' : state?.status ?? 'Open';
      await saveOrderAction({ orderId, action, status, ownerName: user.email, user_id: user.id, note });
      const reloaded = await refreshActions();
      if (!reloaded) {
        setActionError('The action was saved, but the queue could not be refreshed. Retry loading actions.');
        return false;
      }
      if (action !== 'Note') setPanel(undefined);
      return true;
    } catch (error) {
      console.error('Failed to save order action', error);
      await refreshActions();
      setActionError("Couldn't save the action. The order may have changed; check the queue and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const orderIds = useMemo(() => {
    const index = getColumnIndex(ordersTable, 'order_id');
    return new Set(ordersTable.rows.map((row) => row[index]).filter((value): value is string => typeof value === 'string'));
  }, [ordersTable]);
  const today = new Date().toDateString();
  const currentStates = [...actionStates].filter(([orderId]) => orderIds.has(orderId)).map(([, state]) => state);
  const escalatedCount = currentStates.filter((state) => state.status === 'Escalated').length;
  const resolvedToday = [...actionStates.values()].filter((state) => state.status === 'Resolved' && state.resolvedAt?.toDateString() === today).length;
  const chartSource = useManagedInteractionSource('riskReasons');
  const filterOptions = useMemo(
    () => ({
      priority: getFilterOptions(ordersTable, 'priority'),
      warehouse: getFilterOptions(ordersTable, 'warehouse'),
      risk_reason: getFilterOptions(ordersTable, 'risk_reason'),
    }),
    [ordersTable]
  );
  const chartData = useMemo(
    () => countRiskReasons(filterOrders(ordersTable, { ...filters, risk_reason: '' }) ?? ordersTable),
    [ordersTable, filters]
  );
  const handleChartInteraction = (events: InteractionEvent[]) => {
    chartSource.onInteraction(events);
    if (events.some((event) => event.action === 'select')) {
      setFilters((current) => ({ ...current, risk_reason: '' }));
    }
  };

  return (
    <>
      <section
        aria-label="At-risk order key performance indicators"
        className="grid gap-400 sm:grid-cols-3"
      >
        <KpiCard
          ariaLabel="At Risk Orders"
          callout={{ metric: metrics.atRiskOrders }}
          containerClassName="border-l-4 border-l-primary"
          header={{ title: 'At Risk Orders' }}
          theme={theme}
        />
        <KpiCard
          ariaLabel="At Risk Value"
          callout={{ metric: metrics.atRiskValue }}
          containerClassName="border-l-4 border-l-primary"
          header={{ title: 'At Risk Value' }}
          theme={theme}
        />
        <KpiCard
          ariaLabel="Priority At Risk"
          callout={{ metric: metrics.priorityAtRisk }}
          containerClassName="border-l-4 border-l-destructive"
          header={{ title: 'Priority At Risk' }}
          theme={theme}
        />
      </section>

      <section aria-label="Order action totals" className="flex flex-wrap gap-400 text-300 font-semibold text-card-foreground">
        {actionLoading ? <span role="status">Loading order actions…</span> : actionError ? null : (
          <>
            <span>Escalated orders: {escalatedCount}</span>
            <span>Resolved today: {resolvedToday}</span>
          </>
        )}
      </section>
      {actionError && (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-card p-400 text-300 text-destructive">
          {actionError}{' '}
          <button className="font-semibold underline" disabled={busy} onClick={() => { setActionLoading(true); void refreshActions(); }} type="button">Retry actions</button>
        </div>
      )}
      <section
        aria-labelledby="filter-heading"
        className="rounded-xl border border-border bg-card p-400 sm:p-500"
      >
        <div className="mb-400 flex flex-wrap items-center justify-between gap-300">
          <div>
            <h2
              className="font-heading text-400 font-bold text-card-foreground"
              id="filter-heading"
            >
              Narrow the queue
            </h2>
            <p className="mt-100 text-200 text-muted-foreground">
              Filters apply to the loaded at-risk orders.
            </p>
          </div>
          <button
            className="rounded-md px-300 py-200 text-200 font-semibold text-primary underline-offset-4 transition hover:bg-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
            disabled={!Object.values(filters).some(Boolean) && chartSource.selections.length === 0 && !myOrders && !showResolved}
            onClick={() => {
              setFilters(EMPTY_FILTERS);
              setMyOrders(false);
              setShowResolved(false);
              chartSource.onInteraction([{ action: 'clear' }]);
            }}
            type="button"
          >
            Clear filters
          </button>
        </div>
        <div className="mt-400 flex flex-wrap gap-400 text-300 text-card-foreground">
          <label className="flex items-center gap-200"><input checked={myOrders} onChange={(event) => setMyOrders(event.target.checked)} type="checkbox" /> My orders</label>
          <label className="flex items-center gap-200"><input checked={showResolved} onChange={(event) => setShowResolved(event.target.checked)} type="checkbox" /> Show resolved</label>
        </div>
        <div className="grid gap-300 sm:grid-cols-3">
          <FilterSelect
            field="priority"
            label="Priority"
            onChange={(field, value) =>
              setFilters((current) => ({ ...current, [field]: value }))
            }
            options={filterOptions.priority}
            value={filters.priority}
          />
          <FilterSelect
            field="warehouse"
            label="Warehouse"
            onChange={(field, value) =>
              setFilters((current) => ({ ...current, [field]: value }))
            }
            options={filterOptions.warehouse}
            value={filters.warehouse}
          />
          <FilterSelect
            field="risk_reason"
            label="Risk reason"
            onChange={(field, value) => {
              chartSource.onInteraction([{ action: 'clear' }]);
              setFilters((current) => ({ ...current, [field]: value }));
            }}
            options={filterOptions.risk_reason}
            value={filters.risk_reason}
          />
        </div>
      </section>

      <section aria-label="At-risk orders by risk reason" className="min-w-0">
        {chartSource.error && (
          <p role="alert" className="mb-300 text-300 text-destructive">
            Couldn't apply the chart selection. Clear the selection and try again.
          </p>
        )}
        {chartData.rows.length ? (
          <VegaVisual
            data={chartData}
            header={{
              title: 'At Risk Orders by risk reason',
              subtitle: 'Loaded orders after priority and warehouse filters. Select a bar to filter the queue; select it again to clear.',
            }}
            onInteraction={handleChartInteraction}
            selectableFields={chartSource.selectableFields}
            selections={chartSource.selections}
            spec={riskReasonsChartSpec}
            style={{ height: Math.max(280, chartData.rows.length * 36 + 120) }}
            theme={theme}
          />
        ) : (
          <div className="rounded-xl border border-border bg-card p-400 text-300 text-muted-foreground">
            No risk reasons to chart for the current priority and warehouse filters.
          </div>
        )}
      </section>

      <div className={panel ? 'grid min-w-0 gap-400 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]' : 'min-w-0'}>
      {actionsReady && (
      <OrdersGrid
        actionStates={actionStates}
        actionUnavailable={actionLoading || Boolean(actionError) || busy}
        key={gridVersion}
        filters={filters}
        myOrders={myOrders}
        onAction={(orderId, mode) => mode === 'claim' ? void performAction(orderId, 'Claim') : setPanel({ orderId, mode })}
        onRetry={() => setGridVersion((version) => version + 1)}
        ordersCount={ordersTable.rows.length}
        showResolved={showResolved}
        theme={theme}
        userId={user?.id}
      />
      )}
      {panel && (
        <OrderActionPanel
          key={`${panel.orderId}-${panel.mode}`}
          busy={busy || actionLoading || Boolean(actionError)}
          mode={panel.mode}
          notes={actionStates.get(panel.orderId)?.notes ?? []}
          onDismiss={() => setPanel(undefined)}
          onSave={(note) => performAction(panel.orderId, panel.mode === 'notes' ? 'Note' : panel.mode === 'escalate' ? 'Escalate' : 'Close', note)}
          orderId={panel.orderId}
        />
      )}
      </div>
    </>
  );
}

function OrdersGrid({
  actionStates,
  actionUnavailable,
  filters,
  myOrders,
  onAction,
  onRetry,
  ordersCount,
  showResolved,
  theme,
  userId,
}: {
  actionStates: Map<string, OrderState>;
  actionUnavailable: boolean;
  filters: OrderFilters;
  myOrders: boolean;
  onAction: (orderId: string, mode: 'claim' | 'escalate' | 'close' | 'notes') => void;
  onRetry: () => void;
  ordersCount: number;
  showResolved: boolean;
  theme: ReturnType<typeof useCssTheme>;
  userId?: string;
}) {
  const result = useQueryFactoryTarget('ordersGrid', filteredAtRiskOrdersQuery, {});
  const orders = 'data' in result ? result.data : undefined;
  const visibleOrders = useMemo(() => {
    const filtered = filterOrders(orders, filters);
    if (!filtered) return undefined;
    const orderIndex = getColumnIndex(filtered, 'order_id');
    return {
      ...filtered,
      columns: [...filtered.columns, { name: 'owner', displayName: 'Owner' }, { name: 'status', displayName: 'Status' }, { name: 'notes', displayName: 'Notes' }, { name: 'actions', displayName: 'Actions' }],
      rows: filtered.rows.filter((row) => {
        const state = actionStates.get(String(row[orderIndex]));
        return (showResolved || state?.status !== 'Resolved') && (!myOrders || Boolean(userId && state?.ownerId === userId));
      }).map((row) => {
        const state = actionStates.get(String(row[orderIndex]));
        return [...row, state?.owner ?? '', state?.status ?? 'Open', state?.notes.length ?? 0, ''];
      }),
    };
  }, [orders, filters, actionStates, myOrders, showResolved, userId]);
  const columns: GridColumnDef[] = (visibleOrders?.columns ?? []).map((column) => {
    const id = column.name;
    if (id === 'order_id') return {
      id, header: column.displayName ?? id,
      cellRenderer: (value) => <button className="rounded-md font-semibold text-primary underline underline-offset-4 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={(event) => { event.stopPropagation(); onAction(String(value), 'notes'); }} type="button">{value}</button>,
    };
    if (id === 'status') return {
      id, header: 'Status',
      cellRenderer: (value) => value === 'Escalated' ? <span className="rounded-full bg-destructive/10 px-200 py-100 font-semibold text-destructive">Escalated</span> : value,
    };
    if (id === 'actions') return {
      id, header: 'Actions', width: ACTION_COLUMN_WIDTH, minWidth: ACTION_COLUMN_WIDTH, sortable: false, filterable: false,
      cellRenderer: (_value, row) => {
        const orderId = String(row.order_id);
        const state = actionStates.get(orderId);
        if (state?.status === 'Resolved') return null;
        const button = 'inline-grid icon-size-600 place-items-center rounded-md text-primary transition-colors enabled:hover:bg-accent enabled:hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
        return <span className="inline-flex gap-100">
          {!state?.ownerId && <button aria-label="Claim" title="Claim" className={button} disabled={actionUnavailable} onClick={(event) => { event.stopPropagation(); onAction(orderId, 'claim'); }} type="button"><UserRoundPlus aria-hidden="true" className="icon-size-200" /></button>}
          <button aria-label="Escalate" title="Escalate" className={button} disabled={actionUnavailable} onClick={(event) => { event.stopPropagation(); onAction(orderId, 'escalate'); }} type="button"><Flag aria-hidden="true" className="icon-size-200" /></button>
          <button aria-label="Close" title="Close" className={button} disabled={actionUnavailable} onClick={(event) => { event.stopPropagation(); onAction(orderId, 'close'); }} type="button"><CircleCheck aria-hidden="true" className="icon-size-200" /></button>
        </span>;
      },
    };
    return { id, header: column.displayName ?? id };
  });
  const gridStyle: CSSProperties & { '--order-grid-min-width': string } = {
    '--order-grid-min-width': `${ACTION_COLUMN_WIDTH + Math.max(0, columns.length - 1) * MIN_GRID_COLUMN_WIDTH}px`,
  };
  const invalidShape = orders && !hasColumns(orders, ORDER_COLUMNS);

  return (
      <section aria-label="At-risk orders" className="min-w-0">
        {(result.status === 'error' || result.status === 'refresh-error' || invalidShape) && (
          <div role="alert" className="mb-300 rounded-xl border border-destructive/30 bg-card p-400 text-300">
            <p className="text-destructive">
              Couldn't update the order queue. {result.status === 'refresh-error' && 'The displayed orders are stale.'}
            </p>
            <button className="mt-200 font-semibold text-primary underline" onClick={onRetry} type="button">
              Retry queue
            </button>
          </div>
        )}
        {result.status === 'loading' ? (
          <p role="status" className="text-300 text-muted-foreground">Loading order queue…</p>
        ) : !orders || invalidShape ? null : (
          <>
        {result.status === 'refreshing' && (
          <p role="status" className="mb-200 text-200 text-muted-foreground">Updating order queue; displayed orders may be stale.</p>
        )}
        <div className="mb-300 flex flex-wrap items-baseline justify-between gap-200">
          <p className="text-200 font-semibold text-muted-foreground">
            Showing {visibleOrders?.rows.length ?? 0} of {ordersCount} flagged orders
          </p>
          <p className="text-200 text-muted-foreground">
            Oldest promised date first
          </p>
        </div>
        {visibleOrders?.rows.length ? (
          <div style={gridStyle}>
            <DataGrid
              columns={columns}
              containerRootClassName="[&_table]:min-w-[var(--order-grid-min-width)]"
              data={visibleOrders}
              defaultSort={[{ columnId: 'promised_date', direction: 'asc' }]}
              header={{
                title: 'At-risk order queue',
                subtitle: 'Review the next promised dates and their risk reasons.',
              }}
              onInteraction={(events) => {
                for (const event of events) {
                  if (event.action !== 'select') continue;
                  const predicate = event.selections.at(-1)?.predicates.find((item) => item.type === 'set' && item.fieldId === 'order_id');
                  if (predicate?.type !== 'set') continue;
                  const value = predicate.values[0];
                  if (value?.kind === 'value' && typeof value.value === 'string') onAction(value.value, 'notes');
                }
              }}
              pageSize={12}
              selectableFields={['order_id']}
              theme={theme}
            />
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card px-400 py-800 text-center">
            <p className="font-heading text-400 font-semibold text-card-foreground">
              No orders match these filters
            </p>
            <p className="mt-200 text-300 text-muted-foreground">
              Clear one or more filters to see the at-risk queue again.
            </p>
          </div>
        )}
          </>
        )}
      </section>
  );
}

function App() {
  const theme = useCssTheme();
  const {
    data: kpiData,
    isLoading: isLoadingKpis,
    error: kpiError,
    refetch: refetchKpis,
  } = useSemanticModelQuery({
    connection: atRiskKpisQuery.connection,
    query: atRiskKpisQuery.query,
  });
  const {
    data: ordersData,
    isLoading: isLoadingOrders,
    error: ordersError,
    refetch: refetchOrders,
  } = useSemanticModelQuery({
    connection: atRiskOrdersQuery.connection,
    query: atRiskOrdersQuery.query,
  });
  const kpiTable = useMemo(
    () =>
      kpiData?.status === 'success'
        ? toDataTable(kpiData.table, atRiskKpisQuery.columnMetadata)
        : undefined,
    [kpiData]
  );
  const ordersTable = useMemo(
    () =>
      ordersData?.status === 'success'
        ? toDataTable(ordersData.table, atRiskOrdersQuery.columnMetadata)
        : undefined,
    [ordersData]
  );
  const metrics = kpiTable ? getKpiMetrics(kpiTable) : undefined;
  const isLoading = isLoadingKpis || isLoadingOrders;
  const resultError =
    (kpiData?.status === 'error' && kpiData.error) ||
    (ordersData?.status === 'error' && ordersData.error);
  const errorCategory =
    kpiData?.status === 'error'
      ? kpiData.error.category
      : ordersData?.status === 'error'
        ? ordersData.error.category
        : undefined;
  const hasQueryError = Boolean(kpiError || ordersError || resultError);
  const handleRetry = () => {
    void Promise.all([refetchKpis(), refetchOrders()]);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <DashboardHeader />
      <main className="grid w-full grid-cols-1 gap-600 px-400 py-600 sm:px-600 sm:py-800">
        <section className="flex flex-col justify-between gap-400 sm:flex-row sm:items-end">
          <div>
            <p className="mb-200 text-200 font-bold uppercase tracking-widest text-primary">
              Daily exception queue
            </p>
            <h1 className="font-heading text-hero-800 font-bold tracking-tight text-foreground">
              At-risk orders
            </h1>
            <p className="mt-200 max-w-2xl text-300 leading-300 text-muted-foreground">
              Keep promised dates in view and focus follow-up where the delivery window is tight.
            </p>
          </div>
          <div className="inline-flex items-center gap-200 self-start rounded-md border border-border bg-card px-300 py-200 text-200 font-semibold text-muted-foreground sm:self-auto">
            <span aria-hidden="true" className="icon-size-200 rounded-full bg-primary" />
            MODEL DATE · DEC 01, 2026
          </div>
        </section>

        {isLoading && !hasQueryError ? (
          <LoadingState />
        ) : hasQueryError ? (
          <QueryError
            category={errorCategory}
            onRetry={handleRetry}
            retryDisabled={isLoading}
          />
        ) : !kpiTable ||
          !ordersTable ||
          !metrics ||
          !hasColumns(kpiTable, KPI_COLUMNS) ||
          !hasColumns(ordersTable, ORDER_COLUMNS) ? (
          <QueryError
            message="The model returned an unexpected result shape. Check that the Order Risk schema still matches this dashboard, then retry."
            onRetry={handleRetry}
            retryDisabled={isLoading}
          />
        ) : (
          <DashboardContent
            metrics={metrics}
            ordersTable={ordersTable}
            theme={theme}
          />
        )}
      </main>
    </div>
  );
}

export default App;
