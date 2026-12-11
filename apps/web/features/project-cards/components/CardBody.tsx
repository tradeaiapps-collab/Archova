'use client';

import {
  DataTable,
  FlowBars,
  GroupedBars,
  SkeletonRows,
  StatGrid,
  StatusPill,
  ToneBars,
  type DataTableColumn,
} from '@archova/ui';
import { explainHealth, type HealthComponent, type Health } from '../lib/health';
import type { CardView } from '../lib/catalog';

const RAG = {
  green: { tone: 'success', label: 'Healthy' },
  amber: { tone: 'warning', label: 'Needs attention' },
  red: { tone: 'danger', label: 'At risk' },
} as const;

const COLUMNS: DataTableColumn<HealthComponent>[] = [
  { id: 'label', header: 'Measure', rowHeader: true, cell: (c) => c.label },
  { id: 'weight', header: 'Weight', align: 'end', cell: (c) => c.weight },
  {
    id: 'score',
    header: 'Score',
    align: 'end',
    cell: (c) =>
      c.reason ? (
        <span className="pcard__reason">{c.reason} Left out of the score.</span>
      ) : (
        c.detail
      ),
  },
];

function HealthBody({ health }: { health: Health }) {
  const formula = explainHealth(health);
  const rag = health.rag ? RAG[health.rag] : null;
  return (
    <div className="stack">
      <div className="pcard__score">
        {health.score === null ? (
          <>
            <span className="pcard__score-value">No score</span>
            <span className="pcard__muted">
              Only {health.measuredWeight} of 100 points of the project can be measured so far; a
              score needs at least 40.
            </span>
          </>
        ) : (
          <>
            <span className="pcard__score-value">
              {health.score}
              <span className="pcard__score-of"> / 100</span>
            </span>
            {rag ? <StatusPill tone={rag.tone}>{rag.label}</StatusPill> : null}
          </>
        )}
      </div>
      <DataTable
        caption="How the project health score is worked out"
        columns={COLUMNS}
        rows={health.components}
        getRowId={(c) => c.id}
        density="compact"
      />
      <p className="pcard__muted">
        How it is worked out: each measure scores 0 to 100 from the project’s own records. RFIs,
        defects, submittals and programme score the share of open items that are not overdue
        (nothing open scores 100). Budget scores 100 while the forecast final cost is within the
        revised budget and loses 5 points for every 1% over. Risks score 100 green, 60 amber, 20
        red. Safety scores 0 while a notifiable incident has no regulator notification, otherwise
        100. The score is the weighted average of the measures that have data; a measure with no
        data is left out, never guessed.
        {formula ? (
          <>
            {' '}
            <strong>This project: {formula}.</strong> Green is 80 or more, amber 60 to 79, red below
            60.
          </>
        ) : null}
      </p>
    </div>
  );
}

/** Draws one card's view. Every view carries its numbers as text, so no chart is the only carrier. */
export function CardBody({ view, loading }: { view: CardView | null; loading?: boolean }) {
  if (loading || view === null) return <SkeletonRows rows={3} label="Loading card…" />;
  switch (view.kind) {
    case 'stats':
      return <StatGrid items={view.items} />;
    case 'bars':
      return (
        <div className="stack">
          <ToneBars bars={view.bars} ariaLabel={view.caption} />
          <p className="pcard__muted">{view.caption}</p>
        </div>
      );
    case 'weekly':
      return (
        <div className="stack">
          <GroupedBars
            series={view.series}
            ariaLabel={view.caption}
            groups={view.groups.map((g) => ({
              id: g.id,
              label: g.label,
              values: g.values,
              formatted: Object.fromEntries(
                Object.entries(g.values).map(([k, v]) => [k, String(v)]),
              ),
            }))}
          />
          <p className="pcard__muted">{view.caption}</p>
        </div>
      );
    case 'flow':
      return (
        <div className="stack">
          <FlowBars rows={view.rows} ariaLabel={view.caption} />
          <p className="pcard__muted">{view.caption}</p>
        </div>
      );
    case 'health':
      return <HealthBody health={view.health} />;
    case 'unavailable':
      return <p className="pcard__muted">{view.message}</p>;
  }
}
