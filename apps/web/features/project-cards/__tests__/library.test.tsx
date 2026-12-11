// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CardLibraryDialog } from '../components/ProjectCards';
import { CardBody } from '../components/CardBody';

const setup = (selected = ['rfis_open']) => {
  const onSave = vi.fn();
  render(
    <CardLibraryDialog
      selected={selected}
      inputs={null}
      pending={new Set()}
      saving={false}
      error={null}
      onClose={() => {}}
      onSave={onSave}
    />,
  );
  return onSave;
};

describe('CardLibraryDialog', () => {
  it('searches, filters by topic, and saves only the ticked cards', async () => {
    const user = userEvent.setup();
    const onSave = setup();
    const dlg = screen.getByRole('dialog', { hidden: true });
    const save = within(dlg).getByRole('button', { name: /^Save 1 card$/ });
    expect((save as HTMLButtonElement).disabled).toBe(true); // nothing changed yet

    await user.type(within(dlg).getByLabelText('Search cards'), 'budget');
    expect(within(dlg).getAllByRole('checkbox')).toHaveLength(2);
    await user.click(within(dlg).getByRole('checkbox', { name: /Budget and forecast/ }));
    await user.click(within(dlg).getByRole('button', { name: /^Save 2 cards$/ }));
    expect(onSave).toHaveBeenCalledWith(['rfis_open', 'budget_summary']);
  });

  it('untick removes a card and the topic filter narrows the list', async () => {
    const user = userEvent.setup();
    const onSave = setup(['rfis_open', 'days_since_injury']);
    const dlg = screen.getByRole('dialog', { hidden: true });
    await user.selectOptions(within(dlg).getByLabelText('Topic'), 'safety');
    expect(within(dlg).getAllByRole('checkbox')).toHaveLength(3);
    await user.click(within(dlg).getByRole('checkbox', { name: /Days since last injury/ }));
    await user.click(within(dlg).getByRole('button', { name: /^Save 1 card$/ }));
    expect(onSave).toHaveBeenCalledWith(['rfis_open']);
  });

  it('shows an empty state when nothing matches', async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByLabelText('Search cards'), 'zzzz');
    expect(screen.getByText('No cards match')).toBeTruthy();
  });
});

describe('CardBody', () => {
  it('shows a loading state, an unavailable message and numbers as text', () => {
    const { rerender } = render(<CardBody view={null} />);
    expect(screen.getByRole('status').textContent).toContain('Loading card');
    rerender(
      <CardBody view={{ kind: 'unavailable', message: 'You cannot read RFIs on this project.' }} />,
    );
    expect(screen.getByText(/cannot read RFIs/)).toBeTruthy();
    rerender(
      <CardBody
        view={{ kind: 'bars', caption: 'cap', bars: [{ label: 'Late', value: 4, tone: 'danger' }] }}
      />,
    );
    expect(screen.getByText('4')).toBeTruthy();
  });
});
