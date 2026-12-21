import { afterEach, describe, expect, it, vi } from 'vitest';

const KEY = 'epresensi.portal_sso';

function stubBrowser(search: string) {
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key)
  });
  vi.stubGlobal('window', {
    location: { search, href: `https://app.example/contoh${search}` },
    history: { replaceState: vi.fn() }
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('callback SSO portal', () => {
  it('diproses sekali walau dipanggil ganda (React StrictMode)', async () => {
    const store = stubBrowser('?code=abc&state=st');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sub: 'u1', email: 'guru@x.id' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    store.set(KEY, JSON.stringify({ verifier: 'v', state: 'st' }));

    const mod = await import('../lib/portalSso');
    const [first, second] = await Promise.all([mod.selesaikanSsoCallback(), mod.selesaikanSsoCallback()]);

    expect(first).toEqual(second);
    expect(first?.email).toBe('guru@x.id');
    expect(fetchMock).toHaveBeenCalledTimes(2); // tukar token + ambil profil, tidak diulang
    expect(store.has(KEY)).toBe(false); // verifier dihapus setelah berhasil
  });

  it('verifier TIDAK dihapus bila penukaran gagal, sehingga bisa dicoba lagi', async () => {
    const store = stubBrowser('?code=abc&state=st');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }))
    );
    store.set(KEY, JSON.stringify({ verifier: 'v', state: 'st' }));

    const mod = await import('../lib/portalSso');
    await expect(mod.selesaikanSsoCallback()).rejects.toThrow('invalid_grant');
    expect(store.has(KEY)).toBe(true);
  });

  it('mendeteksi callback dari code dan state di alamat', async () => {
    stubBrowser('?code=abc&state=st');
    const mod = await import('../lib/portalSso');
    expect(mod.isSsoCallback()).toBe(true);
    vi.unstubAllGlobals();
    stubBrowser('');
    vi.resetModules();
    const mod2 = await import('../lib/portalSso');
    expect(mod2.isSsoCallback()).toBe(false);
  });
});
