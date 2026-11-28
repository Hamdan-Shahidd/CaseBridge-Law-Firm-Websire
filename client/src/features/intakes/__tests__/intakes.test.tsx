import type { ConflictHit, Enquiry, Intake } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const id = 'f'.repeat(24);
const sourceId = 'c'.repeat(24);

const enquiry: Enquiry = {
  id: sourceId,
  type: 'property',
  name: 'Sana Tariq',
  email: 'sana@example.test',
  phone: null,
  message: 'A question about a boundary wall.',
  source: 'form',
  status: 'new',
  createdAt: '2026-11-20T10:00:00.000Z',
};

const draft: Intake = {
  id,
  source: { type: 'enquiry', id: sourceId },
  client: {
    kind: 'person',
    name: 'Sana Tariq',
    aliases: [],
    email: 'sana@example.test',
    phone: null,
  },
  opposingParties: [{ name: 'Mohd. Aslam', aliases: [] }],
  caseType: 'property',
  facts: 'A boundary wall.',
  status: 'draft',
  conflictCheckedAt: null,
  hits: [],
  decision: null,
  decisionNote: '',
  decidedByName: null,
  decidedAt: null,
  case: null,
  createdByName: 'Test staff',
  createdAt: '2026-11-27T05:00:00.000Z',
};

const warning: ConflictHit = {
  subject: { role: 'opposing', name: 'Mohd. Aslam' },
  match: {
    name: 'Muhammad Aslam',
    role: 'client',
    source: 'client',
    caseNumbers: ['2026-0001'],
    contacts: ['Zara Advocate'],
  },
  strength: 'exact',
  severity: 'warning',
  reasons: [{ code: 'spelling', pairs: [['mohd', 'muhammad']] }],
};

const checked: Intake = {
  ...draft,
  status: 'checked',
  conflictCheckedAt: '2026-11-27T06:00:00.000Z',
  hits: [warning],
};

const cleared: Intake = {
  ...checked,
  status: 'cleared',
  decision: 'no_conflict',
  decidedByName: 'Test lawyer',
  decidedAt: '2026-11-27T07:00:00.000Z',
};

const one = (intake: Intake, status = 200) => HttpResponse.json({ data: { intake } }, { status });
const shows = (intake: Intake) => http.get(`*/api/v1/intakes/${id}`, () => one(intake));
const lawyers = http.get('*/api/v1/intakes/lawyers', () =>
  HttpResponse.json({ data: { lawyers: [{ id: 'e'.repeat(24), name: 'Zara Advocate' }] } }),
);
const openButton = () => screen.getByRole('button', { name: 'Open case and invite the client' });
const path = `/app/intakes/${id}`;

