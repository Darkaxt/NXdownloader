const { randomUUID } = require('node:crypto');

function normalizeEndpoint(value) {
    const url = new URL(String(value).trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.search || url.hash) throw new Error('Use an HTTP(S) Byparr URL without credentials or query parameters.');
    return url.href.replace(/\/+$/, '').replace(/\/v1$/, '');
}

class ByparrClient {
    constructor({ endpoint, axios, browserTimeout = 60000, requestTimeout = 900000, pollInterval = 1000 }) {
        this.endpoint = normalizeEndpoint(endpoint);
        this.axios = axios;
        this.browserTimeout = browserTimeout;
        this.requestTimeout = requestTimeout;
        this.pollInterval = pollInterval;
    }

    async ready(signal) {
        const { data } = await this.axios.get(this.endpoint + '/ready', {
            signal, timeout: 5000, maxRedirects: 0
        });
        if (data?.status !== 'ok') throw new Error('Unexpected Byparr readiness response.');
        return data;
    }

    async get(url, { signal, onProgress = () => {} } = {}) {
        const requestId = randomUUID();
        const controller = new AbortController();
        const abort = () => controller.abort(signal.reason);
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort, { once: true });
        let pollTimer;
        let done = false;
        // The whole-request deadline includes waiting; maxTimeout covers browser work only.
        const deadline = setTimeout(() => controller.abort(new Error('Byparr request deadline exceeded')), this.requestTimeout);
        const progress = (value) => { if (!done && !controller.signal.aborted) onProgress(value); };
        const poll = async () => {
            if (done || controller.signal.aborted) return;
            try {
                const { data } = await this.axios.get(this.endpoint + '/queue/' + requestId, {
                    signal: controller.signal, timeout: 4000, maxRedirects: 0
                });
                if (data?.requestId === requestId && ['queued', 'active'].includes(data.state)) {
                    progress({ transport: 'byparr', state: data.state, position: data.position, total: data.total });
                }
            } catch {
                // A 404 can mean the operation hasn't been admitted or has already completed.
                // Feedback failures never cause a second browser submission.
            } finally {
                if (!done && !controller.signal.aborted) pollTimer = setTimeout(poll, this.pollInterval);
            }
        };
        try {
            controller.signal.throwIfAborted();
            progress({ transport: 'byparr', state: 'requesting' });
            const pending = this.axios.post(this.endpoint + '/v1', {
                cmd: 'request.get', url, requestId, maxTimeout: this.browserTimeout,
                blockMedia: true, returnOnlyCookies: false
            }, {
                signal: controller.signal, timeout: 0, maxRedirects: 0,
                maxContentLength: 16 * 1024 * 1024
            });
            pollTimer = setTimeout(poll, this.pollInterval);
            const { data } = await pending;
            controller.signal.throwIfAborted();
            const solution = data?.solution;
            if (data?.status !== 'ok' || !Number.isInteger(solution?.status) ||
                typeof solution.response !== 'string') throw new Error('Invalid Byparr response.');
            return { status: solution.status, data: solution.response, headers: solution.headers || {},
                url: solution.url, transport: 'byparr' };
        } finally {
            done = true;
            clearTimeout(deadline);
            clearTimeout(pollTimer);
            controller.abort(); // Abort in-flight polling, never resubmit the original request.
            signal?.removeEventListener('abort', abort);
        }
    }
}

module.exports = { ByparrClient, normalizeEndpoint };
