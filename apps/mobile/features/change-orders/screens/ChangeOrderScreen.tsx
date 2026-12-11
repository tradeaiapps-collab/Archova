// One change order on the phone: cost and time impact, the change event it came from, claims so far, and what was
// recorded about its decision. Send, approve, reject and withdraw work with no signal: they are kept on the phone and
// sent when the connection returns. The server decides; a refusal is shown, not hidden.
import { useState } from 'react';
import { Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { uuidv7 } from '@archova/domain';
import { Button, ListItem, Screen, TextField, useTheme } from '@archova/ui-native';
import { api } from '../../../lib/api';
import { PendingActions, StateMessage, useAttempt } from '../../../shared';
import { decideChangeOrder, submitChangeOrder, withdrawChangeOrder } from '../commands';
import { STATUS_TEXT, amountText, daysText, historyOf, labelOf } from '../format';
import { useChangeOrderData } from '../use-change-orders';

type Move = 'submit' | 'approve' | 'reject' | 'withdraw';

export function ChangeOrderScreen({
  projectId,
  variationId,
}: {
  projectId: string;
  variationId: string;
}) {
  const t = useTheme();
  const attempt = useAttempt();
  const qc = useQueryClient();
  const data = useChangeOrderData(projectId);
  const [outcome, setOutcome] = useState<'sent' | 'queued' | null>(null);
  const [failed, setFailed] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  if (!data.orgId) {
    return (
      <Screen title="Change order">
        <StateMessage message="Choose an organisation on the Home tab first." />
      </Screen>
    );
  }
  if (data.status === 'loading') {
    return (
      <Screen title="Change order">
        <StateMessage loading message="Loading change order" />
      </Screen>
    );
  }
  if (data.status === 'error') {
    return (
      <Screen title="Change order">
        <StateMessage
          tone="danger"
          message="Could not load this change order."
          onRetry={data.refetch}
        />
      </Screen>
    );
  }
  const c = data.rows.find((r) => r.id === variationId);
  if (!c) {
    return (
      <Screen title="Change order">
        <StateMessage message="This change order is not on the project any more." />
      </Screen>
    );
  }
  const orgId = data.orgId;
  const target = { orgId, projectId };
  const heading = { color: t.color.text, fontSize: t.font.size.lg, fontWeight: '600' as const };

  const run = async (move: Move, text = '') => {
    setFailed(false);
    const id = uuidv7();
    try {
      const result = await attempt(
        {
          id,
          projectId,
          kind: `changeOrder.${move}` as const,
          targetId: c.id,
          payload: { note: text },
        },
        () =>
          move === 'submit'
            ? submitChangeOrder(api, target, c.id)
            : move === 'withdraw'
              ? withdrawChangeOrder(api, target, c.id)
              : decideChangeOrder(api, target, c.id, move, text),
      );
      setOutcome(result);
      setRejecting(false);
      setNote('');
      await qc.invalidateQueries({ queryKey: ['change-orders', orgId, projectId] });
    } catch {
      setFailed(true);
    }
  };

  const open = c.status === 'draft' || c.status === 'submitted';
  const left = Number(c.amount) - Number(c.claimedToDate);
  return (
    <Screen title={`${labelOf(c)} ${c.title}`}>
      {data.offlineSince ? (
        <StateMessage message="No signal. This is the copy saved on this phone." />
      ) : null}
      <ListItem
        title={`${STATUS_TEXT[c.status]}. ${amountText(c.amount)} ex GST`}
        subtitle={`Time impact ${daysText(c.timeImpactDays)}`}
      />
      <ListItem title="Contract" subtitle={`${c.contractNumber}. ${c.contractTitle}`} />
      <ListItem
        title="Change event"
        subtitle={
          c.changeEventNumber
            ? `CE-${c.changeEventNumber} ${c.changeEventTitle ?? ''}`
            : 'Not linked to a change event'
        }
      />
      {c.description ? <ListItem title="Description" subtitle={c.description} /> : null}
      <ListItem
        title="Claimed so far"
        subtitle={
          c.status === 'approved'
            ? `${amountText(c.claimedToDate)} of ${amountText(c.amount)}. ${amountText(left.toFixed(2))} left to claim`
            : 'It can be claimed once it is approved.'
        }
      />
      {c.status === 'draft' ? (
        <Button label="Send for decision" onPress={() => void run('submit')} />
      ) : null}
      {c.status === 'submitted' && !rejecting ? (
        <>
          <Button label="Approve" onPress={() => void run('approve')} />
          <Button label="Reject" variant="secondary" onPress={() => setRejecting(true)} />
        </>
      ) : null}
      {rejecting ? (
        <>
          <TextField
            label="Reason for rejecting"
            value={note}
            onChangeText={setNote}
            error={noteError}
            multiline
          />
          <Button
            label="Confirm rejection"
            onPress={() => {
              if (!note.trim())
                return setNoteError('Give the reason for rejecting this change order.');
              setNoteError(null);
              void run('reject', note.trim());
            }}
          />
          <Button label="Cancel" variant="secondary" onPress={() => setRejecting(false)} />
        </>
      ) : null}
      {open && !rejecting ? (
        <Button label="Withdraw" variant="secondary" onPress={() => void run('withdraw')} />
      ) : null}
      {outcome === 'queued' ? (
        <StateMessage message="No signal. This is saved on this phone and will be sent when you are online." />
      ) : null}
      {outcome === 'sent' ? <StateMessage message="Done." /> : null}
      <PendingActions targetId={c.id} />
      {failed ? (
        <StateMessage
          tone="danger"
          message="The server did not accept that. You may not have permission, or it changed. Pull to refresh and try again."
        />
      ) : null}
      <Text accessibilityRole="header" style={heading}>
        Approval history
      </Text>
      {historyOf(c).map((h) => (
        <ListItem
          key={h.text + h.at}
          title={h.text}
          subtitle={`${new Date(h.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}${h.note ? `. ${h.note}` : ''}`}
        />
      ))}
    </Screen>
  );
}
