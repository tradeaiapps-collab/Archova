import { useLocalSearchParams } from 'expo-router';
import { ProjectCardsScreen } from '../../../../features/project-cards';

export default function ProjectCardsRoute() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <ProjectCardsScreen projectId={projectId} />;
}
