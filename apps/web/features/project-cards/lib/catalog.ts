import type { LocalDate } from '@archova/time';
import { formatMoney } from '@archova/i18n';
import { computeHealth, type Health, type ProjectRow, type RiskSummary } from './health';
import { weekLabel, weeklyCounts, type Dated } from './trend';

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

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

/** What a card draws. Every view carries the real numbers as text; charts are never the only carrier. */
export type CardView =
  | { kind: 'stats'; items: { label: string; value: string; tone?: Tone; hint?: string }[] }
  | { kind: 'bars'; bars: { label: string; value: number; tone: Tone }[]; caption: string }
  | {
      kind: 'weekly';
      series: { key: string; label: string }[];
      groups: { id: string; label: string; values: Record<string, number> }[];
      caption: string;
    }
  | {
      kind: 'flow';
      rows: { id: string; label: string; value: number; formatted: string; cumulative: string }[];
      caption: string;
    }
  | { kind: 'health'; health: Health }
  | { kind: 'unavailable'; message: string };

export interface CardInputs {
  project: ProjectRow;
  /** Null when the caller cannot read the risk register. */
  risks: RiskSummary | null;
  /** Null while not loaded or when the caller cannot read the list. */
  rfis: Dated[] | null;
  defects: Dated[] | null;
  changeOrders: { status: string; amount: string; timeImpactDays: number }[] | null;
  timeZone: string;
  today: LocalDate;
}

export interface CardDef {
  id: string;
  topic: CardTopic;
  title: string;
  description: string;
  /** Wide cards span two columns of the dashboard grid. */
  wide?: boolean;
  derive: (i: CardInputs) => CardView;
}

