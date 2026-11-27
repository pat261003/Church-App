const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { IDBFactory } = require('fake-indexeddb');

const songs = [{ id: 'song-1', title: 'Test song', sections: [{ content: '[G]Test lyrics' }] }];
const lineups = [{ id: 'lineup-1', sections: [{ songs: [{ song_id: 'song-1' }] }] }];
function harness(db = new IDBFactory()) {
  let response = { songs, lineups };
  let failure;
  const events = [];
  const axios = { create: () => ({ get: async () => { if (failure) throw failure; return { data: response }; } }), isAxiosError: error => !!error?.isAxiosError };
  const source = fs.readFileSync(path.join(__dirname, '../src/utils/offlineLibrary.ts'), 'utf8').replace('import.meta.env.VITE_API_URL', "''");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const context = { exports: {}, require: () => axios, indexedDB: db, navigator: { onLine: true }, window: { dispatchEvent: event => events.push(event.type) }, Event, console, setTimeout, clearTimeout };
  vm.runInNewContext(compiled, context);
  return { api: context.exports, context, events, setResponse: data => response = data, fail: error => failure = error };
}

test('downloads full lyrics and lineup keys into a persistent snapshot', async () => {
  const db = new IDBFactory();
  const first = harness(db);
  await first.api.downloadLibrary();
  assert.equal(first.api.getDownloadState().phase, 'ready');
  const reopened = harness(db);
  reopened.context.navigator.onLine = false;
  const song = await reopened.api.withOfflineFallback(() => assert.fail('network attempted offline'), library => library.songs[0]);
  assert.equal(song.sections[0].content, '[G]Test lyrics');
  assert.ok(reopened.events.includes('fgft-using-saved-library'));
  assert.equal((await reopened.api.readSavedLibrary()).lineups[0].id, 'lineup-1');
});

test('a failed or malformed refresh keeps the last complete library', async () => {
  const h = harness();
  await h.api.downloadLibrary();
  const before = await h.api.readSavedLibrary();
  h.setResponse({ songs: [{ id: 'broken' }], lineups });
  await h.api.downloadLibrary();
  assert.equal(h.api.getDownloadState().phase, 'error');
  assert.equal((await h.api.readSavedLibrary()).savedAt, before.savedAt);
  h.fail(new Error('Network unavailable'));
  const result = await h.api.withOfflineFallback(() => Promise.reject(new Error('Network')), library => library.songs);
  assert.equal(result[0].id, 'song-1');
});

test('an authoritative empty library removes previously saved records', async () => {
  const h = harness();
  await h.api.downloadLibrary();
  h.setResponse({ songs: [], lineups: [] });
  await h.api.downloadLibrary();
  assert.equal((await h.api.readSavedLibrary()).songs.length, 0);
  assert.equal(h.api.getDownloadState().phase, 'ready');
});

test('missing lineup lyrics cannot produce a ready download', async () => {
  const h = harness();
  h.setResponse({ songs: [], lineups });
  await h.api.downloadLibrary();
  assert.equal(h.api.getDownloadState().phase, 'error');
  assert.equal(await h.api.readSavedLibrary(), undefined);
});

test('offline writes are rejected and server 404 does not resurrect deleted data', async () => {
  const h = harness();
  await h.api.downloadLibrary();
  h.context.navigator.onLine = false;
  assert.throws(() => h.api.requireOnline(), /Offline access is read-only/);
  h.context.navigator.onLine = true;
  const removed = { isAxiosError: true, response: { status: 404 } };
  await assert.rejects(h.api.withOfflineFallback(() => Promise.reject(removed), library => library.songs), error => error === removed);
});

test('concurrent startup calls share one download', async () => {
  const h = harness();
  assert.equal(h.api.downloadLibrary(), h.api.downloadLibrary());
  await h.api.downloadLibrary();
  assert.equal(h.api.getDownloadState().phase, 'ready');
});

test('storage denial reports incomplete instead of claiming offline readiness', async () => {
  const h = harness({ open() { throw new Error('Storage denied'); } });
  await h.api.downloadLibrary();
  assert.equal(h.api.getDownloadState().phase, 'error');
});

test('service worker saves the app shell and preserves routes for offline recovery', async () => {
  const handlers = {};
  const cached = new Response('<html>saved app</html>');
  let installed;
  const cache = { addAll: async assets => { installed = assets; }, match: async () => cached.clone() };
  let skippedWaiting = false;
  const source = fs.readFileSync(path.join(__dirname, '../service-worker.js'), 'utf8')
    .replace('__SHELL_CACHE__', "'fgft-shell-test'")
    .replace('__SHELL_ASSETS__', JSON.stringify(['/index.html', '/assets/app.js']));
  vm.runInNewContext(source, { self: { location: { origin: 'https://app.test' }, addEventListener: (name, handler) => handlers[name] = handler, skipWaiting: async () => { skippedWaiting = true; }, clients: { claim: async () => {} } }, caches: { open: async () => cache, keys: async () => [] }, URL, Response, fetch: async () => { throw new Error('Offline'); } });
  let pending;
  handlers.install({ waitUntil: promise => pending = promise });
  await pending;
  assert.ok(installed.includes('/index.html'));
  assert.equal(skippedWaiting, true, 'new offline shell should replace a stale worker promptly');
  const navigate = async pathname => {
    handlers.fetch({ request: { method: 'GET', mode: 'navigate', url: `https://app.test${pathname}` }, respondWith: promise => pending = promise });
    return pending;
  };
  assert.equal(await (await navigate('/')).text(), '<html>saved app</html>');
  assert.equal(await (await navigate('/lineups/one')).text(), '<html>saved app</html>');
  assert.equal(await (await navigate('/songs/one/edit')).text(), '<html>saved app</html>');
  let intercepted = false;
  handlers.fetch({ request: { method: 'GET', url: 'https://app.test/api/attendance' }, respondWith: () => intercepted = true });
  assert.equal(intercepted, false, 'attendance must not be cached');
});
