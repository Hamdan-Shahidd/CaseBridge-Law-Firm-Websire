import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import {
  familyArea,
  lawyerSummary,
  notFound,
  page,
  sampleArticle,
  sampleLawyer,
} from '@/test/content';
import { renderApp } from '@/test/render';
import { server } from '@/test/server';

const jsonLd = () =>
  JSON.parse(
    document.head.querySelector('script[type="application/ld+json"]')?.textContent ?? 'null',
  ) as Record<string, unknown> | null;

const description = () =>
  document.head.querySelector('meta[name="description"]')?.getAttribute('content');

describe('home page', () => {
  it('lists practice areas, lawyers and articles', async () => {
    server.use(
      http.get('*/api/v1/public/practice-areas', () => page([familyArea])),
      http.get('*/api/v1/public/lawyers', () => page([lawyerSummary])),
      http.get('*/api/v1/public/articles', () => page([sampleArticle])),
    );
    renderApp('/');

    const areas = await screen.findByRole('region', { name: 'Practice areas' });
    expect(await within(areas).findByRole('link', { name: 'Family law' })).toHaveAttribute(
      'href',
      '/practice-areas/family',
    );
    // The hero's band offers the same areas as ways in.
    const band = screen.getByRole('navigation', { name: 'Practice areas' });
    expect(within(band).getByRole('link', { name: 'Family law' })).toHaveAttribute(
      'href',
      '/practice-areas/family',
    );
    expect(await screen.findByRole('link', { name: 'Ayesha Sample' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Stages of a civil case' })).toBeInTheDocument();
    // 20:00 UTC is already the next day in Pakistan.
    expect(screen.getByText('21 November 2026')).toBeInTheDocument();
  });

  it('tells how a matter moves as a plain list when motion is not available', async () => {
    renderApp('/');

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Every matter begins as a file.' }),
    ).toBeInTheDocument();
    for (const chapter of [
      'Finding the right door',
      'When the court moves a date',
      'Settling up',
    ]) {
      expect(screen.getByRole('heading', { level: 3, name: chapter })).toBeInTheDocument();
    }
    expect(screen.getByText('Hearing moved to 19 December')).toBeInTheDocument();
  });

  it('describes the firm to search engines without ratings or reviews', async () => {
    server.use(http.get('*/api/v1/public/practice-areas', () => page([familyArea])));
    renderApp('/');

    await waitFor(() => expect(jsonLd()).toMatchObject({ knowsAbout: ['Family law'] }));
    expect(jsonLd()).toMatchObject({ '@type': 'LegalService', '@context': 'https://schema.org' });
    expect(jsonLd()).not.toHaveProperty('aggregateRating');
    expect(jsonLd()).not.toHaveProperty('review');
    expect(description()).toContain('practice areas');
  });

  it('says when a list cannot be loaded and offers another try', async () => {
    server.use(
      http.get('*/api/v1/public/practice-areas', () => new HttpResponse(null, { status: 500 })),
    );
    renderApp('/');

    expect(await screen.findByText('The practice areas could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('static pages', () => {
  it.each([
    ['/about', 'About'],
    ['/disclaimer', 'Disclaimer'],
    ['/privacy', 'Privacy'],
  ])('%s has a heading, a title and a canonical address', async (path, title) => {
    renderApp(path);

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(document.title).toBe(`${title} | CaseBridge Demo Chambers`);
    expect(description()).toBeTruthy();
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toContain(
      path,
    );
  });
});

describe('lawyer directory', () => {
  it('filters by practice area and city and keeps the filters in the address', async () => {
    const asked: string[] = [];
    server.use(
      http.get('*/api/v1/public/practice-areas', () => page([familyArea])),
      http.get('*/api/v1/public/lawyer-cities', () =>
        HttpResponse.json({ data: { cities: ['Islamabad', 'Lahore'] } }),
      ),
      http.get('*/api/v1/public/lawyers', ({ request }) => {
        const params = new URL(request.url).searchParams;
        asked.push(`${params.get('area')}|${params.get('city')}`);
        return page(params.get('city') === 'Islamabad' ? [] : [lawyerSummary]);
      }),
    );
    const { router } = renderApp('/lawyers');

    await screen.findByRole('link', { name: 'Ayesha Sample' });
    await screen.findByRole('option', { name: 'Family law' });
    await userEvent.selectOptions(screen.getByLabelText('Practice area'), 'family');
    await userEvent.selectOptions(screen.getByLabelText('City'), 'Islamabad');

    expect(
      await screen.findByText(
        'No lawyer matches these filters. Try another practice area or city.',
      ),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe('?area=family&city=Islamabad');
    expect(asked).toContain('family|Islamabad');

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('1 lawyer')).toBeInTheDocument();
  });

  it('shows a profile with courts, education, languages and a booking button', async () => {
    server.use(
      http.get('*/api/v1/public/lawyers/ayesha-sample', () =>
        HttpResponse.json({ data: { lawyer: sampleLawyer } }),
      ),
    );
    renderApp('/lawyers/ayesha-sample');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ayesha Sample' }),
    ).toBeInTheDocument();
    for (const fact of ['Family courts, Lahore', 'LL.B. (sample entry)', 'Urdu']) {
      expect(screen.getByText(fact)).toBeInTheDocument();
    }
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Book a consultation' }),
    ).toHaveAttribute('href', '/book?lawyer=ayesha-sample');
  });

  it('shows the not-found page for a profile that is not published', async () => {
    server.use(http.get('*/api/v1/public/lawyers/gone', notFound));
    renderApp('/lawyers/gone');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
  });
});

describe('practice areas and articles', () => {
  it('shows one practice area with its lawyers', async () => {
    server.use(
      http.get('*/api/v1/public/practice-areas/family', () =>
        HttpResponse.json({ data: { practiceArea: familyArea } }),
      ),
      http.get('*/api/v1/public/lawyers', () => page([lawyerSummary])),
    );
    renderApp('/practice-areas/family');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Family law' }),
    ).toBeInTheDocument();
    expect(screen.getByText('A second paragraph.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Ayesha Sample' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Book a consultation' }),
    ).toHaveAttribute('href', '/book?area=family');
    expect(screen.getByRole('link', { name: 'Contact the office' })).toHaveAttribute(
      'href',
      '/contact?type=family',
    );
  });

  it('shows an article with its headings and a note that it is not advice', async () => {
    server.use(
      http.get('*/api/v1/public/articles/stages-of-a-case', () =>
        HttpResponse.json({ data: { article: sampleArticle } }),
      ),
    );
    renderApp('/legal-updates/stages-of-a-case');

    const article = await screen.findByRole('article');
    expect(within(article).getByRole('heading', { level: 2, name: 'Filing' })).toBeInTheDocument();
    expect(within(article).getByText(/It is not legal advice/)).toBeInTheDocument();
  });
});

describe('contact form', () => {
  const fill = async () => {
    await userEvent.type(await screen.findByLabelText('Your name'), 'Test Person');
    await userEvent.type(screen.getByLabelText('Email'), 'person@example.test');
  };

  it('asks for the missing details', async () => {
    renderApp('/contact');

    await userEvent.click(await screen.findByRole('button', { name: 'Send enquiry' }));

    expect(await screen.findByText('Write at least 10 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Type of enquiry')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Your name')).toHaveAttribute('aria-invalid', 'true');
  });

  it('explains a badly written phone number', async () => {
    renderApp('/contact');

    await userEvent.type(await screen.findByLabelText('Phone (optional)'), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Send enquiry' }));

    expect(await screen.findByText(/Enter a phone number using digits/)).toBeInTheDocument();
  });

  it('saves an enquiry and confirms it', async () => {
    let sent: unknown;
    server.use(
      http.post('*/api/v1/public/enquiries', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { received: true } }, { status: 201 });
      }),
    );
    renderApp('/contact');

    await fill();
    await userEvent.selectOptions(screen.getByLabelText('Type of enquiry'), 'property');
    await userEvent.type(screen.getByLabelText('Your enquiry'), 'A question about a plot.');
    await userEvent.click(screen.getByRole('button', { name: 'Send enquiry' }));

    expect(await screen.findByText('Your enquiry was sent')).toBeInTheDocument();
    expect(sent).toEqual({
      type: 'property',
      name: 'Test Person',
      email: 'person@example.test',
      phone: null,
      message: 'A question about a plot.',
    });
  });

  it('keeps what was typed when sending fails', async () => {
    server.use(
      http.post('*/api/v1/public/enquiries', () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Too many.' } },
          { status: 429 },
        ),
      ),
    );
    renderApp('/contact?type=family');

    await fill();
    await userEvent.type(screen.getByLabelText('Your enquiry'), 'A question about custody.');
    await userEvent.click(screen.getByRole('button', { name: 'Send enquiry' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts.');
    expect(screen.getByLabelText('Your name')).toHaveValue('Test Person');
    expect(screen.getByLabelText('Type of enquiry')).toHaveValue('family');
  });
});
