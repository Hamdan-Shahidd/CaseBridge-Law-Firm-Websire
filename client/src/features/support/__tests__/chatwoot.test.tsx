import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDENTIFIED_KEY } from '../ChatwootWidget';
import { chatwootConfig, resetChatwootForTests, type ChatwootApi } from '../chatwoot';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const BASE = 'https://chat.example.test';
const TOKEN = 'public-website-token';

const scripts = () => document.querySelectorAll<HTMLScriptElement>('script#chatwoot-sdk');

/** A stand-in for Chatwoot's script: once "loaded" it runs the SDK, which announces it is ready. */
function fakeChatwoot() {
  const api = {
    toggle: vi.fn(),
    toggleBubbleVisibility: vi.fn(),
    setUser: vi.fn(),
    setLocale: vi.fn(),
    reset: vi.fn(),
  } satisfies ChatwootApi;
  const run = vi.fn(() => {
    window.$chatwoot = api;
    window.dispatchEvent(new Event('chatwoot:ready'));
  });
  window.chatwootSDK = { run };
  return { api, run };
}

const finishLoading = () => act(() => void scripts()[0]?.dispatchEvent(new Event('load')));

const identity = (hash: string | null) =>
  http.get('*/api/v1/support/chat-identity', () =>
    HttpResponse.json({
      data: {
        identifier: 'client-id-0000000000000000'.slice(0, 24),
        name: 'Test client',
        email: 'client@example.test',
        hash,
      },
    }),
  );

beforeEach(() => {
  localStorage.clear();
  resetChatwootForTests();
  vi.stubEnv('CHATWOOT_BASE_URL', BASE);
  vi.stubEnv('CHATWOOT_WEBSITE_TOKEN', TOKEN);
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetChatwootForTests();
});

describe('configuration', () => {
  it.each([
    ['', TOKEN],
    [BASE, ''],
    ['not a url', TOKEN],
    ['javascript:alert(1)', TOKEN],
  ])('is off for address %j and token %j', (url, token) => {
    vi.stubEnv('CHATWOOT_BASE_URL', url);
    vi.stubEnv('CHATWOOT_WEBSITE_TOKEN', token);
    expect(chatwootConfig()).toBeNull();
  });

  it('drops a trailing slash', () => {
    vi.stubEnv('CHATWOOT_BASE_URL', `${BASE}/`);
    expect(chatwootConfig()).toEqual({ baseUrl: BASE, websiteToken: TOKEN });
  });
});

describe('the widget', () => {
  it('adds no script when live chat is not set up', async () => {
    vi.stubEnv('CHATWOOT_BASE_URL', '');
    renderApp('/');
    await screen.findByRole('main');
    expect(scripts()).toHaveLength(0);
  });

  it('loads Chatwoot once for a visitor, with only the public token', async () => {
    const { run } = fakeChatwoot();
    const { router } = renderApp('/');
    await waitFor(() => expect(scripts()).toHaveLength(1));
    expect(scripts()[0]?.src).toBe(`${BASE}/packs/js/sdk.js`);
    expect(window.chatwootSettings).toMatchObject({ position: 'left', type: 'standard' });

    finishLoading();
    expect(run).toHaveBeenCalledWith({ baseUrl: BASE, websiteToken: TOKEN });

    await act(() => router.navigate('/lawyers'));
    await act(() => router.navigate('/privacy'));
    expect(scripts()).toHaveLength(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('stays out of the booking steps and the staff area, and returns on other pages', async () => {
    const { api } = fakeChatwoot();
    const { router } = renderApp('/book');
    await screen.findByRole('main');
    expect(scripts()).toHaveLength(0);

    await act(() => router.navigate('/'));
    await waitFor(() => expect(scripts()).toHaveLength(1));
    finishLoading();
    await waitFor(() => expect(api.toggleBubbleVisibility).toHaveBeenLastCalledWith('show'));

    await act(() => router.navigate('/pay/abc'));
    await waitFor(() => expect(api.toggleBubbleVisibility).toHaveBeenLastCalledWith('hide'));
    expect(api.toggle).toHaveBeenCalledWith('close');

    await act(() => router.navigate('/lawyers'));
    await waitFor(() => expect(api.toggleBubbleVisibility).toHaveBeenLastCalledWith('show'));
    expect(scripts()).toHaveLength(1);
  });

  it('keeps working when the script cannot load', async () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { router } = renderApp('/');
    await waitFor(() => expect(scripts()).toHaveLength(1));
    act(() => void scripts()[0]?.dispatchEvent(new Event('error')));

    await waitFor(() => expect(scripts()).toHaveLength(0));
    expect(await screen.findByRole('main')).toBeInTheDocument();
    // It is not tried again on every page.
    await act(() => router.navigate('/lawyers'));
    expect(scripts()).toHaveLength(0);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('who the chat thinks the visitor is', () => {
  it('leaves an anonymous visitor anonymous', async () => {
    const { api } = fakeChatwoot();
    renderApp('/');
    await waitFor(() => expect(scripts()).toHaveLength(1));
    finishLoading();
    await waitFor(() => expect(api.setLocale).toHaveBeenCalledWith('en'));
    expect(api.setUser).not.toHaveBeenCalled();
  });

  it('identifies a signed-in client with what the API signed', async () => {
    server.use(identity('abc123signature'));
    const { api } = fakeChatwoot();
    renderApp('/portal', { user: makeUser('client') });
    await waitFor(() => expect(scripts()).toHaveLength(1));
    finishLoading();

    await waitFor(() =>
      expect(api.setUser).toHaveBeenCalledWith('client-id-0000000000000000'.slice(0, 24), {
        name: 'Test client',
        email: 'client@example.test',
        identifier_hash: 'abc123signature',
      }),
    );
  });

  it('remembers that someone was identified, and wipes the chat once they are gone', async () => {
    server.use(identity('abc123signature'));
    const first = fakeChatwoot();
    renderApp('/portal', { user: makeUser('client') });
    await waitFor(() => expect(scripts()).toHaveLength(1));
    finishLoading();
    await waitFor(() => expect(first.api.setUser).toHaveBeenCalled());
    expect(first.api.reset).not.toHaveBeenCalled();
    expect(localStorage.getItem(IDENTIFIED_KEY)).toBe('1');
    cleanup();

    // Signing out loads a new page, which has no signed-in person.
    resetChatwootForTests();
    const second = fakeChatwoot();
    renderApp('/');
    await waitFor(() => expect(scripts()).toHaveLength(1));
    finishLoading();
    await waitFor(() => expect(second.api.reset).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem(IDENTIFIED_KEY)).toBeNull();
  });

  it('does not identify anyone when the server has no signing key', async () => {
    server.use(identity(null));
    const { api } = fakeChatwoot();
    renderApp('/portal', { user: makeUser('client') });
    await waitFor(() => expect(scripts()).toHaveLength(1));
    finishLoading();
    await waitFor(() => expect(api.setLocale).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.setUser).not.toHaveBeenCalled();
  });

  it('carries on as anonymous if the identity request fails', async () => {
    server.use(http.get('*/api/v1/support/chat-identity', () => HttpResponse.error()));
    const { api } = fakeChatwoot();
    renderApp('/portal', { user: makeUser('client') });
    await waitFor(() => expect(scripts()).toHaveLength(1));
    finishLoading();
    await waitFor(() => expect(api.setLocale).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.setUser).not.toHaveBeenCalled();
    expect(await screen.findByRole('main')).toBeInTheDocument();
  });
});