describe('starting an intake', () => {
  it('starts from an enquiry in the inbox, filled in from it', async () => {
    let sent: unknown;
    server.use(
      http.get('*/api/v1/enquiries', () => page([enquiry])),
      http.get(`*/api/v1/enquiries/${sourceId}`, () => HttpResponse.json({ data: { enquiry } })),
      http.post('*/api/v1/intakes', async ({ request }) => {
        sent = await request.json();
        return one(draft, 201);
      }),
      shows(draft),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/app/enquiries', { user: makeUser('staff') });

    await user.click(await screen.findByRole('button', { name: /Open enquiry/ }));
    await user.click(await screen.findByRole('link', { name: 'Start intake' }));

    expect(await screen.findByLabelText('Client name')).toHaveValue('Sana Tariq');
    expect(screen.getByLabelText('Case type')).toHaveValue('property');
    expect(screen.getByLabelText('Short facts (optional)')).toHaveValue(enquiry.message);
    await user.type(screen.getByLabelText('Name of opposing party 1'), 'Mohd. Aslam');
    await user.type(
      screen.getByLabelText('Other spellings for opposing party 1 (optional)'),
      'محمد اسلم{Enter}M Aslam',
    );
    await user.click(screen.getByRole('button', { name: 'Create intake' }));

    expect(await screen.findByRole('heading', { name: 'Conflict check' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(path);
    expect(sent).toEqual({
      source: { type: 'enquiry', id: sourceId },
      client: {
        kind: 'person',
        name: 'Sana Tariq',
        aliases: [],
        email: 'sana@example.test',
        phone: null,
      },
      opposingParties: [{ name: 'Mohd. Aslam', aliases: ['محمد اسلم', 'M Aslam'] }],
      caseType: 'property',
      facts: enquiry.message,
    });
  });

  it('explains where to start when no source is given', async () => {
    renderApp('/app/intakes/new', { user: makeUser('staff') });

    expect(
      await screen.findByText('Start an intake from a consultation or an enquiry.'),
    ).toBeInTheDocument();
  });
});

describe('the conflict check', () => {
  it('shows each hit with why it matched, and keeps the case closed', async () => {
    server.use(
      shows(draft),
      http.post(`*/api/v1/intakes/${id}/conflict-check`, () => one(checked)),
    );
    renderApp(path, { user: makeUser('staff') });

    expect(await screen.findByRole('button', { name: /Open case/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Run conflict check' }));

    expect(await screen.findByText('1 possible conflict found.')).toBeInTheDocument();
    const results = screen.getByRole('list', { name: 'Matching names' });
    expect(within(results).getByText('Muhammad Aslam')).toBeInTheDocument();
    expect(within(results).getByText('Existing client')).toBeInTheDocument();
    expect(
      within(results).getByText('Treated as the same spelling: mohd = muhammad.'),
    ).toBeInTheDocument();
    expect(within(results).getByText(/2026-0001/)).toHaveTextContent('Ask: Zara Advocate');
    expect(screen.getByText('Waiting for a Lawyer to decide.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'No conflict' })).not.toBeInTheDocument();
    expect(openButton()).toBeDisabled();
    expect(screen.getByText(/A Lawyer must mark the conflict check/)).toBeInTheDocument();
  });

  it('says when nothing matched', async () => {
    server.use(shows({ ...checked, hits: [] }));
    renderApp(path, { user: makeUser('staff') });

    expect(await screen.findByText('No similar name was found.')).toBeInTheDocument();
  });

  it('waits for changes to be saved', async () => {
    server.use(shows(checked));
    renderApp(path, { user: makeUser('lawyer') });

    await userEvent.type(await screen.findByLabelText('Client name'), ' Khan');

    expect(screen.getByRole('button', { name: 'Run the check again' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'No conflict' })).toBeDisabled();
  });
});

describe('the Lawyer’s decision', () => {
  it('asks again before clearing a possible conflict', async () => {
    let sent: unknown;
    server.use(
      shows(checked),
      lawyers,
      http.patch(`*/api/v1/intakes/${id}/decision`, async ({ request }) => {
        sent = await request.json();
        return one(cleared);
      }),
    );
    renderApp(path, { user: makeUser('lawyer') });

    await userEvent.type(
      await screen.findByLabelText('Note on the decision (optional)'),
      'A different person.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'No conflict' }));
    expect(sent).toBeUndefined();
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'No conflict' }),
    );

    expect(await screen.findByText(/Marked “No conflict” by Test lawyer/)).toBeInTheDocument();
    expect(sent).toEqual({
      decision: 'no_conflict',
      note: 'A different person.',
      checkedAt: checked.conflictCheckedAt,
    });
    expect(await screen.findByLabelText('Case title')).toBeInTheDocument();
  });

  it('blocks the case when a conflict is found', async () => {
    server.use(
      shows(checked),
      http.patch(`*/api/v1/intakes/${id}/decision`, () =>
        one({ ...cleared, status: 'conflict', decision: 'conflict_found' }),
      ),
    );
    renderApp(path, { user: makeUser('lawyer') });

    await userEvent.click(await screen.findByRole('button', { name: 'Conflict found' }));

    expect(
      await screen.findByText('A Lawyer found a conflict, so a case cannot be opened.'),
    ).toBeInTheDocument();
    expect(openButton()).toBeDisabled();
  });
});

describe('opening the case', () => {
  const fillAndOpen = async () => {
    await userEvent.type(await screen.findByLabelText('Case title'), 'Boundary dispute');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Zara Advocate' }));
    await userEvent.click(openButton());
  };

  it('creates the case and says the invite was sent', async () => {
    let sent: unknown;
    server.use(
      shows(cleared),
      lawyers,
      http.post(`*/api/v1/intakes/${id}/open-case`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          {
            data: {
              intake: {
                ...cleared,
                status: 'opened',
                case: { id, caseNumber: '2026-0002', title: 'Boundary dispute' },
              },
              invite: 'sent',
            },
          },
          { status: 201 },
        );
      }),
    );
    renderApp(path, { user: makeUser('staff') });

    await fillAndOpen();

    expect(await screen.findByText(/Case 2026-0002 is open/)).toBeInTheDocument();
    expect(screen.getByText(/A portal invite was sent to/)).toHaveTextContent('sana@example.test');
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(sent).toEqual({ title: 'Boundary dispute', court: null, lawyerIds: ['e'.repeat(24)] });
  });

  it('shows the check again when a new conflict has appeared', async () => {
    let refused = false;
    server.use(
      http.get(`*/api/v1/intakes/${id}`, () => one(refused ? checked : cleared)),
      lawyers,
      http.post(`*/api/v1/intakes/${id}/open-case`, () => {
        refused = true;
        return HttpResponse.json(
          { error: { code: 'NEW_CONFLICT_HITS', message: 'x' } },
          { status: 409 },
        );
      }),
    );
    renderApp(path, { user: makeUser('staff') });

    await fillAndOpen();

    expect(await screen.findByText(/New possible conflicts appeared/)).toBeInTheDocument();
    expect(await screen.findByText('Waiting for a Lawyer to decide.')).toBeInTheDocument();
  });

  it('asks for an email before inviting', async () => {
    server.use(shows({ ...cleared, client: { ...cleared.client, email: null } }));
    renderApp(path, { user: makeUser('staff') });

    expect(await screen.findByText(/Add the client’s email address above/)).toBeInTheDocument();
    expect(openButton()).toBeDisabled();
  });
});

describe('intake pages', () => {
  it('lists intakes with their state', async () => {
    server.use(
      http.get('*/api/v1/intakes', () =>
        page([
          {
            id,
            clientName: 'Sana Tariq',
            caseType: 'property',
            status: 'checked',
            createdByName: 'Test staff',
            createdAt: draft.createdAt,
          },
        ]),
      ),
    );
    renderApp('/app/intakes', { user: makeUser('lawyer') });

    expect(await screen.findByRole('link', { name: 'Sana Tariq' })).toHaveAttribute('href', path);
    expect(screen.getByRole('cell', { name: 'Waiting for a Lawyer' })).toBeInTheDocument();
  });

  it('is closed to clients', async () => {
    renderApp('/app/intakes', { user: makeUser('client') });

    expect(
      await screen.findByRole('heading', { name: "You don't have access to this page" }),
    ).toBeInTheDocument();
  });
});