const noAccess = (what: string): CardView => ({
  kind: 'unavailable',
  message: `You cannot read ${what} on this project.`,
});
const none = (message: string): CardView => ({ kind: 'unavailable', message });
const aud = (amount: string | number) => formatMoney({ amount: String(amount), currency: 'AUD' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type DueTool = { restricted: boolean; open: number; overdue: number; dueSoon: number };

function openCount(tool: DueTool, noun: string, who: string): CardView {
  if (tool.restricted) return noAccess(who);
  return {
    kind: 'stats',
    items: [
      { label: `Open ${noun}`, value: String(tool.open) },
      {
        label: 'Overdue',
        value: String(tool.overdue),
        tone: tool.overdue > 0 ? 'danger' : 'success',
      },
      {
        label: 'Due in 7 days',
        value: String(tool.dueSoon),
        tone: tool.dueSoon > 0 ? 'warning' : 'neutral',
      },
    ],
  };
}

function byDue(tool: DueTool, noun: string, who: string): CardView {
  if (tool.restricted) return noAccess(who);
  if (tool.open === 0) return none(`No open ${noun}.`);
  const later = Math.max(0, tool.open - tool.overdue - tool.dueSoon);
  return {
    kind: 'bars',
    caption: `${plural(tool.open, `open ${noun.replace(/s$/, '')}`, `open ${noun}`)} by due date. “Later or no date” includes items with no due date.`,
    bars: [
      { label: 'Overdue', value: tool.overdue, tone: 'danger' },
      { label: 'Due in 7 days', value: tool.dueSoon, tone: 'warning' },
      { label: 'Later or no date', value: later, tone: 'neutral' },
    ],
  };
}

function weekly(
  items: Dated[] | null,
  i: CardInputs,
  noun: string,
  openedLabel: string,
  who: string,
): CardView {
  if (items === null) return noAccess(who);
  const weeks = weeklyCounts(items, i.timeZone, i.today, 6);
  return {
    kind: 'weekly',
    caption: `${noun} ${openedLabel.toLowerCase()} and closed in each of the last 6 weeks, from the dates on each record.`,
    series: [
      { key: 'opened', label: openedLabel },
      { key: 'closed', label: 'Closed' },
    ],
    groups: weeks.map((w) => ({
      id: w.weekStart,
      label: weekLabel(w.weekStart),
      values: { opened: w.opened, closed: w.closed },
    })),
  };
}

export const CARDS: readonly CardDef[] = [
  {
    id: 'project_health',
    topic: 'overview',
    title: 'Project health',
    description:
      'One score from RFIs, defects, submittals, programme, budget, risks and safety, with the working shown.',
    wide: true,
    derive: (i) => ({ kind: 'health', health: computeHealth(i.project, i.risks) }),
  },
  {
    id: 'defects_open',
    topic: 'issues',
    title: 'Open defects',
    description: 'Defects open, overdue and due in the next 7 days.',
    derive: (i) => openCount(i.project.defects, 'defects', 'defects'),
  },
  {
    id: 'defects_by_due',
    topic: 'issues',
    title: 'Defects by due date',
    description: 'Open defects split into overdue, due soon and later.',
    derive: (i) => byDue(i.project.defects, 'defects', 'defects'),
  },
  {
    id: 'defects_trend',
    topic: 'issues',
    title: 'Defects raised and closed',
    description: 'Weekly trend over the last 6 weeks.',
    derive: (i) => weekly(i.defects, i, 'Defects', 'Raised', 'defects'),
  },
  {
    id: 'rfis_open',
    topic: 'rfis',
    title: 'Open RFIs',
    description: 'RFIs open, overdue and due in the next 7 days.',
    derive: (i) => openCount(i.project.rfis, 'RFIs', 'RFIs'),
  },
  {
    id: 'rfis_by_due',
    topic: 'rfis',
    title: 'RFIs by due date',
    description: 'Open RFIs split into overdue, due soon and later.',
    derive: (i) => byDue(i.project.rfis, 'RFIs', 'RFIs'),
  },
  {
    id: 'rfis_trend',
    topic: 'rfis',
    title: 'RFIs opened and closed',
    description: 'Weekly trend over the last 6 weeks.',
    derive: (i) => weekly(i.rfis, i, 'RFIs', 'Opened', 'RFIs'),
  },
  {
    id: 'submittals_open',
    topic: 'submittals',
    title: 'Open submittals',
    description: 'Submittals open, overdue and due in the next 7 days.',
    derive: (i) => openCount(i.project.submittals, 'submittals', 'submittals'),
  },
  {
    id: 'submittals_by_due',
    topic: 'submittals',
    title: 'Submittals by due date',
    description: 'Open submittals split into overdue, due soon and later.',
    derive: (i) => byDue(i.project.submittals, 'submittals', 'submittals'),
  },
  {
    id: 'inspections_open',
    topic: 'quality',
    title: 'Open inspections',
    description: 'Inspections not yet closed.',
    derive: (i) => openCount(i.project.inspections, 'inspections', 'inspections'),
  },
  {
    id: 'observations_open',
    topic: 'quality',
    title: 'Open observations',
    description: 'Observations open and past their due date.',
    derive: (i) => openCount(i.project.observations, 'observations', 'observations'),
  },
  {
    id: 'programme_progress',
    topic: 'schedule',
    title: 'Programme activities',
    description: 'Activities on the newest programme: complete, in progress, late and not started.',
    derive: (i) => {
      const p = i.project.programme;
      if (p.restricted) return noAccess('the programme');
      const total = p.open + p.completed;
      if (total === 0) return none('There is no programme with activities yet.');
      return {
        kind: 'bars',
        caption: `${plural(total, 'activity', 'activities')} on the newest programme. Late and not-started activities are also counted in “Not complete”, so the bars can overlap.`,
        bars: [
          { label: 'Complete', value: p.completed, tone: 'success' },
          { label: 'Not complete', value: p.open, tone: 'info' },
          { label: 'Late', value: p.overdue, tone: 'danger' },
          { label: 'Not started', value: p.notStarted, tone: 'neutral' },
        ],
      };
    },
  },
  {
    id: 'programme_late',
    topic: 'schedule',
    title: 'Late activities',
    description: 'How many activities are late and by how many days on average.',
    derive: (i) => {
      const p = i.project.programme;
      if (p.restricted) return noAccess('the programme');
      if (p.open + p.completed === 0) return none('There is no programme with activities yet.');
      return {
        kind: 'stats',
        items: [
          {
            label: 'Late activities',
            value: String(p.overdue),
            tone: p.overdue > 0 ? 'danger' : 'success',
          },
          {
            label: 'Average days late',
            value: p.overdue > 0 ? (p.lateDays / p.overdue).toFixed(1) : '0',
            hint:
              p.overdue > 0
                ? `${p.lateDays} days over ${plural(p.overdue, 'activity', 'activities')}`
                : undefined,
          },
          { label: 'Not started', value: String(p.notStarted) },
        ],
      };
    },
  },
  {
    id: 'budget_summary',
    topic: 'cost',
    title: 'Budget and forecast',
    description: 'Revised budget, spent to date, forecast final cost and the variance.',
    derive: (i) => {
      const b = i.project.budget;
      if (b.restricted) return noAccess('the budget');
      if (!b.hasBudget) return none('There is no budget set up yet.');
      const v = Number(b.variance);
      return {
        kind: 'stats',
        items: [
          { label: 'Revised budget', value: aud(b.revised) },
          { label: 'Spent to date', value: aud(b.spent) },
          { label: 'Forecast final', value: aud(b.forecastFinal) },
          {
            label: v < 0 ? 'Over budget by' : 'Under budget by',
            value: aud(String(Math.abs(v).toFixed(2))),
            tone: v < 0 ? 'danger' : 'success',
            hint:
              b.overBudgetCodes > 0 ? `${plural(b.overBudgetCodes, 'cost code')} over` : undefined,
          },
        ],
      };
    },
  },
  {
    id: 'budget_spend',
    topic: 'cost',
    title: 'Spend by month',
    description: 'Monthly spend with the running total.',
    wide: true,
    derive: (i) => {
      const b = i.project.budget;
      if (b.restricted) return noAccess('the budget');
      if (b.monthly.length === 0) return none('No spend has been recorded yet.');
      let run = 0;
      const MON = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      const all = b.monthly.map((m) => {
        const cents = Math.round(Number(m.spent) * 100);
        run += cents;
        const [y, mo] = m.month.split('-');
        return {
          id: m.month,
          label: `${MON[Number(mo) - 1]} ${y}`,
          value: cents / 100,
          formatted: aud(m.spent),
          cumulative: aud((run / 100).toFixed(2)),
        };
      });
      return {
        kind: 'flow',
        rows: all.slice(-6),
        caption:
          'Spend by calendar month (last 6 months), with the running total from the first month.',
      };
    },
  },
  {
    id: 'change_orders_cost',
    topic: 'cost',
    title: 'Change orders',
    description: 'Approved and awaiting-decision change orders with cost and time impact.',
    derive: (i) => {
      if (i.changeOrders === null) return noAccess('change orders');
      if (i.changeOrders.length === 0) return none('There are no change orders yet.');
      let appr = 0,
        pend = 0,
        apprDays = 0,
        pendCount = 0,
        apprCount = 0;
      for (const c of i.changeOrders) {
        const cents = Math.round(Number(c.amount) * 100);
        if (c.status === 'approved') {
          appr += cents;
          apprDays += c.timeImpactDays;
          apprCount++;
        } else if (c.status === 'submitted') {
          pend += cents;
          pendCount++;
        }
      }
      return {
        kind: 'stats',
        items: [
          {
            label: 'Approved',
            value: aud((appr / 100).toFixed(2)),
            hint: plural(apprCount, 'change order'),
          },
          {
            label: 'Awaiting decision',
            value: aud((pend / 100).toFixed(2)),
            tone: pendCount > 0 ? 'warning' : 'neutral',
            hint: plural(pendCount, 'change order'),
          },
          { label: 'Approved time impact', value: `${apprDays} days` },
        ],
      };
    },
  },
  {
    id: 'claims_open',
    topic: 'cost',
    title: 'Payment claims',
    description: 'Claims not yet paid or withdrawn, and any past their payment date.',
    derive: (i) => openCount(i.project.claims, 'claims', 'payment claims'),
  },
  {
    id: 'days_since_injury',
    topic: 'safety',
    title: 'Days since last injury',
    description: 'Whole days since the latest recorded injury.',
    derive: (i) => {
      const inc = i.project.incidents;
      if (inc.restricted) return noAccess('incidents');
      if (inc.daysSinceInjury === null) return none('No injury has been recorded on this project.');
      return {
        kind: 'stats',
        items: [
          {
            label: 'Days since last injury',
            value: String(inc.daysSinceInjury),
            hint: inc.lastInjuryOn ? `Last injury ${inc.lastInjuryOn}` : undefined,
          },
          ...(inc.daysSinceIncident !== null
            ? [
                {
                  label: 'Days since any incident',
                  value: String(inc.daysSinceIncident),
                  hint: 'Near misses not counted',
                },
              ]
            : []),
        ],
      };
    },
  },
  {
    id: 'incidents_open',
    topic: 'safety',
    title: 'Open incidents',
    description: 'Incidents not yet closed and notifiable ones with no regulator notification.',
    derive: (i) => {
      const inc = i.project.incidents;
      if (inc.restricted) return noAccess('incidents');
      return {
        kind: 'stats',
        items: [
          { label: 'Open incidents', value: String(inc.open) },
          {
            label: 'Not yet notified',
            value: String(inc.overdue),
            tone: inc.overdue > 0 ? 'danger' : 'success',
            hint: 'Notifiable, no regulator notification',
          },
        ],
      };
    },
  },
  {
    id: 'incidents_12m',
    topic: 'safety',
    title: 'Incidents in 12 months',
    description: 'All incidents including near misses in the last 12 months.',
    derive: (i) => {
      const inc = i.project.incidents;
      if (inc.restricted) return noAccess('incidents');
      return {
        kind: 'stats',
        items: [
          {
            label: 'Last 12 months',
            value: String(inc.last12Months),
            hint: 'Near misses included',
          },
        ],
      };
    },
  },
  {
    id: 'risks_by_level',
    topic: 'risks',
    title: 'Open risks by level',
    description: 'High, medium and low open risks and the register rating.',
    derive: (i) => {
      const r = i.risks;
      if (!r) return noAccess('the risk register');
      if (r.rag === null) return none('No risks have been recorded on this project.');
      return {
        kind: 'bars',
        caption: `Risk register is ${r.rag}. ${plural(r.open, 'open risk')}.`,
        bars: [
          { label: 'High', value: r.high, tone: 'danger' },
          { label: 'Medium', value: r.medium, tone: 'warning' },
          { label: 'Low', value: r.low, tone: 'success' },
        ],
      };
    },
  },
  {
    id: 'risks_reviews',
    topic: 'risks',
    title: 'Risk reviews due',
    description: 'Open risks and reviews that are overdue.',
    derive: (i) => {
      const r = i.risks;
      if (!r) return noAccess('the risk register');
      if (r.rag === null) return none('No risks have been recorded on this project.');
      return {
        kind: 'stats',
        items: [
          { label: 'Open risks', value: String(r.open) },
          {
            label: 'Reviews overdue',
            value: String(r.overdueReviews),
            tone: r.overdueReviews > 0 ? 'warning' : 'success',
          },
        ],
      };
    },
  },
];

export const CARD_BY_ID = new Map(CARDS.map((c) => [c.id, c] as const));

/** Cards shown until the person makes their own choice. */
export const DEFAULT_CARD_IDS: readonly string[] = [
  'project_health',
  'rfis_open',
  'defects_open',
  'programme_progress',
  'budget_summary',
];

/** The saved choice, or the default when none is saved; ids the catalogue no longer has are dropped. */
export function resolveSelection(saved: readonly string[] | null | undefined): string[] {
  return (saved ?? DEFAULT_CARD_IDS).filter((id) => CARD_BY_ID.has(id));
}

/** Library search: matches title, description or topic name; the topic filter narrows first. */
export function filterCards(query: string, topic: CardTopic | 'all'): CardDef[] {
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
