// CJS shim for meilisearch (ESM-only package).
// Unit tests mock the MEILI injection token directly — this class is never called in unit tests.
// E2e tests need real Meilisearch: this shim delegates all calls to the Meili HTTP API via fetch.
class Meilisearch {
  constructor(opts) {
    this._host = (opts && opts.host) || 'http://localhost:7700';
    this._key = (opts && opts.apiKey) || '';
  }

  _h() {
    const h = { 'Content-Type': 'application/json' };
    if (this._key) h['Authorization'] = `Bearer ${this._key}`;
    return h;
  }

  async _req(method, path, body) {
    const res = await fetch(`${this._host}${path}`, {
      method,
      headers: this._h(),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 204) return {};
    return res.json().catch(() => ({}));
  }

  index(name) {
    const self = this;
    return {
      updateSettings(s) { return self._req('PATCH', `/indexes/${name}/settings`, s); },
      addDocuments(docs, opts) {
        const pk = opts && opts.primaryKey ? `?primaryKey=${opts.primaryKey}` : '';
        return self._req('POST', `/indexes/${name}/documents${pk}`, docs);
      },
      search(q, params) { return self._req('POST', `/indexes/${name}/search`, { q, ...params }); },
      deleteDocuments(p) { return self._req('POST', `/indexes/${name}/documents/delete`, p); },
    };
  }

  createIndex(uid, opts) { return this._req('POST', '/indexes', { uid, ...(opts || {}) }); }
  health() { return this._req('GET', '/health'); }
}

module.exports = { Meilisearch };
