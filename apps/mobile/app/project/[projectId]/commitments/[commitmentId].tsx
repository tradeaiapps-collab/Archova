import { useLocalSearchParams } from 'expo-router';
import { CommitmentScreen } from '../../../../features/commitments';

export default function CommitmentRoute() {
  const { projectId, commitmentId } = useLocalSearchParams<{
    projectId: string;
    commitmentId: string;
  }>();
  return <CommitmentScreen projectId={projectId} commitmentId={commitmentId} />;
}
