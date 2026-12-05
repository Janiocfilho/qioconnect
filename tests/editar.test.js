'use strict';
/* Rotas ti/editar e ti/ficha com um Firestore/Auth em memória: confere o que é gravado, a auditoria e os erros. */
const test = require('node:test'), assert = require('node:assert'), Module = require('module'), path = require('path');

const store = new Map(), authCalls = [], authUsers = {};
let seq = 0;
const ref = (col, id) => ({ col, id, path: col + '/' + id });
const snap = r => ({ id: r.id, exists: store.has(r.path), data: () => (store.has(r.path) ? JSON.parse(JSON.stringify(store.get(r.path))) : undefined), ref: r });
const consulta = (col, filtros = [], lim = 1e9) => ({
  where(c, op, v) { return consulta(col, filtros.concat([[c, v]]), lim); },
  orderBy() { return consulta(col, filtros, lim); },
  limit(n) { return consulta(col, filtros, n); },
  async get() {
    const docs = [...store.keys()].filter(k => k.startsWith(col + '/')).map(k => ({ k, d: store.get(k) }))
      .filter(x => filtros.every(([c, v]) => x.d[c] === v)).slice(0, lim).map(x => snap(ref(col, x.k.split('/')[1])));
    return { docs, empty: !docs.length };
  }
});
const gravar = (r, d, merge) => store.set(r.path, merge ? Object.assign({}, store.get(r.path) || {}, d) : d);
const limpo = d => { const o = {}; for (const k of Object.keys(d)) o[k] = d[k] && d[k].__ts ? Date.now() : d[k]; return o; };
const dbFalso = {
  settings() {},
  collection: col => Object.assign(consulta(col), { doc: id => { const r = ref(col, id || 'auto' + (++seq)); return Object.assign(r, { get: async () => snap(r) }); } }),
  getAll: async (...rs) => rs.map(snap),
  batch: () => { const ops = []; return { set: (r, d) => ops.push([r, d]), commit: async () => ops.forEach(([r, d]) => gravar(r, limpo(d))) }; },
  runTransaction: async fn => {
    const ops = [];
    const tx = { get: async x => (x.get ? x.get() : snap(x)), update: (r, d) => ops.push(() => gravar(r, limpo(d), true)), set: (r, d, o) => ops.push(() => gravar(r, limpo(d), !!(o && o.merge))) };
    const res = await fn(tx); ops.forEach(f => f()); return res;
  }
};
const authFalso = {
  verifyIdToken: async () => ({ uid: 'ti1', perfil: 'ti', status: 'ativo' }),
  updateUser: async (uid, up) => { authCalls.push([uid, up]); if (up.email === 'ocupado@x.com') { const e = new Error('x'); e.code = 'auth/email-already-exists'; throw e; } },
  setCustomUserClaims: async () => {}
};
const fakeAdmin = { apps: [], initializeApp() { this.apps.push(1); }, credential: { cert: x => x }, auth: () => authFalso, appCheck: () => ({}),
  firestore: Object.assign(() => dbFalso, { FieldValue: { serverTimestamp: () => ({ __ts: 1 }), increment: n => n }, Timestamp: { fromMillis: x => x, now: () => 0 }, FieldPath: { documentId: () => '__name__' } }) };
const orig = Module._load;
Module._load = function (req, ...r) { return req === 'firebase-admin' ? fakeAdmin : orig.call(this, req, ...r); };
Object.assign(process.env, { FIREBASE_PROJECT_ID: 'x', FIREBASE_CLIENT_EMAIL: 'x@x', FIREBASE_PRIVATE_KEY: 'k', CPF_PEPPER: 'pimenta' });
const { hmac } = require('../api/_lib/admin');

const CPF1 = '52998224725', CPF2 = '11144477735';
const FICHA = { nome: 'Maria Silva', cpf: CPF1, email: 'maria@x.com', unidade: 'hgrs', vinculo: 'CLT', matricula: '52998', matriculaDerivadaDoCpf: true, cidade: 'Salvador' };
function preparar() {
  store.clear(); authCalls.length = 0;
  store.set('usuarios/ti1', { perfil: 'ti', status: 'ativo', nome: 'TI Um' });
  store.set('usuarios/u1', { nome: 'Maria Silva', nomeBusca: 'maria silva', cpfHash: hmac(CPF1), status: 'ativo', perfil: 'usuario', unidade: 'hgrs', vinculo: 'CLT', ferramentas: [] });
  store.set('usuarios/u2', { nome: 'Outra Pessoa', cpfHash: hmac(CPF2), status: 'ativo', perfil: 'usuario', unidade: 'hgrs', vinculo: 'CLT', ferramentas: [] });
  store.set('fichas/u1', Object.assign({}, FICHA));
  store.set('unidades/hgrs', { nome: 'HGRS' }); store.set('unidades/hge', { nome: 'HGE' });
}
const resp = () => ({ h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, json(b) { this.b = b; return this; } });
const chamar = async (arq, req) => { const r = resp(); await require(path.join(__dirname, '../api/_ti', arq))(Object.assign({ headers: { authorization: 'Bearer abc' }, query: {} }, req), r); return r; };
const editar = ficha => chamar('editar.js', { method: 'POST', body: { id: 'u1', ficha } });
const auditorias = () => [...store.entries()].filter(([k]) => k.startsWith('auditoria/')).map(([, v]) => v);

