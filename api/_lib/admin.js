'use strict';
const admin = require('firebase-admin');
const crypto = require('crypto');
const { FERRAMENTAS, CAMPO_CONTADOR, UNIDADES } = require('./constantes');

class ErroHttp extends Error {
  constructor(status, mensagem, extra) { super(mensagem); this.status = status; this.extra = extra || {}; }
}

let iniciado = false;
function iniciar() {
  if (iniciado || admin.apps.length) { iniciado = true; return; }
  const projectId = process.env.FIREBASE_PROJECT_ID, clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let chave = process.env.FIREBASE_PRIVATE_KEY || '';
  if (!projectId || !clientEmail || !chave) throw new ErroHttp(500, 'Servidor sem as variáveis do Firebase configuradas.');
  chave = chave.replace(/^"|"$/g, '').replace(/\\n/g, '\n');
  admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey: chave }) });
  admin.firestore().settings({ ignoreUndefinedProperties: true });
  iniciado = true;
}
const db = () => { iniciar(); return admin.firestore(); };
const auth = () => { iniciar(); return admin.auth(); };
const FieldValue = admin.firestore.FieldValue, Timestamp = admin.firestore.Timestamp, FieldPath = admin.firestore.FieldPath;

/* ---------- utilidades ---------- */
const ms = t => (t && typeof t.toMillis === 'function' ? t.toMillis() : null);
const idValido = id => typeof id === 'string' && /^[A-Za-z0-9_:-]{1,128}$/.test(id);
const corpoDe = req => (req.body && typeof req.body === 'object' ? req.body : {});
const texto = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const hmac = (valor) => {
  if (!process.env.CPF_PEPPER) throw new ErroHttp(500, 'Servidor sem CPF_PEPPER configurado.');
  return crypto.createHmac('sha256', process.env.CPF_PEPPER).update(valor).digest('hex');
};
const codificarCursor = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function lerCursor(c) {
  if (!c) return null;
  try { const o = JSON.parse(Buffer.from(String(c), 'base64url').toString('utf8')); if (typeof o.t === 'number' && idValido(o.id)) return o; } catch (e) { /* cai no erro */ }
  throw new ErroHttp(400, 'Cursor inválido.');
}
function usuarioPublico(id, d) {
  return { id, nome: d.nome || '', status: d.status, perfil: d.perfil, unidade: d.unidade || '', vinculo: d.vinculo || '', ferramentas: d.ferramentas || [], motivo: d.motivoRecusa || '', origem: d.origem || '', criadoEm: ms(d.criadoEm), atualizadoEm: ms(d.atualizadoEm) };
}

/* ---------- gravações auxiliares (w = transaction ou batch) ---------- */
function registrarAuditoria(w, { ator, alvo, acao, motivo, detalhes }) {
  w.set(db().collection('auditoria').doc(), { quando: FieldValue.serverTimestamp(), ator: ator || null, alvo: alvo || null, acao, motivo: motivo || null, detalhes: detalhes || {} });
}
function ajustarContadores(w, de, para) {
  const up = {};
  if (de && CAMPO_CONTADOR[de]) up[CAMPO_CONTADOR[de]] = FieldValue.increment(-1);
  if (para && CAMPO_CONTADOR[para]) up[CAMPO_CONTADOR[para]] = FieldValue.increment(1);
  if (de !== para && Object.keys(up).length) w.set(db().collection('contadores').doc('resumo'), up, { merge: true });
}
async function sincronizarClaims(uid, d) {
  try { await auth().setCustomUserClaims(uid, { perfil: d.perfil, status: d.status, ferramentas: d.ferramentas || [] }); return true; }
  catch (e) { if (e.code === 'auth/user-not-found') return false; throw e; }
}
async function alterarConta(uid, desativar) {
  try { await auth().updateUser(uid, { disabled: desativar }); if (desativar) await auth().revokeRefreshTokens(uid); }
  catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
}
async function ferramentasAtivas() {
  const s = await db().collection('ferramentas').where('ativa', '==', true).get();
  const ids = s.docs.map(d => d.id);
  return ids.length ? ids : FERRAMENTAS.map(f => f[0]);
}
async function nomesDe(uids) {
  const un = [...new Set(uids.filter(idValido))]; if (!un.length) return {};
  const snaps = await db().getAll(...un.map(u => db().collection('usuarios').doc(u)));
  const o = {}; snaps.forEach(s => { if (s.exists) o[s.id] = s.data().nome || ''; }); return o;
}

/* ---------- limite de tentativas por IP (Firestore, coleção "limites") ---------- */
const ipDe = req => String(req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || 'desconhecido').trim();
const limitarPorIp = (req, nome, max, janelaMs) => limitarChave('ip|' + ipDe(req), nome, max, janelaMs);
async function limitarChave(texto, nome, max, janelaMs) {
  const chave = crypto.createHash('sha256').update(nome + '|' + texto + '|' + (process.env.CPF_PEPPER || '')).digest('hex').slice(0, 40);
  const ref = db().collection('limites').doc(chave), agora = Date.now();
  const ok = await db().runTransaction(async tx => {
    const s = await tx.get(ref), d = s.exists ? s.data() : null;
    if (!d || d.fim <= agora) { tx.set(ref, { n: 1, fim: agora + janelaMs, expira: Timestamp.fromMillis(agora + janelaMs) }); return true; }
    if (d.n >= max) return false;
    tx.update(ref, { n: FieldValue.increment(1) }); return true;
  });
  if (!ok) throw new ErroHttp(429, 'Muitas tentativas. Aguarde um pouco e tente de novo.');
}

