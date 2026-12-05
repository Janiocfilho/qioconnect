'use strict';
/* Carrega todas as rotas com um firebase-admin falso: pega erro de sintaxe/import e confere o contrato básico (401 sem token, 405). */
const test = require('node:test'), assert = require('node:assert'), Module = require('module'), fs = require('fs'), path = require('path');
const orig = Module._load;
const fakeAdmin = { apps: [], initializeApp() { this.apps.push(1); }, credential: { cert: x => x }, firestore: Object.assign(() => ({ settings() {} }), { FieldValue: { serverTimestamp() {}, increment() {} }, Timestamp: { fromMillis: x => x, now: () => 0 }, FieldPath: { documentId: () => '__name__' } }), auth: () => ({}), appCheck: () => ({}) };
Module._load = function (req, ...r) { return req === 'firebase-admin' ? fakeAdmin : orig.call(this, req, ...r); };

const arquivos = ['cadastro.js', 'entrar.js', 'recuperar.js', 'vincular.js'].concat(fs.readdirSync(path.join(__dirname, '../api/ti')).map(f => 'ti/' + f));
const resp = () => { const r = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, json(b) { this.b = b; return this; } }; return r; };

for (const a of arquivos) test('rota ' + a, async () => {
  const h = require(path.join(__dirname, '../api', a));
  assert.strictEqual(typeof h, 'function');
  const r1 = resp(); await h({ method: 'PUT', headers: {}, query: {} }, r1);
  assert.strictEqual(r1.c, 405);
  const r2 = resp(); process.env.FIREBASE_PROJECT_ID = 'x'; process.env.FIREBASE_CLIENT_EMAIL = 'x@x'; process.env.FIREBASE_PRIVATE_KEY = 'k';
  await h({ method: ['sessao','resumo','usuarios','ficha','auditoria','vincular'].some(n => a.includes(n)) ? 'GET' : 'POST', headers: {}, query: {}, body: {} }, r2);
  assert.strictEqual(r2.c, ['entrar.js', 'recuperar.js', 'cadastro.js'].includes(a) ? 400 : 401); assert.strictEqual(r2.b.ok, false);
});
