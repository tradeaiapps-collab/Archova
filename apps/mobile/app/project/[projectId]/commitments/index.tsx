import { useLocalSearchParams } from 'expo-router';
import { CommitmentsScreen } from '../../../../features/commitments';

export default function CommitmentsRoute() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <CommitmentsScreen projectId={projectId} />;
}
