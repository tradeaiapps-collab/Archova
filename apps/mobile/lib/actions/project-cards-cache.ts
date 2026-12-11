// The last card choice and project figures seen in the card library on each project, kept on the phone so the library
// opens with no signal. A copy only: the server stays the record, and the screen says when the copy was taken.
import type { SqlDatabase } from '../db/sql';

export interface ProjectCardsSnapshot {
  /** Null until the person has chosen; the defaults apply then. */
  cardIds: string[] | null;
  /** The project's dashboard summary row, for the live one-line previews; null when it could not be read. */
  project: unknown | null;
  /** ISO time the copy was taken. */
  savedAt: string;
}

export class ProjectCardsCache {
  constructor(
    private readonly db: SqlDatabase,
    private readonly now: () => number = Date.now,
  ) {}

  async get(projectId: string): Promise<ProjectCardsSnapshot | null> {
    const row = await this.db.getFirstAsync<{ payload: string; saved_at: string }>(
      'SELECT payload, saved_at FROM project_cards_cache WHERE project_id = ?',
      [projectId],
    );
    if (!row) return null;
    const body = JSON.parse(row.payload) as Omit<ProjectCardsSnapshot, 'savedAt'>;
    return { ...body, savedAt: row.saved_at };
  }

  async put(projectId: string, snapshot: Omit<ProjectCardsSnapshot, 'savedAt'>): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO project_cards_cache (project_id, payload, saved_at) VALUES (?, ?, ?)
       ON CONFLICT (project_id) DO UPDATE SET payload = excluded.payload, saved_at = excluded.saved_at`,
      [projectId, JSON.stringify(snapshot), new Date(this.now()).toISOString()],
    );
  }
}
