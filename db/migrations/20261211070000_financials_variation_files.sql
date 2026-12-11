-- Composed from modules/financials/db/migrations/20261211070000_financials_variation_files.sql by tools/db/compose.ts. Edit the source, then run pnpm db:compose.
-- financials: files attached to a variation (change order): quotes, photos, instructions. Staff attach ready files that
-- belong to the same project. A link is never edited; it can be removed, and the file itself stays in `files`.
-- Financial records: 7 years.

create table financials.variation_files (
  id           uuid primary key,
  org_id       uuid not null,
  project_id   uuid not null,
  variation_id uuid not null references financials.variations (id),
  file_id      uuid not null,
  added_at     timestamptz not null default now(),
  added_by     uuid,
  unique (variation_id, file_id)
);
create index variation_files_variation on financials.variation_files (org_id, project_id, variation_id);
select kernel.enable_tenant_rls('financials.variation_files');

select kernel.grant_module_schema('financials');
