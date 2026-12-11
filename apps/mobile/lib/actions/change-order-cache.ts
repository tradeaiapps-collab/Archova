// The last change order list seen on each project, with the contracts a new one can be raised on, kept on the phone so
// the list can still be read with no signal. A copy only: the server stays the record, and the screen says when the
// copy was taken.
import type { SqlDatabase } from '../db/sql';

export interface CachedChangeOrder {
  id: string;
  number: number;
  contractId: string;
  contractNumber: number;
  contractTitle: string;
  title: string;
  description: string | null;
  amount: string;
  timeImpactDays: number;
  status: 'draft' | 'submitted' | 'approved' | 'rejected' | 'withdrawn';
  claimedToDate: string;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  changeEventNumber: number | null;
  changeEventTitle: string | null;
}

export interface CachedContract {
  id: string;
  number: number;
  title: string;
  originalValue: string;
  status: string;
}

export interface ChangeOrderSnapshot {
  rows: CachedChangeOrder[];
  contracts: CachedContract[];
  /** ISO time the copy was taken. */
  savedAt: string;
}

export class ChangeOrderCache {
  constructor(
    private readonly db: SqlDatabase,
    private readonly now: () => number = Date.now,
  ) {}

  async get(projectId: string): Promise<ChangeOrderSnapshot | null> {
    const row = await this.db.getFirstAsync<{ payload: string; saved_at: string }>(
      'SELECT payload, saved_at FROM change_order_cache WHERE project_id = ?',
      [projectId],
    );
    if (!row) return null;
    const body = JSON.parse(row.payload) as Omit<ChangeOrderSnapshot, 'savedAt'>;
    return { ...body, savedAt: row.saved_at };
  }

  async put(projectId: string, snapshot: Omit<ChangeOrderSnapshot, 'savedAt'>): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO change_order_cache (project_id, payload, saved_at) VALUES (?, ?, ?)
       ON CONFLICT (project_id) DO UPDATE SET payload = excluded.payload, saved_at = excluded.saved_at`,
      [projectId, JSON.stringify(snapshot), new Date(this.now()).toISOString()],
    );
  }
}
