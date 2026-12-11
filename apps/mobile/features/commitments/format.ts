export const KIND_TEXT: Record<string, string> = {
  subcontract: 'Subcontract',
  purchase_order: 'Purchase order',
};

export const STATUS_TEXT: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Waiting for approval',
  approved: 'Approved',
  rejected: 'Rejected',
  void: 'Void',
};

/** "$12,345.50" from a decimal string, in whole dollars when there are no cents. */
export function moneyText(amount: string): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return amount;
  return n.toLocaleString('en-AU', {
    style: 'currency',
    currency: 'AUD',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** One line for a register row: number, kind, status and value. */
export function commitmentSubtitle(c: {
  number: number;
  kind: string;
  status: string;
  total: string;
}): string {
  return `C-${String(c.number).padStart(3, '0')}, ${KIND_TEXT[c.kind] ?? c.kind}, ${STATUS_TEXT[c.status] ?? c.status}, ${moneyText(c.total)}`;
}

/** Only a submitted commitment waits for a decision. */
export const canDecide = (status: string): boolean => status === 'submitted';
