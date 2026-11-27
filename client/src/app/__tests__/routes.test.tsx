import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';

describe('site frame', () => {
  it('shows the not-legal-advice disclaimer and links to the legal pages', () => {
    renderApp('/');

    expect(screen.getByText('Information on this site is not legal advice.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Disclaimer' })).toHaveAttribute('href', '/disclaimer');
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  });

  it('offers a sign-in link to visitors', async () => {
    renderApp('/');

    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });
});

describe('unknown route', () => {
  it('shows the not-found page', async () => {
    renderApp('/no-such-page');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
