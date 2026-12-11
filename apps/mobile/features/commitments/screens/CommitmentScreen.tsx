// One commitment with its lines. A submitted one can be approved or rejected; offline the decision is kept on the
// phone and sent later, and the server's answer (for example over budget) is shown if it refuses.
import { useState } from 'react';
import { Text } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ListItem, Screen, TextField, useTheme } from '@archova/ui-native';
import { api } from '../../../lib/api';
import { attemptOrQueue } from '../../../lib/actions/attempt';
import { PendingActions, StateMessage, useCurrentOrg, useDeviceData } from '../../../shared';
import { approveCommitment, getCommitment, rejectCommitment } from '../commands';
import { KIND_TEXT, STATUS_TEXT, canDecide, moneyText } from '../format';

export function CommitmentScreen({
  projectId,
  commitmentId,
}: {
  projectId: string;
  commitmentId: string;
}) {
  const t = useTheme();
  const qc = useQueryClient();
  const { orgId } = useCurrentOrg();
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const device = useDeviceData();
  const queue = device.status === 'ready' ? device.data.actions : null;
  const wake = () => device.status === 'ready' && device.data.requestSync('connectivity');
  const target = orgId ? { orgId, projectId } : null;
  const detail = useQuery({
    queryKey: ['commitments', orgId, projectId, 'detail', commitmentId],
    queryFn: () => getCommitment(api, target!, commitmentId),
    enabled: target !== null,
  });
  const done = () => {
    setRejecting(false);
    setNote('');
    void qc.invalidateQueries({ queryKey: ['commitments', orgId, projectId] });
  };
  const approve = useMutation({
    mutationFn: () =>
      attemptOrQueue(
        queue,
        {
          projectId,
          kind: 'commitment.approve',
          targetId: commitmentId,
          payload: { note: note.trim() },
        },
        () => approveCommitment(api, target!, commitmentId, note),
        wake,
      ),
    onSuccess: done,
  });
  const reject = useMutation({
    mutationFn: () =>
      attemptOrQueue(
        queue,
        {
          projectId,
          kind: 'commitment.reject',
          targetId: commitmentId,
          payload: { note: note.trim() },
        },
        () => rejectCommitment(api, target!, commitmentId, note),
        wake,
      ),
    onSuccess: done,
  });
  const queued = approve.data === 'queued' || reject.data === 'queued';

  if (!orgId) {
    return (
      <Screen title="Commitment">
        <StateMessage message="Choose an organisation on the Home tab first." />
      </Screen>
    );
  }
  if (detail.isPending) {
    return (
      <Screen title="Commitment">
        <StateMessage loading message="Loading commitment" />
      </Screen>
    );
  }
  if (detail.isError) {
    return (
      <Screen title="Commitment">
        <StateMessage
          tone="danger"
          message="Could not load this commitment."
          onRetry={() => void detail.refetch()}
        />
      </Screen>
    );
  }
  const { commitment: c, lines } = detail.data;
  const heading = { color: t.color.text, fontSize: t.font.size.lg, fontWeight: '600' as const };
  return (
    <Screen title={c.title}>
      <ListItem
        title={`C-${String(c.number).padStart(3, '0')}, ${STATUS_TEXT[c.status] ?? c.status}`}
        subtitle={`${KIND_TEXT[c.kind] ?? c.kind}. Total ${moneyText(c.total)} ex GST`}
      />
      {c.overBudgetOverride ? (
        <StateMessage tone="danger" message="Approved over budget with an override." />
      ) : null}
      {c.decisionNote ? <ListItem title="Decision note" subtitle={c.decisionNote} /> : null}
      <Text accessibilityRole="header" style={heading}>
        Lines
      </Text>
      {lines.length === 0 ? <StateMessage message="No lines." /> : null}
      {lines.map((l, i) => (
        <ListItem
          key={`${l.budgetLineId}-${i}`}
          title={l.description}
          subtitle={moneyText(l.amount)}
        />
      ))}
      {canDecide(c.status) ? (
        <>
          <TextField
            label={rejecting ? 'Reason for rejecting (required)' : 'Note (optional)'}
            value={note}
            onChangeText={setNote}
            multiline
          />
          {rejecting ? (
            <>
              <Button
                label="Reject commitment"
                loading={reject.isPending}
                disabled={note.trim().length === 0}
                onPress={() => reject.mutate()}
              />
              <Button label="Cancel" variant="secondary" onPress={() => setRejecting(false)} />
            </>
          ) : (
            <>
              <Button
                label="Approve"
                loading={approve.isPending}
                onPress={() => approve.mutate()}
              />
              <Button label="Reject" variant="secondary" onPress={() => setRejecting(true)} />
            </>
          )}
        </>
      ) : null}
      {queued ? (
        <StateMessage message="No signal. This is saved on this phone and will be sent when you are online." />
      ) : null}
      <PendingActions targetId={c.id} />
      {approve.isError || reject.isError ? (
        <StateMessage
          tone="danger"
          message="Could not save the decision. You may not have permission, it may be over budget, or it changed. Try again."
        />
      ) : null}
    </Screen>
  );
}
