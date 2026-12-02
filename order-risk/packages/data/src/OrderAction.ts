import { date, entity, role, set, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, action) => claims.sub.eq(action.user_id),
})
@role('authenticated', 'update', {
  policy: (claims, action) => claims.sub.eq(action.user_id),
  exclude: ['user_id', 'orderId', 'action', 'deduplicationKey'],
})
@role('authenticated', 'delete', {
  policy: (claims, action) => claims.sub.eq(action.user_id),
})
export class OrderAction {
  @uuid() id!: string;
  @text({ min: 1, max: 20 }) orderId!: string;
  @text({ max: 8 })
  @set('Claim', 'Escalate', 'Note', 'Close')
  action!: 'Claim' | 'Escalate' | 'Note' | 'Close';
  @text({ max: 11 })
  @set('Open', 'In progress', 'Escalated', 'Resolved')
  status!: 'Open' | 'In progress' | 'Escalated' | 'Resolved';
  @text({ min: 1, max: 200 }) ownerName!: string;
  @text({ min: 1, max: 255 }) user_id!: string;
  @text({ max: 42, unique: true }) deduplicationKey!: string;
  @text({ optional: true, max: 1000 }) note?: string;
  @date() createdAt!: Date;
  @date() updatedAt!: Date;
}
