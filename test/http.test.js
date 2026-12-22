const test = require('node:test');
const assert = require('node:assert/strict');
const { HttpClient, providerUrl } = require('../src/http/HttpClient');
const { ByparrClient, normalizeEndpoint } = require('../src/http/ByparrClient');

const page = 'https://provider.example/search';
const endpoint = 'http://127.0.0.1:8191';
const challenge = { status: 403, data: 'challenge', headers: { 'cf-mitigated': 'challenge' } };
const direct = { status: 200, data: '<html>ordinary page</html>' };
const solved = (status = 200, response = '<html>browser page</html>') => ({
    data: { status: 'ok', solution: { url: page, status, response } }
});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function fixture(response, opts = {}) {
    const calls = [];
    const axios = {
        get: async (url, config) => {
            calls.push(['GET', url, config]);
            if (url === endpoint + '/ready') return { data: { status: 'ok' } };
            return response;
        },
        post: async (url, payload, config) => {
            calls.push(['POST', url, payload, config]);
            return solved();
        },
        ...opts.axios
    };
    return { calls, axios, client: new HttpClient({ axios, baseUrl: page, endpoint, ...opts, axios }) };
}

test('healthy direct response never invokes Byparr', async () => {
    const { client, calls } = fixture(direct);
    assert.equal(await client.get(page), direct);
    assert.deepEqual(calls.map(c => c.slice(0, 2)), [['GET', page]]);
});

test('one direct challenge triggers one browser fallback', async () => {
    const { client, calls } = fixture(challenge);
    assert.equal((await client.get(page)).data, '<html>browser page</html>');
    assert.deepEqual(calls.map(c => c.slice(0, 2)), [['GET', page], ['POST', endpoint + '/v1']]);
    assert.match(calls[1][2].requestId, /^[0-9a-f-]{36}$/);
    assert.equal(calls[1][2].maxTimeout, 60000);
    assert.equal(calls[1][3].timeout, 0);
});

test('fallback disabled is entirely local', async () => {
    const { client, calls } = fixture(challenge, { endpoint: '' });
    await assert.rejects(client.get(page), /disabled/);
    assert.equal(calls.length, 1);
});

for (const status of [401, 403, 404, 429, 500, 503]) {
    test('ordinary HTTP ' + status + ' never submits browser work', async () => {
        const { client, calls } = fixture({ status, data: 'ordinary error' });
        await assert.rejects(client.get(page), { message: 'Target returned HTTP ' + status });
        assert.equal(calls.length, 1);
    });
}

test('challenge-shaped HTTP 200 is fallback eligible, ordinary empty results are not', async () => {
    const first = fixture({ status: 200, data: '<title>Just a moment...</title><script src="/cdn-cgi/challenge-platform/x"></script>' });
    await first.client.get(page);
    assert.equal(first.calls.length, 2);
    const second = fixture({ status: 200, data: '<html>No results</html>' });
    await second.client.get(page);
    assert.equal(second.calls.length, 1);
});

test('target status is preserved rather than misreading solver status', async () => {
    const { client } = fixture(challenge, { axios: { post: async () => solved(404) } });
    await assert.rejects(client.get(page), { message: 'Target returned HTTP 404' });
});

test('unknown or failed solver reply does not cause replay', async () => {
    let count = 0;
    const { client } = fixture(challenge, { axios: { post: async () => { count++; return { data: { status: 'error' } }; } } });
    await assert.rejects(client.get(page), /Invalid Byparr response/);
    assert.equal(count, 1);
});

test('identical overlapping requests share one transport operation', async () => {
    const { client, calls } = fixture(challenge);
    const a = client.get(page), b = client.get(page);
    assert.equal(a, b);
    await Promise.all([a, b]);
    assert.equal(calls.length, 2);
    await client.get(page);
    assert.equal(calls.length, 4, 'even a previously challenged domain must retry direct HTTP');
});

test('timeout retries direct once; no browser replay on network failure', async () => {
    let attempts = 0;
    const { client } = fixture(null, { axios: { get: async () => {
        attempts++;
        throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
    } } });
    await assert.rejects(client.get(page), /timeout/);
    assert.equal(attempts, 2);
});

test('endpoint normalization and target scope', () => {
    assert.equal(normalizeEndpoint(endpoint + '/v1/'), endpoint);
    assert.throws(() => normalizeEndpoint('http://user:pass@localhost:8191'));
    assert.equal(providerUrl('/about', page), 'https://provider.example/about');
    assert.throws(() => providerUrl('http://127.0.0.1/', page), /unexpected destination/);
    assert.throws(() => providerUrl('https://provider.example.evil.test', page), /unexpected destination/);
});

test('polling uses original requestId and leaves the original request open', async () => {
    let id, posts = 0, polls = 0;
    let complete;
    const observed = [];
    const axios = {
        post: (_url, payload) => {
            id = payload.requestId; posts++;
            return new Promise(resolve => { complete = resolve; });
        },
        get: async url => {
            assert.equal(url, endpoint + '/queue/' + id);
            polls++;
            if (polls === 1) throw new Error('404 not yet tracked');
            return { data: { requestId: id, state: 'queued', position: 2, total: 3 } };
        }
    };
    const byparr = new ByparrClient({ endpoint, axios, pollInterval: 5, requestTimeout: 2000, browserTimeout: 20 });
    const waiting = byparr.get(page, { onProgress: progress => {
        observed.push(progress);
        if (progress.state === 'queued') complete(solved());
    } });
    assert.equal((await waiting).status, 200);
    const count = polls;
    await pause(30);
    assert.equal(polls, count);
    assert.equal(posts, 1);
    assert.ok(observed.some(p => p.state === 'queued' && p.position === 2));
});

test('abort closes pending browser request and polling, without replay', async () => {
    let posts = 0, polls = 0;
    const controller = new AbortController();
    const axios = {
        post: (_url, _payload, { signal }) => {
            posts++;
            return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
        },
        get: async () => { polls++; return { data: {} }; }
    };
    const client = new ByparrClient({ endpoint, axios, pollInterval: 5, requestTimeout: 2000 });
    const pending = client.get(page, { signal: controller.signal });
    await pause(15);
    controller.abort();
    await assert.rejects(pending, /aborted/);
    const count = polls;
    await pause(20);
    assert.equal(polls, count);
    assert.equal(posts, 1);
});

test('whole request deadline independent of browser maxTimeout', async () => {
    let sent;
    const axios = {
        post: (_url, payload, { signal }) => {
            sent = payload;
            return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
        },
        get: async () => ({ data: {} })
    };
    const client = new ByparrClient({ endpoint, axios, browserTimeout: 60000, requestTimeout: 15, pollInterval: 5 });
    await assert.rejects(client.get(page), /aborted/);
    assert.equal(sent.maxTimeout, 60000);
});

test('readiness uses browser-free /ready endpoint only', async () => {
    const { axios, calls } = fixture(direct);
    const client = new ByparrClient({ endpoint, axios });
    assert.equal((await client.ready()).status, 'ok');
    assert.deepEqual(calls.map(c => c.slice(0, 2)), [['GET', endpoint + '/ready']]);
});
