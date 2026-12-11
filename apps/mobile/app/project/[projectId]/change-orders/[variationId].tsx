import { useLocalSearchParams } from 'expo-router';
import { ChangeOrderScreen } from '../../../../features/change-orders';

export default function ChangeOrderRoute() {
  const { projectId, variationId } = useLocalSearchParams<{
    projectId: string;
    variationId: string;
  }>();
  return <ChangeOrderScreen projectId={projectId} variationId={variationId} />;
}
