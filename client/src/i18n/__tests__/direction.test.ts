import { afterEach, describe, expect, it } from 'vitest';
import i18n from '..';

describe('document direction', () => {
  afterEach(() => i18n.changeLanguage('en'));

  it('is left to right in English and right to left in Urdu', async () => {
    await i18n.changeLanguage('en');
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');

    await i18n.changeLanguage('ur');
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(document.documentElement).toHaveAttribute('lang', 'ur');
  });
});