/* ---------- Identity Toolkit (REST): verificar senha e enviar o e-mail de redefinição ---------- */
const CHAVE_WEB_PADRAO = 'AIzaSyBk3ICI85yEH0nBYxgr917LRg46nfcWY5A';   /* chave web do app (pública); sobrescreva com FIREBASE_API_KEY */
async function identidade(metodo, corpo, req) {
  const chave = process.env.FIREBASE_API_KEY || CHAVE_WEB_PADRAO;
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/' + metodo + '?key=' + chave, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://' + (req.headers.host || 'localhost') + '/' },
    body: JSON.stringify(corpo)
  });
  let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  return { ok: r.ok, erro: (j.error && j.error.message) || '', dados: j };
}
const temSenha = u => !!(u && u.providerData && u.providerData.some(p => p.providerId === 'password'));

/* ---------- autenticação ---------- */
async function verificarAppCheck(req) {
  const t = req.headers['x-firebase-appcheck'];
  if (!t) throw new ErroHttp(401, 'Verificação do aplicativo ausente.');
  try { iniciar(); await admin.appCheck().verifyToken(String(t)); } catch (e) { throw new ErroHttp(401, 'Verificação do aplicativo inválida.'); }
}
/* Leituras (GET) do painel TI repetidas com o mesmo token em poucos segundos (trocar de aba, "carregar mais") reaproveitam a
   verificação anterior: poupa a checagem de revogação no Auth e a leitura do perfil no Firestore. Dura segundos e vive só
   nesta instância; gravações (POST) sempre verificam de novo. Uma desativação pode levar até CACHE_TI_MS para valer nas leituras. */
const CACHE_TI_MS = 15000, cacheTi = new Map();
async function autenticar(req, op) {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.authorization || '');
  if (!m) throw new ErroHttp(401, 'Sessão ausente. Entre novamente.');
  if (process.env.APPCHECK_ENFORCE === 'true') await verificarAppCheck(req);
  const usaCache = op.ti && !op.ferramenta && req.method === 'GET';
  if (usaCache) { const c = cacheTi.get(m[1]); if (c && c.ate > Date.now()) return c.ctx; cacheTi.delete(m[1]); }
  let t;
  try { t = await auth().verifyIdToken(m[1], true); }
  catch (e) { throw new ErroHttp(401, 'Sessão inválida ou encerrada. Entre novamente.'); }
  if (op.ti) {
    if (t.perfil !== 'ti' || t.status !== 'ativo') throw new ErroHttp(403, 'Acesso restrito à TI.');
    const s = await db().collection('usuarios').doc(t.uid).get();   /* a fonte da verdade é o Firestore, não só o token */
    if (!s.exists || s.data().perfil !== 'ti' || s.data().status !== 'ativo') throw new ErroHttp(403, 'Acesso restrito à TI.');
  }
  if (op.ferramenta) {
    const f = Array.isArray(t.ferramentas) ? t.ferramentas : [];
    if (t.status !== 'ativo' || (t.perfil !== 'ti' && !f.includes(op.ferramenta))) throw new ErroHttp(403, 'Você não tem acesso a esta ferramenta.');
  }
  const ctx = { uid: t.uid, token: t };
  if (usaCache) {
    const agora = Date.now();
    if (cacheTi.size >= 200) for (const [k, v] of cacheTi) if (v.ate <= agora) cacheTi.delete(k);
    if (cacheTi.size < 200) cacheTi.set(m[1], { ate: agora + CACHE_TI_MS, ctx });
  }
  return ctx;
}

/* rota({ metodos, ti?, ferramenta?, publica?, opcional? }, async (ctx, req) => dados).
   publica: sem token (entrar/recuperar). opcional: aceita com ou sem token (cadastro novo x reenvio); ctx.uid = null sem token. */
function rota(op, fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!op.metodos.includes(req.method)) { res.setHeader('Allow', op.metodos.join(', ')); throw new ErroHttp(405, 'Método não permitido.'); }
      iniciar();
      const semToken = { uid: null, token: null };
      const ctx = op.publica ? semToken : op.opcional ? (req.headers.authorization ? await autenticar(req, op) : semToken) : await autenticar(req, op);
      const dados = await fn(ctx, req);
      res.status(200).json({ ok: true, dados: dados == null ? {} : dados });
    } catch (e) {
      if (e instanceof ErroHttp) return res.status(e.status).json({ ok: false, dados: Object.assign({ erro: e.message }, e.extra) });
      console.error('[api]', req.url, e);
      res.status(500).json({ ok: false, dados: { erro: 'Erro interno do servidor. Tente novamente.' } });
    }
  };
}

/* a unidade vale se está no Firestore OU na lista embutida (o banco pode ainda não ter sido semeado) */
const unidadeExiste = async id => /^[a-z0-9-]{2,40}$/.test(String(id || '')) && (UNIDADES.some(u => u.id === id) || (await db().collection('unidades').doc(id).get()).exists);

module.exports = { unidadeExiste, admin, ErroHttp, db, auth, FieldValue, Timestamp, FieldPath, rota, ms, idValido, corpoDe, texto, hmac, codificarCursor, lerCursor, usuarioPublico, registrarAuditoria, ajustarContadores, sincronizarClaims, alterarConta, ferramentasAtivas, nomesDe, limitarPorIp, limitarChave, ipDe, identidade, temSenha, iniciar };