test('editar: altera nome, unidade, e-mail e telefone; mantém usuarios, Auth e auditoria coerentes', async () => {
  preparar();
  const r = await editar(Object.assign({}, FICHA, { nome: 'Maria da Silva', unidade: 'hge', email: 'maria.nova@x.com', telefone: '(71) 99999-1234', matricula: '' }));
  assert.strictEqual(r.c, 200, JSON.stringify(r.b));
  assert.deepStrictEqual(r.b.dados.alterados.sort(), ['email', 'nome', 'telefone', 'unidade']);
  const u = store.get('usuarios/u1'); assert.strictEqual(u.nome, 'Maria da Silva'); assert.strictEqual(u.nomeBusca, 'maria da silva'); assert.strictEqual(u.unidade, 'hge'); assert.strictEqual(u.cpfHash, hmac(CPF1));
  const f = store.get('fichas/u1'); assert.strictEqual(f.telefone, '71999991234'); assert.strictEqual(f.cidade, 'Salvador'); assert.strictEqual(f.matricula, '52998'); assert.strictEqual(f.matriculaDerivadaDoCpf, true);
  assert.deepStrictEqual(authCalls, [['u1', { email: 'maria.nova@x.com', displayName: 'Maria da Silva' }]]);
  const a = auditorias(); assert.strictEqual(a.length, 1); assert.strictEqual(a[0].acao, 'editou_ficha'); assert.strictEqual(a[0].alvo, 'u1'); assert.ok(!JSON.stringify(a[0]).includes('maria.nova'), 'a auditoria não guarda valores');
  assert.strictEqual(r.b.dados.usuario.nome, 'Maria da Silva'); assert.strictEqual(r.b.dados.ficha.email, 'maria.nova@x.com'); assert.ok(!('atualizadoEm' in r.b.dados.ficha));
});

test('editar: sem mudança não grava nada', async () => {
  preparar();
  const r = await editar(Object.assign({}, FICHA, { matricula: '' }));
  assert.strictEqual(r.c, 200); assert.deepStrictEqual(r.b.dados.alterados, []);
  assert.strictEqual(auditorias().length, 0); assert.strictEqual(authCalls.length, 0);
});

test('editar: CPF de outra pessoa, e-mail em uso, campos inválidos e id inexistente', async () => {
  preparar();
  let r = await editar(Object.assign({}, FICHA, { cpf: CPF2 }));
  assert.strictEqual(r.c, 409); assert.ok(r.b.dados.campos.cpf); assert.strictEqual(store.get('usuarios/u1').cpfHash, hmac(CPF1));
  r = await editar(Object.assign({}, FICHA, { email: 'ocupado@x.com' }));
  assert.strictEqual(r.c, 409); assert.ok(r.b.dados.campos.email); assert.strictEqual(store.get('fichas/u1').email, 'maria@x.com');
  r = await editar(Object.assign({}, FICHA, { nome: 'Maria', cpf: '123', unidade: 'nao-existe' }));
  assert.strictEqual(r.c, 400); assert.ok(r.b.dados.campos.nome && r.b.dados.campos.cpf);
  r = await chamar('editar.js', { method: 'POST', body: { id: 'zzz', ficha: FICHA } });
  assert.strictEqual(r.c, 404);
  assert.strictEqual(auditorias().length, 0);
});

test('editar: troca de CPF válido e livre atualiza cpfHash e a matrícula derivada', async () => {
  preparar(); store.delete('usuarios/u2');
  const r = await editar(Object.assign({}, FICHA, { cpf: CPF2, matricula: '' }));
  assert.strictEqual(r.c, 200, JSON.stringify(r.b));
  assert.strictEqual(store.get('usuarios/u1').cpfHash, hmac(CPF2)); assert.strictEqual(store.get('fichas/u1').matricula, CPF2.slice(0, 5));
});

test('ficha: devolve só as 5 ações mais recentes e registra a consulta', async () => {
  preparar();
  for (let i = 0; i < 9; i++) store.set('auditoria/h' + i, { alvo: 'u1', acao: 'aprovou', ator: 'ti1', quando: i });
  const r = await chamar('ficha.js', { method: 'GET', query: { id: 'u1' } });
  assert.strictEqual(r.c, 200, JSON.stringify(r.b));
  assert.strictEqual(r.b.dados.historico.length, 5); assert.strictEqual(r.b.dados.historico[0].ator, 'TI Um');
  assert.strictEqual(r.b.dados.ficha.cpf, CPF1);
  assert.ok(auditorias().some(a => a.acao === 'visualizou_ficha' && a.alvo === 'u1'));
});
