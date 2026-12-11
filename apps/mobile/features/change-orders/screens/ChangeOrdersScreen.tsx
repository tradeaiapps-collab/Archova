// The project's change orders on the phone: cost and time impact at the top, a filter, and every change order with its
// status. Reads from the server, or from the copy on the phone with no signal; new ones raised with no signal show
// as waiting to send.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { mobileRoutes } from '@archova/routes';
import { Button, ListItem, Screen, TextField, useTheme } from '@archova/ui-native';
import { StateMessage, useDeviceData, useLocalQuery } from '../../../shared';
import { ACTION_TEXT } from '../../../lib/actions/attempt';
import {
  FILTERS,
  amountText,
  daysText,
  filterRows,
  labelOf,
  moneyText,
  rowSubtitle,
  summarise,
} from '../format';
import { useChangeOrderData } from '../use-change-orders';

export function ChangeOrdersScreen({ projectId }: { projectId: string }) {
  const t = useTheme();
  const router = useRouter();
  const data = useChangeOrderData(projectId);
  const device = useDeviceData();
  const queue = device.status === 'ready' ? device.data.actions : null;
  const waiting = useLocalQuery(queue ? () => queue.list(projectId) : null, [queue, projectId]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [search, setSearch] = useState('');

  if (!data.orgId) {
    return (
      <Screen title="Change orders">
        <StateMessage message="Choose an organisation on the Home tab first." />
      </Screen>
    );
  }
  if (data.status === 'loading') {
    return (
      <Screen title="Change orders">
        <StateMessage loading message="Loading change orders" />
      </Screen>
    );
  }
  if (data.status === 'error') {
    return (
      <Screen title="Change orders">
        <StateMessage
          tone="danger"
          message="Could not load change orders, and there is no saved copy on this phone yet. Check your connection."
          onRetry={data.refetch}
        />
      </Screen>
    );
  }
  const heading = { color: t.color.text, fontSize: t.font.size.lg, fontWeight: '600' as const };
  const sum = summarise(data.rows);
  const rows = filterRows(data.rows, filter, search);
  const pendingNew = (waiting.value ?? []).filter(
    (a) => a.kind === 'changeOrder.create' && a.state === 'pending',
  );
  return (
    <Screen title="Change orders">
      {data.offlineSince ? (
        <StateMessage
          message={`No signal. Showing the copy saved on this phone at ${new Date(data.offlineSince).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.`}
          onRetry={data.refetch}
        />
      ) : null}
      <Button
        label="New change order"
        onPress={() => router.push(mobileRoutes.changeOrderNew(projectId))}
      />
      <View style={{ gap: t.space[2] }}>
        <ListItem
          title={`Approved ${moneyText(sum.approvedCents)}`}
          subtitle={`${daysText(sum.approvedDays)}. ${moneyText(sum.claimedCents)} claimed so far`}
        />
        <ListItem
          title={`Awaiting decision ${moneyText(sum.pendingCents)}`}
          subtitle={`${sum.pendingCount} change order${sum.pendingCount === 1 ? '' : 's'}, ${daysText(sum.pendingDays)}`}
        />
      </View>
      {pendingNew.map((a) => (
        <ListItem
          key={a.id}
          title={`${String(a.payload.title ?? ACTION_TEXT[a.kind])}`}
          subtitle={`Saved on this phone, will send when online. ${amountText(String(a.payload.amount ?? '0'))}`}
        />
      ))}
      <TextField
        label="Search"
        value={search}
        onChangeText={setSearch}
        placeholder="Title, number or contract"
        autoCapitalize="none"
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
        {FILTERS.map((f) => (
          <Button
            key={f.id}
            label={f.label}
            accessibilityLabel={`Show ${f.label}`}
            variant={filter === f.id ? 'primary' : 'secondary'}
            onPress={() => setFilter(f.id)}
          />
        ))}
      </View>
      <Text accessibilityRole="header" style={heading}>
        {FILTERS.find((f) => f.id === filter)?.label ?? 'All'} ({rows.length})
      </Text>
      {data.rows.length === 0 ? (
        <StateMessage message="No change orders yet. Raise one when the scope, price or time of a contract changes." />
      ) : rows.length === 0 ? (
        <StateMessage message="No change orders match." />
      ) : null}
      {rows.map((c) => (
        <ListItem
          key={c.id}
          title={`${labelOf(c)} ${c.title}`}
          subtitle={rowSubtitle(c)}
          onPress={() => router.push(mobileRoutes.changeOrder(projectId, c.id))}
        />
      ))}
    </Screen>
  );
}
