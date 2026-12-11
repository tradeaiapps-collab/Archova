'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { atLeast } from '@archova/domain/permissions';
import {
  ActivityTimeline,
  Alert,
  Button,
  Card,
  DataTable,
  DescriptionList,
  Dialog,
  EmptyState,
  FilterBar,
  PageHeader,
  Select,
  SkeletonRows,
  StatGrid,
  StatusPill,
  TextField,
  Textarea,
  type DataTableColumn,
} from '@archova/ui';
import { ContractsIcon, Plus } from '@archova/ui/icons';
import { usePublishAssistantScope } from '@/features/assistant';
import { useCostCodes } from '@/features/budget';
import {
  aud,
  fromCents,
  useBudgetVsForecast,
  useClaimsMutations,
  useClaimsRegister,
  useContracts,
} from '@/features/claims';
import { useProjectPermissions } from '@/features/projects';
import { useUrlState } from '@/shared/hooks/useUrlState';
import { ErrorAlert } from '@/shared/layout/ErrorAlert';
import { formatInstant } from '@/shared/lib/format';
import { useCurrentOrg } from '@/shared/providers/CurrentOrgProvider';
import { useCurrentProject } from '@/shared/providers/CurrentProjectProvider';
import {
  useApprovalChain,
  useChangeEvents,
  useChangeOrderList,
  useFileMutations,
  useFileName,
  useVariationFiles,
} from '../hooks/useChangeOrders';
import {
  REASON_LABELS,
  STATUSES,
  STATUS_LABELS,
  STATUS_TONE,
  approvalHistory,
  changeOrderLabel,
  contractEffect,
  filterChangeOrders,
  totalImpact,
  type ChangeOrder,
  type ChangeOrderStatus,
  type ContractEffect,
} from '../lib/impact';

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/**
 * Change orders: every variation on the project across its contracts, with the change event it came from, its cost
 * and time impact, its approval history and files, and what it does to the contract sum, the budget and the claims.
 */
