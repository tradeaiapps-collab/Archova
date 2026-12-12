// The card library on the phone: search and filter the catalogue, tick the cards wanted on this project's dashboard
// and save. The choice is the person's own on this project. Saving works with no signal: it is kept on the phone and
// sent when the connection returns, and the screen says so.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Button, ListItem, Screen, TextField, useTheme } from '@archova/ui-native';
import { api } from '../../../lib/api';
import { PendingActions, StateMessage, useAttempt } from '../../../shared';
import { saveProjectCards } from '../commands';
import {
  DEFAULT_CARD_IDS,
  TOPICS,
  filterCards,
  previewOf,
  resolveSelection,
  toggle,
  type CardTopic,
} from '../catalog';
import { useProjectCardsData } from '../use-project-cards';

export function ProjectCardsScreen({ projectId }: { projectId: string }) {
  const t = useTheme();
  const attempt = useAttempt();
  const qc = useQueryClient();
  const data = useProjectCardsData(projectId);
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<CardTopic | 'all'>('all');
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [outcome, setOutcome] = useState<'sent' | 'queued' | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const saved = data.status === 'ready' ? resolveSelection(data.cardIds) : null;
  // Start from what is saved; the person's ticks replace it as soon as they make one.
  const current = ticked ?? saved ?? [];

  if (!data.orgId) {
    return (
      <Screen title="Card library">
        <StateMessage message="Choose an organisation on the Home tab first." />
      </Screen>
    );
  }
  if (data.status === 'loading') {
    return (
      <Screen title="Card library">
        <StateMessage loading message="Loading the card library" />
      </Screen>
    );
  }
  if (data.status === 'error') {
    return (
      <Screen title="Card library">
        <StateMessage
          tone="danger"
          message="Could not load your cards, and there is no saved copy on this phone yet. Check your connection."
          onRetry={data.refetch}
        />
      </Screen>
    );
  }

  const orgId = data.orgId;
  const shown = filterCards(query, topic);
  const changed =
    ticked !== null &&
    saved !== null &&
    (ticked.length !== saved.length || ticked.some((id) => !saved.includes(id)));
  const heading = { color: t.color.text, fontSize: t.font.size.lg, fontWeight: '600' as const };

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      const ids = [...current];
      const result = await attempt(
        {
          projectId,
          kind: 'dashboardCards.save',
          targetId: projectId,
          payload: { cardIds: ids },
        },
        () => saveProjectCards(api, { orgId, projectId }, ids),
      );
      setOutcome(result);
      if (result === 'sent')
        await qc.invalidateQueries({ queryKey: ['project-cards', orgId, projectId] });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title="Card library">
      {data.offlineSince ? (
        <StateMessage
          message={`No signal. Showing the copy saved on this phone at ${new Date(data.offlineSince).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.`}
          onRetry={data.refetch}
        />
      ) : null}
      <Text style={{ color: t.color.textSecondary, fontSize: t.font.size.md }}>
        Tick the cards you want on this project’s dashboard. Your choice is saved for you on this
        project only.
      </Text>
      <TextField
        label="Search cards"
        value={query}
        onChangeText={setQuery}
        placeholder="Title, description or topic"
        autoCapitalize="none"
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
        {[{ id: 'all' as const, label: 'All topics' }, ...TOPICS].map((f) => (
          <Button
            key={f.id}
            label={f.label}
            accessibilityLabel={`Show ${f.label}`}
            variant={topic === f.id ? 'primary' : 'secondary'}
            onPress={() => setTopic(f.id)}
          />
        ))}
      </View>
      <Text accessibilityRole="header" style={heading}>
        {topic === 'all' ? 'All topics' : (TOPICS.find((x) => x.id === topic)?.label ?? '')} (
        {shown.length}) · {current.length} on your dashboard
      </Text>
      {shown.length === 0 ? (
        <StateMessage message="No cards match. Try another word or All topics." />
      ) : null}
      {shown.map((c) => {
        const on = current.includes(c.id);
        const live = previewOf(c.id, data.project);
        const topicLabel = TOPICS.find((x) => x.id === c.topic)?.label ?? '';
        return (
          <ListItem
            key={c.id}
            title={`${on ? '✓ ' : ''}${c.title}`}
            subtitle={`${topicLabel === c.title ? '' : `${topicLabel}: `}${c.description}${live ? `\n${live}` : ''}`}
            accessibilityLabel={`${c.title}, ${on ? 'on your dashboard' : 'not on your dashboard'}. Double tap to ${on ? 'remove' : 'add'}.`}
            onPress={() => setTicked(toggle(current, c.id))}
          />
        );
      })}
      {failed ? (
        <StateMessage
          tone="danger"
          message="The server did not accept your choice. Check you can manage cards on this project."
        />
      ) : null}
      {outcome === 'queued' ? (
        <StateMessage message="Saved on this phone. It will be sent when you are back online." />
      ) : null}
      {outcome === 'sent' && !changed ? <StateMessage message="Your cards are saved." /> : null}
      <Button
        label={`Save ${current.length} ${current.length === 1 ? 'card' : 'cards'}`}
        disabled={!changed || saving}
        onPress={() => void save()}
      />
      <Button
        label="Use the default cards"
        variant="secondary"
        onPress={() => setTicked([...DEFAULT_CARD_IDS])}
      />
      <PendingActions targetId={projectId} />
    </Screen>
  );
}
