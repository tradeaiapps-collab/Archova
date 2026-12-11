-- Composed from modules/reporting/db/migrations/20261211080000_reporting_project_cards.sql by tools/db/compose.ts. Edit the source, then run pnpm db:compose.
-- reporting: which dashboard cards a person has ticked on a project's dashboard (the card library). One row per person
-- per project, replaced whole on save. It is a personal setting, not a record: nobody else reads it.

create table reporting.project_dashboard_cards (
  org_id     uuid not null,
  project_id uuid not null,
  user_id    uuid not null,
  card_ids   text[] not null default '{}' check (cardinality(card_ids) <= 60),
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_dashboard_cards_org on reporting.project_dashboard_cards (org_id, project_id);
select kernel.enable_tenant_rls('reporting.project_dashboard_cards');

select kernel.grant_module_schema('reporting');
