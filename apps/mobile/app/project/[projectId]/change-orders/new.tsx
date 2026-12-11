import { useLocalSearchParams } from 'expo-router';
import { ChangeOrderNewScreen } from '../../../../features/change-orders';

export default function ChangeOrderNewRoute() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <ChangeOrderNewScreen projectId={projectId} />;
}
