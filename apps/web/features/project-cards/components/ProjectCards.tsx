'use client';

import { useMemo, useState } from 'react';
import { localDateOf } from '@archova/time';
import { Button, Card, Checkbox, Dialog, EmptyState, Select, TextField } from '@archova/ui';
import { Plus } from '@archova/ui/icons';
import { ErrorAlert } from '@/shared/layout/ErrorAlert';
import {
  CARD_BY_ID,
  TOPICS,
  filterCards,
  resolveSelection,
  toggle,
  type CardDef,
  type CardInputs,
  type CardTopic,
} from '../lib/catalog';
import { useCardInputs, useSaveCards, useSavedCards } from '../hooks/useProjectCards';
import { CardBody } from './CardBody';

const ALL_IDS = new Set(['rfis_trend', 'defects_trend', 'change_orders_cost']);

function viewOf(def: CardDef, inputs: CardInputs | null, pending: ReadonlySet<string>) {
  if (!inputs || pending.has(def.id)) return null;
  return def.derive(inputs);
}

/** "Dashboard cards" on the project home: the cards this person chose, each with live data, and the library button. */
export function ProjectCardsSection({
  projectId,
  timeZone,
}: {
  projectId: string;
  timeZone: string;
}) {
  const [open, setOpen] = useState(false);
  const saved = useSavedCards(projectId);
  const save = useSaveCards(projectId);
  const selected = useMemo(() => resolveSelection(saved.data), [saved.data]);
  // The library previews every card, so it needs every list; the page itself needs only the selected cards' lists.
  const needed = useMemo(
    () => (open ? ALL_IDS : new Set(selected.filter((id) => ALL_IDS.has(id)))),
    [open, selected],
  );
  const today = useMemo(() => localDateOf(new Date(), timeZone), [timeZone]);
  const { inputs, summary, pending } = useCardInputs(projectId, timeZone, today, needed);

  const library = (
    <Button variant="secondary" onClick={() => setOpen(true)}>
      <Plus size={20} aria-hidden="true" /> Card library
    </Button>
  );

  return (
    <>
      <Card title="Dashboard cards" actions={library} className="pcards">
        <ErrorAlert error={saved.error} title="We couldn't load your saved cards" />
        <ErrorAlert error={save.error} title="We couldn't save your cards" />
        {summary.isError ? (
          <ErrorAlert error={summary.error} title="We couldn't load the project figures" />
        ) : saved.isPending ? (
          <CardBody view={null} />
        ) : selected.length === 0 ? (
          <EmptyState
            title="No cards on your dashboard"
            description="Open the card library to add cards for issues, RFIs, submittals, quality, schedule, cost, safety and risks."
            action={library}
          />
        ) : (
          <ul className="pcards__grid">
            {selected.map((id) => {
              const def = CARD_BY_ID.get(id);
              if (!def) return null;
              return (
                <li key={id} className={def.wide ? 'pcard pcard--wide' : 'pcard'}>
                  <div className="pcard__head">
                    <h3 className="pcard__title">{def.title}</h3>
                    <Button
                      variant="tertiary"
                      size="sm"
                      disabled={save.isPending}
                      aria-label={`Remove ${def.title}`}
                      onClick={() => save.mutate(selected.filter((x) => x !== id))}
                    >
                      Remove
                    </Button>
                  </div>
                  <CardBody view={viewOf(def, inputs, pending)} loading={summary.isPending} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {open ? (
        <CardLibraryDialog
          selected={selected}
          inputs={inputs}
          pending={pending}
          saving={save.isPending}
          error={save.error}
          onClose={() => setOpen(false)}
          onSave={(ids) => save.mutate(ids, { onSuccess: () => setOpen(false) })}
        />
      ) : null}
    </>
  );
}

/** The gallery: search, topic filter, one tile per card with a live preview and a tick to add or remove it. */
export function CardLibraryDialog({
  selected,
  inputs,
  pending,
  saving,
  error,
  onClose,
  onSave,
}: {
  selected: string[];
  inputs: CardInputs | null;
  pending: ReadonlySet<string>;
  saving: boolean;
  error: unknown;
  onClose: () => void;
  onSave: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<CardTopic | 'all'>('all');
  const [ticked, setTicked] = useState<string[]>(selected);
  const shown = filterCards(query, topic);
  const changed = ticked.length !== selected.length || ticked.some((id) => !selected.includes(id));

  return (
    <Dialog
      open
      size="wide"
      onClose={onClose}
      title="Card library"
      description="Tick the cards you want on this project’s dashboard. Each preview shows this project’s live figures. Your choice is saved for you on this project only."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} disabled={!changed} onClick={() => onSave(ticked)}>
            Save {ticked.length} {ticked.length === 1 ? 'card' : 'cards'}
          </Button>
        </>
      }
    >
      <div className="pcards__filters">
        <TextField
          label="Search cards"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          label="Topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value as CardTopic | 'all')}
          options={[
            { value: 'all', label: 'All topics' },
            ...TOPICS.map((t) => ({ value: t.id, label: t.label })),
          ]}
        />
      </div>
      <ErrorAlert error={error} title="We couldn't save your cards" />
      {shown.length === 0 ? (
        <EmptyState title="No cards match" description="Try another word or choose All topics." />
      ) : (
        <ul className="pcards__library" aria-label="Available cards">
          {shown.map((def) => (
            <li key={def.id} className={def.wide ? 'pcard pcard--wide' : 'pcard'}>
              <Checkbox
                label={def.title}
                hint={`${TOPICS.find((t) => t.id === def.topic)?.label}: ${def.description}`}
                checked={ticked.includes(def.id)}
                onChange={() => setTicked((cur) => toggle(cur, def.id))}
              />
              <div className="pcard__preview">
                <CardBody view={viewOf(def, inputs, pending)} loading={inputs === null} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
