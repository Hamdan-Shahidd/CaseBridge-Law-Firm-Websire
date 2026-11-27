import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';

afterEach(() => {
  document.documentElement.classList.remove('dark');
  document.documentElement.dir = 'ltr';
});

describe('styleguide page', () => {
  it('shows every section', { timeout: 30_000 }, async () => {
    renderApp('/styleguide');

    // The first test loads the page's whole component set, which takes a few seconds in jsdom.
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'CaseBridge design system' },
        { timeout: 15_000 },
      ),
    ).toBeInTheDocument();
    for (const name of ['Colour', 'Contrast', 'Type', 'Buttons', 'Forms', 'Table', 'Signature']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
  });

  it('switches the whole document to dark and right to left', { timeout: 30_000 }, async () => {
    renderApp('/styleguide');
    const theme = await screen.findByRole('group', { name: 'Theme' }, { timeout: 15_000 });
    const direction = screen.getByRole('group', { name: 'Direction' });

    await userEvent.click(within(theme).getByRole('button', { name: 'Dark' }));
    await userEvent.click(within(direction).getByRole('button', { name: 'Right to left' }));

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(within(theme).getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
