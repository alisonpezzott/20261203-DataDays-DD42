/**
 * Browser-safe contracts shared by the data registration package and frontend.
 *
 * Keep each record shape aligned with its decorated runtime entity in
 * `@rayfin-app/data`. This package must stay isomorphic, so do not import the
 * decorated classes here.
 */
export type OrderActionKind = 'Claim' | 'Escalate' | 'Note' | 'Close';
export type OrderStatus = 'Open' | 'In progress' | 'Escalated' | 'Resolved';

export interface OrderActionRecord {
  id: string;
  orderId: string;
  action: OrderActionKind;
  status: OrderStatus;
  ownerName: string;
  user_id: string;
  deduplicationKey: string;
  note?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UniversalAppSchema = {
  OrderAction: OrderActionRecord;
};
