// The commitments register on the phone: subcontracts and purchase orders waiting for a decision first, then the rest.
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Text } from 'react-native';
import { mobileRoutes } from '@archova/routes';
import { ListItem, Screen, useTheme } from '@archova/ui-native';
import { api } from '../../../lib/api';
import { StateMessage, useCurrentOrg } from '../../../shared';
import { listCommitments } from '../commands';
import { canDecide, commitmentSubtitle } from '../format';

export function CommitmentsScreen({ projectId }: { projectId: string }) {
  const t = useTheme();
  const router = useRouter();
  const { orgId } = useCurrentOrg();
  const target = orgId ? { orgId, projectId } : null;
  const list = useQuery({
    queryKey: ['commitments', orgId, projectId, 'list'],
    queryFn: () => listCommitments(api, target!),
    enabled: target !== null,
  });

  if (!orgId) {
    return (
      <Screen title="Commitments">
        <StateMessage message="Choose an organisation on the Home tab first." />
      </Screen>
    );
  }
  if (list.isPending) {
    return (
      <Screen title="Commitments">
        <StateMessage loading message="Loading commitments" />
      </Screen>
    );
  }
  if (list.isError) {
    return (
      <Screen title="Commitments">
        <StateMessage
          tone="danger"
          message="Could not load commitments. You may not have access, or you are offline."
          onRetry={() => void list.refetch()}
        />
      </Screen>
    );
  }
  const waiting = list.data.filter((c) => canDecide(c.status));
  const rest = list.data.filter((c) => !canDecide(c.status));
  const heading = { color: t.color.text, fontSize: t.font.size.lg, fontWeight: '600' as const };
  const row = (c: (typeof list.data)[number]) => (
    <ListItem
      key={c.id}
      title={c.title}
      subtitle={commitmentSubtitle(c)}
      onPress={() => router.push(mobileRoutes.commitment(projectId, c.id))}
    />
  );
  return (
    <Screen title="Commitments">
      {list.data.length === 0 ? (
        <StateMessage message="No commitments on this project yet." />
      ) : null}
      {waiting.length > 0 ? (
        <>
          <Text accessibilityRole="header" style={heading}>
            Waiting for a decision
          </Text>
          {waiting.map(row)}
        </>
      ) : null}
      {rest.length > 0 ? (
        <>
          <Text accessibilityRole="header" style={heading}>
            All commitments
          </Text>
          {rest.map(row)}
        </>
      ) : null}
    </Screen>
  );
}
