import { useEffect } from 'react';
import { useLocation } from 'react-router';
import type { Settings } from '@casebridge/shared';
import { SITE_URL } from '@/config/firm';
import { useFirm } from '@/features/settings/api/settings';

interface PageMeta {
  /** Shown before the firm's name in the tab and in search results. Omit on the home page. */
  title?: string;
  description: string;
  /** For pages that should not appear in search results, such as a missing record. */
  noIndex?: boolean;
}

/** Creates or updates one tag in <head> and returns a function that puts things back. */
function upsert(
  selector: string,
  tag: 'meta' | 'link',
  attributes: Record<string, string>,
): () => void {
  const existing = document.head.querySelector(selector);
  if (existing) {
    const before = Object.keys(attributes).map(
      (name) => [name, existing.getAttribute(name)] as const,
    );
    Object.entries(attributes).forEach(([name, value]) => existing.setAttribute(name, value));
    return () =>
      before.forEach(([name, value]) =>
        value === null ? existing.removeAttribute(name) : existing.setAttribute(name, value),
      );
  }
  const created = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => created.setAttribute(name, value));
  document.head.appendChild(created);
  return () => created.remove();
}

/**
 * Sets the page's title, description, canonical address and social-preview tags. Updates the tags
 * already in index.html rather than adding a second copy, which browsers would ignore.
 */
export function usePageMeta({ title, description, noIndex = false }: PageMeta): void {
  const { pathname } = useLocation();
  const { name } = useFirm();

  useEffect(() => {
    const fullTitle = title ? `${title} | ${name}` : name;
    const url = `${SITE_URL}${pathname}`;
    const previousTitle = document.title;
    document.title = fullTitle;
    const restore = [
      upsert('meta[name="description"]', 'meta', { name: 'description', content: description }),
      upsert('link[rel="canonical"]', 'link', { rel: 'canonical', href: url }),
      upsert('meta[property="og:title"]', 'meta', { property: 'og:title', content: fullTitle }),
      upsert('meta[property="og:description"]', 'meta', {
        property: 'og:description',
        content: description,
      }),
      upsert('meta[property="og:type"]', 'meta', { property: 'og:type', content: 'website' }),
      upsert('meta[property="og:url"]', 'meta', { property: 'og:url', content: url }),
      ...(noIndex
        ? [upsert('meta[name="robots"]', 'meta', { name: 'robots', content: 'noindex' })]
        : []),
    ];
    return () => {
      document.title = previousTitle;
      restore.forEach((undo) => undo());
    };
  }, [title, description, noIndex, pathname, name]);
}

const COUNTRY = 'PK';
/** schema.org's short names, Monday first. */
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** Adds schema.org structured data to the page while it is shown. */
export function useJsonLd(data: Record<string, unknown>): void {
  const json = JSON.stringify(data);
  useEffect(() => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    // textContent is never parsed as HTML, so values cannot break out of the tag.
    script.textContent = json;
    document.head.appendChild(script);
    return () => script.remove();
  }, [json]);
}

/**
 * The schema.org description of the firm. Facts only: no ratings, reviews or claims
 * (docs/content-guidelines.md).
 */
export function legalServiceData(firm: Settings, areaNames: string[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'LegalService',
    name: firm.name,
    url: SITE_URL,
    email: firm.email,
    ...(firm.phone && { telephone: firm.phone }),
    areaServed: firm.city,
    address: {
      '@type': 'PostalAddress',
      ...(firm.address && { streetAddress: firm.address }),
      addressLocality: firm.city,
      addressCountry: COUNTRY,
    },
    ...(firm.officeHours.length > 0 && {
      openingHours: firm.officeHours.map((d) => `${WEEKDAYS[d.day - 1]} ${d.open}-${d.close}`),
    }),
    ...(areaNames.length > 0 && { knowsAbout: areaNames }),
  };
}
