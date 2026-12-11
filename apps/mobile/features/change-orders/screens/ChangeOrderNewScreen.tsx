// Raise a draft change order. Works with no signal: it is saved on the phone with a key made now and sent when the
// connection returns, so a reply lost on the way cannot raise it twice. The contract list comes from the copy on the
// phone when offline.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { uuidv7 } from '@archova/domain';
import { Button, Screen, TextField, useTheme } from '@archova/ui-native';
import { api } from '../../../lib/api';
import { StateMessage, useAttempt } from '../../../shared';
import { createChangeOrder } from '../commands';
import { draftProblems } from '../format';
import { useChangeOrderData } from '../use-change-orders';

export function ChangeOrderNewScreen({ projectId }: { projectId: string }) {
  const t = useTheme();
  const router = useRouter();
  const attempt = useAttempt();
  const qc = useQueryClient();
  const data = useChangeOrderData(projectId);
  const [contractId, setContractId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [timeDays, setTimeDays] = useState('0');
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [queued, setQueued] = useState(false);

  if (!data.orgId) {
    return (
      <Screen title="New change order">
        <StateMessage message="Choose an organisation on the Home tab first." />
      </Screen>
    );
  }
  if (data.status === 'loading') {
    return (
      <Screen title="New change order">
        <StateMessage loading message="Loading contracts" />
      </Screen>
    );
  }
  if (data.status === 'error') {
    return (
      <Screen title="New change order">
        <StateMessage
          tone="danger"
          message="Could not load the contracts, and there is no saved copy on this phone yet. Check your connection."
          onRetry={data.refetch}
        />
      </Screen>
    );
  }
  const orgId = data.orgId;
  const contracts = data.contracts.filter((c) => c.status !== 'closed' && c.status !== 'cancelled');

  const save = async () => {
    const found = draftProblems({ contractId, title, description, amount, timeDays });
    setProblems(found);
    if (found.length > 0) return;
    setSaving(true);
    setFailed(false);
    const id = uuidv7();
    const body = {
      contractId,
      title: title.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
      amount: amount.trim(),
      timeImpactDays: Number(timeDays),
    };
    try {
      const result = await attempt(
        { id, projectId, kind: 'changeOrder.create', targetId: id, payload: body },
        () => createChangeOrder(api, { orgId, projectId }, id, body),
      );
      await qc.invalidateQueries({ queryKey: ['change-orders', orgId, projectId] });
      if (result === 'queued') setQueued(true);
      else router.back();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title="New change order">
      {data.offlineSince ? (
        <StateMessage message="No signal. You can still raise it: it is saved on this phone and sent when you are online." />
      ) : null}
      <Text style={{ color: t.color.text, fontSize: t.font.size.sm }}>Contract</Text>
      {contracts.length === 0 ? (
        <StateMessage message="No contracts to raise a change order on." />
      ) : null}
      <View style={{ gap: t.space[2] }}>
        {contracts.map((c) => (
          <Button
            key={c.id}
            label={`${c.number}. ${c.title}`}
            accessibilityLabel={`Contract ${c.number} ${c.title}`}
            variant={contractId === c.id ? 'primary' : 'secondary'}
            onPress={() => setContractId(c.id)}
          />
        ))}
      </View>
      <TextField label="Title" value={title} onChangeText={setTitle} />
      <TextField label="Description" value={description} onChangeText={setDescription} multiline />
      <TextField
        label="Cost (ex GST)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <TextField
        label="Time impact (days)"
        value={timeDays}
        onChangeText={setTimeDays}
        keyboardType="number-pad"
      />
      {problems.map((p) => (
        <StateMessage key={p} tone="danger" message={p} />
      ))}
      {failed ? (
        <StateMessage
          tone="danger"
          message="The server did not accept that. Check the details and your permission, then try again."
        />
      ) : null}
      {queued ? (
        <>
          <StateMessage message="No signal. Saved on this phone and will be sent when you are online." />
          <Button label="Back to change orders" onPress={() => router.back()} />
        </>
      ) : (
        <Button label="Save draft" loading={saving} onPress={() => void save()} />
      )}
      <Text style={{ color: t.color.textSecondary, fontSize: t.font.size.sm }}>
        It starts as a draft. Open it from the list to send it for a decision.
      </Text>
    </Screen>
  );
}
