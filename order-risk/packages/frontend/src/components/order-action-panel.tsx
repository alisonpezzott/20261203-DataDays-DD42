import { useState } from 'react';
import type { OrderActionRecord } from '@rayfin-app/shared';

const buttonClass = 'rounded-md bg-primary px-300 py-200 text-200 font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';
const inputClass = 'w-full rounded-md border border-input bg-card p-300 text-300 text-card-foreground';

export function OrderActionPanel({
  orderId,
  mode,
  notes,
  busy,
  onDismiss,
  onSave,
}: {
  orderId: string;
  mode: 'notes' | 'escalate' | 'close';
  notes: OrderActionRecord[];
  busy: boolean;
  onDismiss: () => void;
  onSave: (note: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState('');
  const isNotes = mode === 'notes';
  const title = isNotes ? 'Order notes' : mode === 'escalate' ? 'Escalate order' : 'Close order';
  return (
    <aside aria-labelledby="action-panel-title" className="rounded-xl border border-border bg-card p-400 sm:p-500">
      <div className="mb-400 flex items-center justify-between gap-300">
        <h2 id="action-panel-title" className="font-heading text-400 font-bold text-card-foreground">
          {title} · {orderId}
        </h2>
        <button className="text-200 font-semibold text-primary underline" onClick={onDismiss} type="button">
          Dismiss
        </button>
      </div>
      {isNotes && (
        <div className="mb-400 grid gap-300">
          {notes.length === 0 ? <p className="text-300 text-muted-foreground">No notes yet.</p> : notes.map((note) => (
            <article key={note.id} className="rounded-md border border-border p-300">
              <p className="whitespace-pre-wrap text-300 text-card-foreground">{note.note}</p>
              <p className="mt-200 text-200 text-muted-foreground">
                {note.ownerName} · {new Date(note.createdAt).toLocaleString()}
              </p>
            </article>
          ))}
        </div>
      )}
      <form className="grid gap-300" onSubmit={(event) => {
        event.preventDefault();
        const trimmed = value.trim();
        if (!trimmed) return;
        void onSave(trimmed).then((saved) => {
          if (saved) setValue('');
        });
      }}>
        <label className="grid gap-200 text-200 font-semibold text-card-foreground">
          {isNotes ? 'Add a note' : mode === 'escalate' ? 'Reason for escalation' : 'Resolution'}
          {mode === 'close' ? (
            <select className={inputClass} required value={value} onChange={(event) => setValue(event.target.value)}>
              <option value="">Select a resolution</option>
              <option>Shipped</option>
              <option>Rescheduled with customer</option>
              <option>Cancelled</option>
            </select>
          ) : (
            <textarea className={inputClass} maxLength={1000} required rows={3} value={value} onChange={(event) => setValue(event.target.value)} />
          )}
        </label>
        {mode !== 'close' && <p className="text-200 text-muted-foreground">{value.length} / 1000</p>}
        <button className={`${buttonClass} justify-self-start`} disabled={busy || !value.trim()} type="submit">
          {isNotes ? 'Add note' : mode === 'escalate' ? 'Save escalation' : 'Resolve order'}
        </button>
      </form>
    </aside>
  );
}
