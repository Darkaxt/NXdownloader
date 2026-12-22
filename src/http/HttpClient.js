const { ByparrClient } = require('./ByparrClient');

function header(headers, name) {
    if (typeof headers?.get === 'function') return headers.get(name);
    return Object.entries(headers || {}).find(([k]) => k.toLowerCase() === name)?.[1];
}

function assertSuccess(response) {
    if (response.status < 200 || response.status >= 300) {
        const error = new Error('Target returned HTTP ' + response.status);
        error.response = response;
        throw error;
    }
    return response;
}

function isChallenge(response) {
    if (!response || ![200, 403, 503].includes(response.status)) return false;
    if (String(header(response.headers, 'cf-mitigated')).toLowerCase() === 'challenge') return true;
    if (typeof response.data !== 'string') return false;
    const body = response.data.slice(0, 100000);
    return /<title>\s*Just a moment[\s.!]*<\/title>/i.test(body) &&
        /cdn-cgi\/challenge-platform|cf-chl-/i.test(body);
}

function providerUrl(value, baseUrl) {
    if (typeof value !== "string" || !value.trim()) throw new Error("Missing provider URL.");
    const base = new URL(baseUrl);
    const url = new URL(value, base);
    const normalizeHost = (host) => host.toLowerCase().replace(/^www\./, '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.port || normalizeHost(url.hostname) !== normalizeHost(base.hostname)) {
        throw new Error('Provider request rejected: unexpected destination.');
    }
    return url.href;
}

class HttpClient {
    constructor({ axios, baseUrl, endpoint = '', signal, onProgress = () => {}, byparrOptions = {}, domainState = new Map() }) {
        this.axios = axios;
        this.baseUrl = baseUrl;
        this.signal = signal;
        this.onProgress = onProgress;
        this.domainState = domainState;
        this.inflight = new Map();
        this.byparr = endpoint ? new ByparrClient({ ...byparrOptions, endpoint, axios }) : null;
    }

    get(value, options = {}) {
        this.signal?.throwIfAborted();
        const url = providerUrl(value, this.baseUrl);
        const key = JSON.stringify([url, options.headers || {}]);
        if (this.inflight.has(key)) return this.inflight.get(key);
        const promise = this.fetch(url, options).finally(() => this.inflight.delete(key));
        this.inflight.set(key, promise);
        return promise;
    }

    async fetch(url, options) {
        this.onProgress({ transport: 'direct', state: 'requesting' });
        const config = {
            headers: options.headers, signal: this.signal, timeout: 15000,
            maxContentLength: 16 * 1024 * 1024, responseType: 'text',
            validateStatus: () => true,
            beforeRedirect: (opts) => providerUrl(opts.href || (opts.protocol + '//' + opts.hostname + (opts.port ? ':' + opts.port : '') + opts.path), this.baseUrl)
        };
        let response;
        try {
            response = await this.axios.get(url, config);
        } catch (error) {
            if (this.signal?.aborted || !['ECONNABORTED', 'ETIMEDOUT'].includes(error.code)) throw error;
            response = await this.axios.get(url, config); // bounded direct retry only
        }
        this.signal?.throwIfAborted();
        const domain = new URL(url).hostname;
        if (!isChallenge(response)) {
            if (response.status >= 200 && response.status < 300) this.domainState.delete(domain);
            return assertSuccess(response);
        }
        this.domainState.set(domain, { expiresAt: Date.now() + 300000, lastFailure: 'challenge' });
        if (!this.byparr) throw Object.assign(new Error('Browser challenge detected; Byparr fallback is disabled.'), { response });
        const solved = await this.byparr.get(url, { signal: this.signal, onProgress: this.onProgress });
        this.signal?.throwIfAborted();
        if (solved.url) providerUrl(solved.url, this.baseUrl);
        if (isChallenge(solved)) throw new Error('Byparr returned another challenge rather than the requested page.');
        return assertSuccess(solved);
    }
}

module.exports = { HttpClient, isChallenge, providerUrl };