export function ChangeOrdersScreen() {
  const org = useCurrentOrg();
  const project = useCurrentProject();
  const perms = useProjectPermissions(org.orgId, project.projectId);
  const isAdmin = org.role === 'owner' || org.role === 'admin';
  const canManage = isAdmin || atLeast(perms.data?.toolLevels.payment_claims, 'standard');
  const canDecide = isAdmin || atLeast(perms.data?.toolLevels.payment_claims, 'admin');
  const list = useChangeOrderList();
  const contracts = useContracts(project.projectId);
  const register = useClaimsRegister(project.projectId);
  const [params, setParams] = useUrlState(['status', 'contract', 'q', 'open'] as const);
  const [creating, setCreating] = useState(false);
  usePublishAssistantScope({ projectId: project.projectId });

  const rows = useMemo(() => list.data ?? [], [list.data]);
  const status = STATUSES.includes(params.status as ChangeOrderStatus)
    ? (params.status as ChangeOrderStatus)
    : '';
  const filtered = useMemo(
    () => filterChangeOrders(rows, { status, contractId: params.contract, search: params.q }),
    [rows, status, params.contract, params.q],
  );
  const totals = useMemo(() => totalImpact(rows), [rows]);
  const opened = rows.find((r) => r.id === params.open) ?? null;
  const isFiltered = Boolean(status || params.contract || params.q);

  const contractList = contracts.data ?? [];
  const effects = contractList
    .filter((c) => rows.some((r) => r.contractId === c.id))
    .map((c) => contractEffect(c, rows, register.data ?? []));

  const columns: DataTableColumn<ChangeOrder>[] = [
    {
      id: 'number',
      header: 'No.',
      rowHeader: true,
      sortValue: (r) => r.contractNumber * 10_000 + r.number,
      cell: (r) => changeOrderLabel(r),
    },
    {
      id: 'title',
      header: 'Change order',
      sortValue: (r) => r.title,
      cell: (r) => (
        <>
          {r.title}
          {r.changeEventNumber ? (
            <div className="u-muted">
              From change event CE-{r.changeEventNumber}
              {r.changeEventTitle ? `: ${r.changeEventTitle}` : ''}
            </div>
          ) : null}
        </>
      ),
    },
    {
      id: 'contract',
      header: 'Contract',
      sortValue: (r) => r.contractNumber,
      cell: (r) => r.contractTitle,
    },
    {
      id: 'amount',
      header: 'Cost (ex GST)',
      align: 'end',
      sortValue: (r) => Number(r.amount),
      cell: (r) => <span className="u-mono">{aud(r.amount)}</span>,
    },
    {
      id: 'time',
      header: 'Time',
      align: 'end',
      sortValue: (r) => r.timeImpactDays,
      cell: (r) => days(r.timeImpactDays),
    },
    {
      id: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      cell: (r) => <StatusPill tone={STATUS_TONE[r.status]}>{STATUS_LABELS[r.status]}</StatusPill>,
    },
    {
      id: 'actions',
      header: <span className="u-visually-hidden">Actions</span>,
      cell: (r) => (
        <Button
          variant="tertiary"
          aria-label={`Open ${changeOrderLabel(r)}`}
          onClick={() => setParams({ open: r.id })}
        >
          Open
        </Button>
      ),
    },
  ];

  const effectColumns: DataTableColumn<ContractEffect>[] = [
    { id: 'contract', header: 'Contract', rowHeader: true, cell: (e) => e.contract.title },
    {
      id: 'original',
      header: 'Original',
      align: 'end',
      cell: (e) => <span className="u-mono">{aud(fromCents(e.rollup.original))}</span>,
    },
    {
      id: 'approved',
      header: 'Approved',
      align: 'end',
      cell: (e) => <span className="u-mono">{aud(fromCents(e.rollup.approvedVariations))}</span>,
    },
    {
      id: 'revised',
      header: 'Revised',
      align: 'end',
      cell: (e) => <span className="u-mono">{aud(fromCents(e.rollup.revised))}</span>,
    },
    {
      id: 'claimed',
      header: 'Claimed',
      align: 'end',
      cell: (e) => (
        <span className="u-mono">
          {register.data ? aud(fromCents(e.rollup.claimedToDate)) : '—'}
        </span>
      ),
    },
    {
      id: 'pending',
      header: 'Pending',
      align: 'end',
      cell: (e) => <span className="u-mono">{aud(fromCents(e.rollup.pendingVariations))}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Cost and contracts"
        title="Change orders"
        description="Variations to your contracts, tracked from the change event that raised them to the decision and the claim. Only an approved change order can be claimed."
        actions={
          canManage ? (
            <Button onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden="true" /> New change order
            </Button>
          ) : null
        }
      />
      <ErrorAlert error={list.error} title="We couldn't load change orders" />
      {list.isPending ? <SkeletonRows label="Loading change orders…" /> : null}
      {list.data ? (
        <div className="stack-lg">
          <StatGrid
            items={[
              {
                label: 'Approved',
                value: aud(fromCents(totals.approvedCents)),
                hint: `${totals.approved} change order${totals.approved === 1 ? '' : 's'}, ${days(totals.approvedDays)}`,
                tone: 'success',
              },
              {
                label: 'Awaiting decision',
                value: aud(fromCents(totals.pendingCents)),
                hint: `${totals.pending} change order${totals.pending === 1 ? '' : 's'}, ${days(totals.pendingDays)}`,
                tone: totals.pending > 0 ? 'warning' : 'neutral',
              },
              {
                label: 'Approved, not yet claimed',
                value: aud(fromCents(totals.unclaimedApprovedCents)),
                hint: `${aud(fromCents(totals.claimedCents))} claimed so far`,
              },
              {
                label: 'Drafts and rejected',
                value: `${totals.drafts} and ${totals.rejected}`,
              },
            ]}
          />
          {effects.length > 0 ? (
            <Card title="Effect on contract sums and claims">
              <DataTable
                caption="Contract sum with approved change orders, and what has been claimed"
                columns={effectColumns}
                rows={effects}
                getRowId={(e) => e.contract.id}
              />
            </Card>
          ) : null}
          <FilterBar label="Filter change orders">
            <TextField
              label="Search"
              type="search"
              value={params.q}
              placeholder="Title, number or change event"
              onChange={(e) => setParams({ q: e.target.value })}
            />
            <Select
              label="Status"
              value={status}
              placeholder="Any status"
              options={STATUSES.map((v) => ({ value: v, label: STATUS_LABELS[v] }))}
              onChange={(e) => setParams({ status: e.target.value })}
            />
            <Select
              label="Contract"
              value={params.contract}
              placeholder="Any contract"
              options={contractList.map((c) => ({ value: c.id, label: c.title }))}
              onChange={(e) => setParams({ contract: e.target.value })}
            />
          </FilterBar>
          {rows.length === 0 ? (
            <EmptyState
              icon={ContractsIcon}
              title="No change orders yet"
              description="When the scope, price or time of a contract changes, raise a change order here. It can be linked to the change event that started it."
              action={
                canManage ? (
                  <Button onClick={() => setCreating(true)}>
                    <Plus size={16} aria-hidden="true" /> New change order
                  </Button>
                ) : undefined
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={ContractsIcon}
              title="No change orders match"
              description="Try a different status, contract or search."
              action={
                isFiltered ? (
                  <Button
                    variant="secondary"
                    onClick={() => setParams({ status: null, contract: null, q: null })}
                  >
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <DataTable
              caption="Change orders"
              columns={columns}
              rows={filtered}
              getRowId={(r) => r.id}
              defaultSort={{ columnId: 'number', direction: 'desc' }}
            />
          )}
        </div>
      ) : null}
      {creating ? <NewChangeOrderDialog onClose={() => setCreating(false)} /> : null}
      {opened ? (
        <ChangeOrderDialog
          key={opened.id}
          co={opened}
          canManage={canManage}
          canDecide={canDecide}
          onClose={() => setParams({ open: null })}
        />
      ) : null}
    </>
  );
}

/** Raises a draft change order on one contract, optionally from an open change event. */
function NewChangeOrderDialog({ onClose }: { onClose: () => void }) {
  const project = useCurrentProject();
  const contracts = useContracts(project.projectId);
  const events = useChangeEvents();
  const codes = (useCostCodes(project.projectId).data ?? []).filter((c) => !c.archived);
  const { createVariation } = useClaimsMutations(project.projectId);
  const [contractId, setContractId] = useState('');
  const [changeEventId, setChangeEventId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [timeDays, setTimeDays] = useState('0');
  const [costCodeId, setCostCodeId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const openEvents = (events.data ?? []).filter((e) => e.status === 'open');
  const contractList = (contracts.data ?? []).filter(
    (c) => c.status !== 'closed' && c.status !== 'cancelled',
  );

  function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!contractId) return setError('Choose the contract this change order is to.');
    if (!title.trim()) return setError('Give the change order a title.');
    if (!/^\d{1,16}(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0)
      return setError('Enter the cost as a dollar amount above zero.');
    if (!/^\d{1,4}$/.test(timeDays.trim())) return setError('Enter the time impact in whole days.');
    createVariation.mutate(
      {
        contractId,
        body: {
          title: title.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          amount: amount.trim(),
          timeImpactDays: Number(timeDays),
          ...(costCodeId ? { costCodeId } : {}),
          ...(changeEventId ? { changeEventId } : {}),
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="New change order"
      description="It starts as a draft. Send it for a decision when the price and time are agreed."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-change-order" disabled={createVariation.isPending}>
            {createVariation.isPending ? 'Saving…' : 'Save draft'}
          </Button>
        </>
      }
    >
      <form id="new-change-order" className="stack-lg" onSubmit={save} noValidate>
        <Select
          label="Contract"
          required
          value={contractId}
          placeholder="Choose a contract"
          options={contractList.map((c) => ({ value: c.id, label: `${c.number}. ${c.title}` }))}
          onChange={(e) => setContractId(e.target.value)}
        />
        {openEvents.length > 0 ? (
          <Select
            label="Change event"
            value={changeEventId}
            placeholder="Not linked to a change event"
            options={openEvents.map((c) => ({
              value: c.id,
              label: `CE-${c.number} ${c.title}`,
            }))}
            onChange={(e) => {
              setChangeEventId(e.target.value);
              const ev = openEvents.find((x) => x.id === e.target.value);
              if (ev && !title) setTitle(ev.title);
              if (ev?.estimate && !amount) setAmount(ev.estimate);
            }}
          />
        ) : null}
        <TextField
          label="Title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Textarea
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="form-row">
          <TextField
            label="Cost (ex GST)"
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <TextField
            label="Time impact (days)"
            inputMode="numeric"
            value={timeDays}
            onChange={(e) => setTimeDays(e.target.value)}
          />
        </div>
        {codes.length > 0 ? (
          <Select
            label="Cost code"
            placeholder="Not coded"
            options={codes.map((c) => ({ value: c.id, label: `${c.code} ${c.description}` }))}
            value={costCodeId}
            onChange={(e) => setCostCodeId(e.target.value)}
          />
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <ErrorAlert error={createVariation.error} title="We couldn't save this change order" />
      </form>
    </Dialog>
  );
}

/** One change order: impact, linked change event, effect on the budget and claims, files and approval history. */
function ChangeOrderDialog({
  co,
  canManage,
  canDecide,
  onClose,
}: {
  co: ChangeOrder;
  canManage: boolean;
  canDecide: boolean;
  onClose: () => void;
}) {
  const org = useCurrentOrg();
  const project = useCurrentProject();
  const perms = useProjectPermissions(org.orgId, project.projectId);
  const canSeeBudget =
    org.role === 'owner' ||
    org.role === 'admin' ||
    atLeast(perms.data?.toolLevels.budget, 'standard');
  const { moveVariation } = useClaimsMutations(project.projectId);
  const chain = useApprovalChain(co.id);
  const budget = useBudgetVsForecast(project.projectId, canSeeBudget && co.costCodeId !== null);
  const codes = useCostCodes(project.projectId);
  const events = useChangeEvents();
  const contracts = useContracts(project.projectId);
  const register = useClaimsRegister(project.projectId);
  const all = useChangeOrderList();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  const code = (codes.data ?? []).find((c) => c.id === co.costCodeId);
  const event = (events.data ?? []).find((e) => e.id === co.changeEventId);
  const budgetRow = (budget.data?.rows ?? []).find((r) => r.costCodeId === co.costCodeId);
  const contract = (contracts.data ?? []).find((c) => c.id === co.contractId);
  const effect = contract ? contractEffect(contract, all.data ?? [], register.data ?? []) : null;
  const remaining = Number(co.amount) - Number(co.claimedToDate);
  const history = approvalHistory(co, chain.data ?? null);
  const open = co.status === 'draft' || co.status === 'submitted';

  const act = (action: 'submit' | 'approve' | 'reject' | 'withdraw', text?: string) =>
    moveVariation.mutate(
      { variationId: co.id, action, ...(text ? { note: text } : {}) },
      {
        onSuccess: () => {
          setRejecting(false);
          setNote('');
        },
      },
    );

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${changeOrderLabel(co)} ${co.title}`}
      description={
        <>
          <StatusPill tone={STATUS_TONE[co.status]}>{STATUS_LABELS[co.status]}</StatusPill>{' '}
          {aud(co.amount)} ex GST, {days(co.timeImpactDays)}
        </>
      }
      footer={
        <>
          {canManage && co.status === 'draft' ? (
            <Button disabled={moveVariation.isPending} onClick={() => act('submit')}>
              Send for decision
            </Button>
          ) : null}
          {canDecide && co.status === 'submitted' ? (
            <>
              <Button disabled={moveVariation.isPending} onClick={() => act('approve')}>
                Approve
              </Button>
              <Button variant="secondary" onClick={() => setRejecting(true)}>
                Reject
              </Button>
            </>
          ) : null}
          {canManage && open ? (
            <Button
              variant="secondary"
              disabled={moveVariation.isPending}
              onClick={() => act('withdraw')}
            >
              Withdraw
            </Button>
          ) : null}
          <Button variant="tertiary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="stack-lg">
        <ErrorAlert error={moveVariation.error} title="We couldn't update this change order" />
        {rejecting ? (
          <form
            className="stack-lg"
            noValidate
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (!note.trim())
                return setNoteError('Give the reason for rejecting this change order.');
              setNoteError(null);
              act('reject', note.trim());
            }}
          >
            <Textarea
              label="Reason for rejecting"
              required
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {noteError ? <Alert tone="danger">{noteError}</Alert> : null}
            <div className="row-actions">
              <Button type="submit" disabled={moveVariation.isPending}>
                Confirm rejection
              </Button>
              <Button variant="secondary" onClick={() => setRejecting(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
        <DescriptionList
          items={[
            { label: 'Contract', value: `${co.contractNumber}. ${co.contractTitle}` },
            {
              label: 'Change event',
              value: co.changeEventNumber
                ? `CE-${co.changeEventNumber} ${co.changeEventTitle ?? ''}${event ? ` (${REASON_LABELS[event.reason]}${event.estimate ? `, estimated ${aud(event.estimate)}` : ''})` : ''}`
                : 'Not linked to a change event',
            },
            {
              label: 'Cost code',
              value: code ? `${code.code} ${code.description}` : 'Not coded',
            },
            { label: 'Description', value: co.description ?? 'No description' },
          ]}
        />
        <section aria-labelledby="co-effect">
          <h3 id="co-effect" className="u-h4">
            Effect on the budget and claims
          </h3>
          <DescriptionList
            items={[
              {
                label: 'Claimed so far',
                value: `${aud(co.claimedToDate)} of ${aud(co.amount)}`,
              },
              {
                label: 'Left to claim',
                value:
                  co.status === 'approved'
                    ? aud(remaining.toFixed(2))
                    : 'It can be claimed once it is approved.',
              },
              ...(effect
                ? [
                    {
                      label: 'Contract sum',
                      value: `${aud(fromCents(effect.rollup.original))} original, ${aud(fromCents(effect.rollup.revised))} with approved change orders`,
                    },
                  ]
                : []),
              {
                label: 'Budget line',
                value: !co.costCodeId
                  ? 'Not coded, so it is not counted against any budget line.'
                  : !canSeeBudget
                    ? 'You do not have access to the budget.'
                    : budget.isPending
                      ? 'Loading…'
                      : budgetRow
                        ? `${budgetRow.code} ${budgetRow.codeDescription}: revised budget ${aud(budgetRow.revised)}, forecast final ${aud(budgetRow.forecastFinal)}, variance ${aud(budgetRow.variance)}. ${co.status === 'approved' ? 'This change order is counted as committed on the code.' : 'It is counted as committed once approved.'}`
                        : 'This code has no budget line.',
              },
            ]}
          />
        </section>
        <Files co={co} canManage={canManage && open} />
        <section aria-labelledby="co-history">
          <h3 id="co-history" className="u-h4">
            Approval history
          </h3>
          {chain.data && chain.data.status === 'pending' ? (
            <p className="u-muted">
              Waiting on step {(chain.data.currentStep ?? 0) + 1} of {chain.data.steps.length}:{' '}
              {chain.data.steps[chain.data.currentStep ?? 0]?.name}.
            </p>
          ) : null}
          <ActivityTimeline
            label="Approval history"
            entries={history.map((h) => ({
              id: h.id,
              actor: '',
              action: h.action,
              at: formatInstant(h.atIso, project.timezone),
              atIso: h.atIso,
              ...(h.detail ? { detail: h.detail } : {}),
            }))}
          />
        </section>
      </div>
    </Dialog>
  );
}

function FileRow({ fileId, onRemove }: { fileId: string; onRemove: (() => void) | null }) {
  const f = useFileName(fileId);
  const [error, setError] = useState(false);
  return (
    <li className="row-actions">
      <button
        type="button"
        className="link"
        onClick={() =>
          f
            .open()
            .then((url) => window.open(url, '_blank', 'noopener'))
            .catch(() => setError(true))
        }
      >
        {f.name.data ?? 'Attachment'}
      </button>
      {error ? <span className="u-muted">Couldn&apos;t open it. Try again.</span> : null}
      {onRemove ? (
        <Button variant="tertiary" onClick={onRemove}>
          Remove
        </Button>
      ) : null}
    </li>
  );
}

function Files({ co, canManage }: { co: ChangeOrder; canManage: boolean }) {
  const files = useVariationFiles(co.id);
  const m = useFileMutations(co.id);
  return (
    <section aria-labelledby="co-files">
      <h3 id="co-files" className="u-h4">
        Attachments
      </h3>
      <ErrorAlert error={files.error} title="We couldn't load the attachments" />
      {files.isPending ? <SkeletonRows rows={1} label="Loading attachments…" /> : null}
      {files.data && files.data.length === 0 ? <p className="u-muted">No files attached.</p> : null}
      <ul className="plain-list">
        {(files.data ?? []).map((f) => (
          <FileRow
            key={f.fileId}
            fileId={f.fileId}
            onRemove={canManage ? () => m.remove.mutate(f.fileId) : null}
          />
        ))}
      </ul>
      <ErrorAlert error={m.attach.error} title="We couldn't attach that file" />
      <ErrorAlert error={m.remove.error} title="We couldn't remove that file" />
      {canManage ? (
        <label className="ac-field">
          <span className="ac-field__label">
            {m.attach.isPending ? 'Uploading and checking…' : 'Attach a file'}
          </span>
          <input
            type="file"
            disabled={m.attach.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) m.attach.mutate(file);
              e.target.value = '';
            }}
          />
        </label>
      ) : null}
    </section>
  );
}
