import type { components } from '@archova/contracts/openapi';

type S = components['schemas'];
export type ProjectRow = S['PortfolioProject'];
export type RiskSummary = S['ProjectRiskSummary'];

export type HealthRag = 'green' | 'amber' | 'red';

export interface HealthComponent {
  id: 'rfis' | 'defects' | 'submittals' | 'programme' | 'budget' | 'risks' | 'safety';
  label: string;
  /** Out of 100 across all components; only components with data share the total. */
  weight: number;
  /** False when the data is not there: the caller cannot read the tool, or the project has none yet. */
  available: boolean;
  /** 0 to 100, null when not available. */
  score: number | null;
  /** What the project shows, in words with the real numbers. */
  detail: string;
  /** Why it was left out, when it was. */
  reason?: string;
}

export interface Health {
  /** 0 to 100, or null when too little of the project can be measured to say. */
  score: number | null;
  rag: HealthRag | null;
  components: HealthComponent[];
  /** Weight of the components that had data, out of 100. */
  measuredWeight: number;
}

/** The score is shown only when components worth at least this much of the total had real data. */
export const MIN_MEASURED_WEIGHT = 40;
export const GREEN_FROM = 80;
export const AMBER_FROM = 60;

const WEIGHTS = {
  rfis: 15,
  defects: 15,
  submittals: 10,
  programme: 20,
  budget: 20,
  risks: 10,
  safety: 10,
} as const;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Share of open work that is not overdue, as 0 to 100; nothing open is a full score. */
function dueScore(open: number, overdue: number) {
  return open === 0 ? 100 : Math.max(0, Math.round(100 * (1 - overdue / open)));
}

function dueComponent(
  id: 'rfis' | 'defects' | 'submittals',
  label: string,
  noun: string,
  tool: { restricted: boolean; open: number; overdue: number },
): HealthComponent {
  const weight = WEIGHTS[id];
  if (tool.restricted)
    return {
      id,
      label,
      weight,
      available: false,
      score: null,
      detail: 'Not measured',
      reason: `You cannot read ${noun} on this project.`,
    };
  return {
    id,
    label,
    weight,
    available: true,
    score: dueScore(tool.open, tool.overdue),
    detail:
      tool.open === 0
        ? `No open ${noun}`
        : `${tool.overdue} of ${tool.open} open ${noun} ${tool.overdue === 1 ? 'is' : 'are'} overdue`,
  };
}

/**
 * Project health, worked out only from numbers the project holds. Each measure scores 0 to 100 by a stated rule, the
 * score is the weighted average of the measures that have data, and a measure with no data is left out and named, never
 * guessed. With less than {@link MIN_MEASURED_WEIGHT} of the weight measured, no score is shown.
 *
 * Rules: RFIs, defects, submittals and programme activities score the share that is not overdue; budget scores 100 when
 * the forecast final cost is within the revised budget and loses 5 points for each 1% over it; risks score 100 green, 60
 * amber, 20 red; safety scores 0 while any notifiable incident has no regulator notification recorded, else 100.
 */
export function computeHealth(project: ProjectRow, risks: RiskSummary | null): Health {
  const components: HealthComponent[] = [
    dueComponent('rfis', 'RFIs', 'RFIs', project.rfis),
    dueComponent('defects', 'Defects', 'defects', project.defects),
    dueComponent('submittals', 'Submittals', 'submittals', project.submittals),
  ];

  const prog = project.programme;
  const noProgramme = prog.open + prog.completed === 0;
  components.push(
    prog.restricted || noProgramme
      ? {
          id: 'programme',
          label: 'Programme',
          weight: WEIGHTS.programme,
          available: false,
          score: null,
          detail: 'Not measured',
          reason: prog.restricted
            ? 'You cannot read the programme on this project.'
            : 'There is no programme with activities yet.',
        }
      : {
          id: 'programme',
          label: 'Programme',
          weight: WEIGHTS.programme,
          available: true,
          score: dueScore(prog.open, prog.overdue),
          detail:
            prog.open === 0
              ? `All ${plural(prog.completed, 'activity', 'activities')} complete`
              : `${prog.overdue} of ${plural(prog.open, 'unfinished activity', 'unfinished activities')} ${prog.overdue === 1 ? 'is' : 'are'} late`,
        },
  );

  const b = project.budget;
  const revised = Number(b.revised);
  const variance = Number(b.variance);
  if (b.restricted || !b.hasBudget || revised <= 0) {
    components.push({
      id: 'budget',
      label: 'Budget',
      weight: WEIGHTS.budget,
      available: false,
      score: null,
      detail: 'Not measured',
      reason: b.restricted
        ? 'You cannot read the budget on this project.'
        : 'There is no budget set up yet.',
    });
  } else {
    const over = variance < 0 ? (-variance / revised) * 100 : 0;
    components.push({
      id: 'budget',
      label: 'Budget',
      weight: WEIGHTS.budget,
      available: true,
      score: Math.max(0, Math.round(100 - over * 5)),
      detail:
        variance < 0
          ? `Forecast final cost is ${over.toFixed(1)}% over the revised budget`
          : 'Forecast final cost is within the revised budget',
    });
  }

  const ragScore = { green: 100, amber: 60, red: 20 } as const;
  components.push(
    risks && risks.rag
      ? {
          id: 'risks',
          label: 'Risks',
          weight: WEIGHTS.risks,
          available: true,
          score: ragScore[risks.rag],
          detail: `Risk register is ${risks.rag} (${risks.high} high, ${risks.medium} medium, ${risks.low} low open)`,
        }
      : {
          id: 'risks',
          label: 'Risks',
          weight: WEIGHTS.risks,
          available: false,
          score: null,
          detail: 'Not measured',
          reason: risks
            ? 'No risks have been recorded on this project.'
            : 'You cannot read the risk register on this project.',
        },
  );

  const inc = project.incidents;
  components.push(
    inc.restricted
      ? {
          id: 'safety',
          label: 'Safety',
          weight: WEIGHTS.safety,
          available: false,
          score: null,
          detail: 'Not measured',
          reason: 'You cannot read incidents on this project.',
        }
      : {
          id: 'safety',
          label: 'Safety',
          weight: WEIGHTS.safety,
          available: true,
          score: inc.overdue > 0 ? 0 : 100,
          detail:
            inc.overdue > 0
              ? `${plural(inc.overdue, 'notifiable incident')} with no regulator notification recorded`
              : 'No notifiable incident is waiting on a regulator notification',
        },
  );

  const measured = components.filter((c) => c.available);
  const measuredWeight = measured.reduce((n, c) => n + c.weight, 0);
  if (measuredWeight < MIN_MEASURED_WEIGHT)
    return { score: null, rag: null, components, measuredWeight };
  const score = Math.round(
    measured.reduce((n, c) => n + c.weight * (c.score ?? 0), 0) / measuredWeight,
  );
  const rag: HealthRag = score >= GREEN_FROM ? 'green' : score >= AMBER_FROM ? 'amber' : 'red';
  return { score, rag, components, measuredWeight };
}

/** The sum worked out in words and numbers, so anyone can check the score by hand. Null when there is no score. */
export function explainHealth(h: Health): string | null {
  if (h.score === null) return null;
  const parts = h.components.filter((c) => c.available);
  const top = parts.map((c) => `${c.weight} × ${c.score}`).join(' + ');
  return `(${top}) ÷ ${h.measuredWeight} = ${h.score}`;
}
