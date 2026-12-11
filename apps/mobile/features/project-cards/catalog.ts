// The card library catalogue on the phone. Ids, topics and wording mirror the web catalogue
// (apps/web/features/project-cards/lib/catalog.ts); a test keeps the ids in step. The server stores only the ids a
// person ticked, so the two apps can draw their own previews.
import type { components } from '@archova/contracts/openapi';

export type CardTopic =
  | 'overview'
  | 'issues'
  | 'rfis'
  | 'submittals'
  | 'quality'
  | 'schedule'
  | 'cost'
  | 'safety'
  | 'risks';

export const TOPICS: readonly { id: CardTopic; label: string }[] = [
  { id: 'overview', label: 'Project health' },
  { id: 'issues', label: 'Issues' },
  { id: 'rfis', label: 'RFIs' },
  { id: 'submittals', label: 'Submittals' },
  { id: 'quality', label: 'Quality' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'cost', label: 'Cost' },
  { id: 'safety', label: 'Safety' },
  { id: 'risks', label: 'Risks' },
];

export interface CardMeta {
  id: string;
  topic: CardTopic;
  title: string;
  description: string;
}

export const CARDS: readonly CardMeta[] = [
  {
    id: 'project_health',
    topic: 'overview',
    title: 'Project health',
    description:
      'One score from RFIs, defects, submittals, programme, budget, risks and safety, with the working shown.',
  },
  {
    id: 'defects_open',
    topic: 'issues',
    title: 'Open defects',
    description: 'Defects open, overdue and due in the next 7 days.',
  },
  {
    id: 'defects_by_due',
    topic: 'issues',
    title: 'Defects by due date',
    description: 'Open defects split into overdue, due soon and later.',
  },
  {
    id: 'defects_trend',
    topic: 'issues',
    title: 'Defects raised and closed',
    description: 'Weekly trend over the last 6 weeks.',
  },
  {
    id: 'rfis_open',
    topic: 'rfis',
    title: 'Open RFIs',
    description: 'RFIs open, overdue and due in the next 7 days.',
  },
  {
    id: 'rfis_by_due',
    topic: 'rfis',
    title: 'RFIs by due date',
    description: 'Open RFIs split into overdue, due soon and later.',
  },
  {
    id: 'rfis_trend',
    topic: 'rfis',
    title: 'RFIs opened and closed',
    description: 'Weekly trend over the last 6 weeks.',
  },
  {
    id: 'submittals_open',
    topic: 'submittals',
    title: 'Open submittals',
    description: 'Submittals open, overdue and due in the next 7 days.',
  },
  {
    id: 'submittals_by_due',
    topic: 'submittals',
    title: 'Submittals by due date',
    description: 'Open submittals split into overdue, due soon and later.',
  },
  {
    id: 'inspections_open',
    topic: 'quality',
    title: 'Open inspections',
    description: 'Inspections not yet closed.',
  },
  {
    id: 'observations_open',
    topic: 'quality',
    title: 'Open observations',
    description: 'Observations open and past their due date.',
  },
  {
    id: 'programme_progress',
    topic: 'schedule',
    title: 'Programme activities',
    description: 'Activities on the newest programme: complete, in progress, late and not started.',
  },
  {
    id: 'programme_late',
    topic: 'schedule',
    title: 'Late activities',
    description: 'How many activities are late and by how many days on average.',
  },
  {
    id: 'budget_summary',
    topic: 'cost',
    title: 'Budget and forecast',
    description: 'Revised budget, spent to date, forecast final cost and the variance.',
  },
  {
    id: 'budget_spend',
    topic: 'cost',
    title: 'Spend by month',
    description: 'Monthly spend with the running total.',
  },
  {
    id: 'change_orders_cost',
    topic: 'cost',
    title: 'Change orders',
    description: 'Approved and awaiting-decision change orders with cost and time impact.',
  },
  {
    id: 'claims_open',
    topic: 'cost',
    title: 'Payment claims',
    description: 'Claims not yet paid or withdrawn, and any past their payment date.',
  },
  {
    id: 'days_since_injury',
    topic: 'safety',
    title: 'Days since last injury',
    description: 'Whole days since the latest recorded injury.',
  },
  {
    id: 'incidents_open',
    topic: 'safety',
    title: 'Open incidents',
    description: 'Incidents not yet closed and notifiable ones with no regulator notification.',
  },
  {
    id: 'incidents_12m',
    topic: 'safety',
    title: 'Incidents in 12 months',
    description: 'All incidents including near misses in the last 12 months.',
  },
  {
    id: 'risks_by_level',
    topic: 'risks',
    title: 'Open risks by level',
    description: 'High, medium and low open risks and the register rating.',
  },
  {
    id: 'risks_reviews',
    topic: 'risks',
    title: 'Risk reviews due',
    description: 'Open risks and reviews that are overdue.',
  },
];

/** Cards shown until the person makes their own choice. */
export const DEFAULT_CARD_IDS: readonly string[] = [
  'project_health',
  'rfis_open',
  'defects_open',
  'programme_progress',
  'budget_summary',
];

export const CARD_BY_ID = new Map(CARDS.map((c) => [c.id, c] as const));

export function filterCards(query: string, topic: CardTopic | 'all'): CardMeta[] {
  const q = query.trim().toLowerCase();
  return CARDS.filter((c) => {
    if (topic !== 'all' && c.topic !== topic) return false;
    if (!q) return true;
    const topicLabel = TOPICS.find((t) => t.id === c.topic)?.label ?? '';
    return `${c.title} ${c.description} ${topicLabel}`.toLowerCase().includes(q);
  });
}

export const toggle = (ids: readonly string[], id: string): string[] =>
  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];

/** What the person has: their saved choice, or the defaults until they choose. Unknown ids are dropped. */
export function resolveSelection(saved: readonly string[] | null): string[] {
  return (saved ?? DEFAULT_CARD_IDS).filter((id) => CARD_BY_ID.has(id));
}

type Project = components['schemas']['PortfolioProject'];
type DueTool = { restricted: boolean; open: number; overdue: number; dueSoon: number };

function dueLine(tool: DueTool, noun: string): string {
  if (tool.restricted) return `You cannot read ${noun} on this project.`;
  return `${tool.open} open, ${tool.overdue} overdue, ${tool.dueSoon} due in 7 days`;
}

/** A one-line live figure for the cards that are plain counts; null for cards drawn only on the web. */
export function previewOf(id: string, p: Project | null): string | null {
  if (!p) return null;
  switch (id) {
    case 'defects_open':
    case 'defects_by_due':
      return dueLine(p.defects, 'defects');
    case 'rfis_open':
    case 'rfis_by_due':
      return dueLine(p.rfis, 'RFIs');
    case 'submittals_open':
    case 'submittals_by_due':
      return dueLine(p.submittals, 'submittals');
    default:
      return null;
  }
}
