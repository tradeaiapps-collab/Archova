import { useLocalSearchParams } from 'expo-router';
import { ChangeOrdersScreen } from '../../../../features/change-orders';

export default function ChangeOrdersRoute() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <ChangeOrdersScreen projectId={projectId} />;
}
