import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import i18n from '..';
import { setLanguage } from '../language';
import en from '../locales/en.json';
import ur from '../locales/ur.json';

type Node = string | { [key: string]: Node } | Node[];

function strings(node: Node, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  return Object.entries(node as Record<string, Node>).flatMap(([key, value]) =>
    strings(value, `${path}.${key}`),
  );
}

const placeholders = (text: string) => (text.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? []).sort();
// The lines that are already Urdu beside the English are left empty in the Urdu file.
const ECHO = /^\.(brand\.(taglineUr|disclaimerUr)|public\.home\.(\w+Ur|journey\.\d\.ur))$/;

describe('the Urdu translation', () => {
  it('has every English string, with the same placeholders', () => {
    const urdu = new Map(strings(ur));
    const english = strings(en);

    expect([...urdu.keys()].sort()).toEqual(english.map(([key]) => key).sort());
    for (const [key, text] of english) {
      const translated = urdu.get(key) ?? '';
      if (ECHO.test(key) || key === '.brand.tagline') continue;
      expect(translated, key).not.toBe('');
      expect(placeholders(translated), key).toEqual(placeholders(text));
    }
  });
});

describe('the Urdu button', () => {
  afterEach(async () => {
    localStorage.clear();
    await setLanguage('en', { remember: false });
  });

  it('turns the site into right-to-left Urdu and back, and remembers the choice', async () => {
    renderApp('/about');

    await userEvent.click(await screen.findByRole('button', { name: 'اردو میں دیکھیں' }));
    await waitFor(() => expect(document.documentElement).toHaveAttribute('dir', 'rtl'));
    expect(await screen.findByRole('heading', { level: 1, name: 'تعارف' })).toBeInTheDocument();
    expect(localStorage.getItem('cb-lang')).toBe('ur');

    await userEvent.click(screen.getByRole('button', { name: 'View in English' }));
    await waitFor(() => expect(i18n.language).toBe('en'));
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  });
});
