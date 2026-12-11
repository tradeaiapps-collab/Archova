import { encodeId } from '@archova/domain';
import { AppError, type TenantScope } from '@archova/kernel';
import { attention, budgetTotals, budgetView, orderPortfolio, totals } from '../domain/report';
import { visibleProjects, type ProjectRef, type ReportingDeps } from './sources';

export function createPortfolioService(deps: ReportingDeps) {
  async function get(scope: TenantScope, opts: { includeClosed: boolean }) {
    const { projects, truncated } = await visibleProjects(deps, scope, opts);
    const rows = [];
    const budgets = [];
    for (const p of projects) {
      const { row, budget } = await projectRow(scope, p);
      budgets.push(budget);
      rows.push(row);
    }
    return {
      totals: { ...totals(rows), ...budgetTotals(budgets) },
      projects: orderPortfolio(rows),
      truncated,
    };
  }

  /** One project's row, counted only from what the caller may read on it (the same rules as the portfolio). */
  async function projectRow(scope: TenantScope, p: ProjectRef) {
    const rfis = await deps.rfis.portfolioCounts(scope, p.id);
    const defects = await deps.defects.portfolioCounts(scope, p.id);
    const submittals = await deps.submittals.portfolioCounts(scope, p.id);
    const claims = await deps.claims.portfolioCounts(scope, p.id);
    const variations = await deps.variations.portfolioCounts(scope, p.id);
    const incidents = await deps.incidents.portfolioCounts(scope, p.id);
    const observations = await deps.observations.portfolioCounts(scope, p.id);
    const inspections = await deps.inspections.portfolioCounts(scope, p.id);
    const programme = await deps.programme.portfolioCounts(scope, p.id);
    const budget = await deps.budget.portfolioSummary(scope, p.id);
    const counts = {
      rfis,
      defects,
      submittals,
      claims,
      variations,
      incidents,
      observations,
      inspections,
      programme,
    };
    return {
      budget,
      row: {
        id: encodeId('project', p.id),
        name: p.name,
        number: p.number,
        status: p.status,
        phase: p.phase,
        state: p.state,
        siteLocation: p.siteLocation,
        ...counts,
        budget: budgetView(budget),
        attention: attention(counts),
      },
    };
  }

  /** The row for one project the caller is a member of. Builder staff only, like the portfolio. */
  async function getProject(scope: TenantScope, projectId: string) {
    if (scope.ctx.principalType !== 'member')
      throw new AppError(
        'access.denied',
        "Only the builder's staff can see the project dashboard.",
      );
    const p = await deps.platform.getProject(scope, projectId);
    const { row } = await projectRow(scope, {
      id: p.id,
      name: p.name,
      number: p.number,
      status: p.status,
      phase: p.phase ?? null,
      state: p.state ?? null,
      siteLocation:
        p.siteLat !== null && p.siteLng !== null ? { lat: p.siteLat, lng: p.siteLng } : null,
    });
    return row;
  }
  return { get, getProject };
}

export type PortfolioService = ReturnType<typeof createPortfolioService>;
