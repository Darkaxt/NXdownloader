const test = require('node:test');
const assert = require('node:assert/strict');
const HostsLoader = require('../src/structures/HostsLoader');
const { HttpClient } = require('../src/http/HttpClient');

const fixtures = {
    NxBrew: '<div class="post"><h2 class="post-title"><a href="/detail">Example</a></h2></div>',
    NSWPedia: '<div class="soft-item"><span class="soft-item-title">Example</span><a class="link-title" href="/detail"></a></div>',
    Romsim: '<div id="masonry-grid"><div class="container-wrapper"><div class="thumb-title"><a>Example</a></div><a class="all-over-thumb-link" href="/detail"></a></div></div>',
    Romslab: '<li class="post-item"><a class="post-title" href="/detail">Example</a></li>',
    SwitchROM: '<div class="gb-query-loop-item"><h2><a href="/detail">Example</a></h2></div>',
    Ziperto: '<div class="post-list"><article><div class="post-title"><a href="/detail">Example Switch</a></div></article></div>'
};

for (const name of Object.keys(fixtures)) {
    test(name + ': direct and fallback HTML feed the same provider parser', async () => {
        const hosts = new HostsLoader();
        const { baseUrl } = hosts.hosts.get(name);
        let directCalls = 0, solverCalls = 0;
        const axios = {
            get: async () => {
                directCalls++;
                return directCalls === 1 ? { status: 200, data: fixtures[name] } :
                    { status: 403, headers: { 'cf-mitigated': 'challenge' }, data: '' };
            },
            post: async (_url, payload) => {
                solverCalls++;
                return { data: { status: 'ok', solution: { url: payload.url, status: 200, response: fixtures[name] } } };
            }
        };
        const http = new HttpClient({ axios, baseUrl, endpoint: 'http://localhost:8191' });
        const host = hosts.create(name, http);
        const first = await host.searchGame('Example');
        assert.equal(first.length, 1);
        assert.equal(solverCalls, 0);
        const second = await host.searchGame('Example');
        assert.deepEqual(second, first);
        assert.equal(solverCalls, 1);
        assert.equal(directCalls, 2);
    });
}
