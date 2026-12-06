'use strict';
const crypto = require('crypto');
const { unidadeExiste, rota, db, auth, Timestamp, FieldValue, FieldPath, ErroHttp, corpoDe, texto, hmac, ms, codificarCursor, lerCursor, usuarioPublico, registrarAuditoria, ajustarContadores, sincronizarClaims, ferramentasAtivas } = require('../_lib/admin');
const { STATUS, PRESET, VINCULOS } = require('../_lib/constantes');
const { dig, cpfValido, emailValido, normBusca, palavras } = require('../_lib/validar');

async function buscar(q, limite) {
  const col = db().collection('usuarios');
  let docs = [];
  if (/^[\d.\-\s]+$/.test(q)) {                       /* só dígitos: busca por CPF completo */
    const c = dig(q);
    if (c.length === 11 && cpfValido(c)) docs = (await col.where('cpfHash', '==', hmac(c)).limit(limite).get()).docs;
  } else {
    const t = normBusca(q);
    if (t.length >= 2) {
      const consultas = [col.where('nomeBusca', '>=', t).where('nomeBusca', '<', t + '\uf8ff').limit(limite).get()];
      if (!t.includes(' ')) consultas.push(col.where('palavras', 'array-contains', t).limit(limite).get());
      const mapa = new Map();
      (await Promise.all(consultas)).forEach(s => s.docs.forEach(d => mapa.set(d.id, d)));
      docs = [...mapa.values()];
    }
  }
  docs.sort((a, b) => (ms(b.data().criadoEm) || 0) - (ms(a.data().criadoEm) || 0));
  return { itens: docs.slice(0, limite).map(d => usuarioPublico(d.id, d.data())), proximo: null };
}

async function listar(req) {
  const q = texto(req.query.q, 80), limite = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 20);
  if (q) return buscar(q, limite);
  const status = req.query.status || 'pendente';
  if (!STATUS.includes(status)) throw new ErroHttp(400, 'Situação inválida.');
  let query = db().collection('usuarios').where('status', '==', status).orderBy('criadoEm', 'desc').orderBy(FieldPath.documentId(), 'desc');
  const cur = lerCursor(req.query.cursor);
  if (cur) query = query.startAfter(Timestamp.fromMillis(cur.t), cur.id);
  const snap = await query.limit(limite + 1).get(), docs = snap.docs.slice(0, limite);
  const ult = docs[docs.length - 1];
  return { itens: docs.map(d => usuarioPublico(d.id, d.data())), proximo: snap.docs.length > limite && ult ? codificarCursor({ t: ms(ult.data().criadoEm) || 0, id: ult.id }) : null };
}

/* TI cria um acesso: conta real no Firebase Auth (e-mail + senha aleatória que ninguém conhece). A pessoa define a
   própria senha em "Esqueci minha senha" na tela de entrada (o link vai ao e-mail informado). */
async function criar(ctx, req) {
  const c = corpoDe(req), nome = texto(c.nome, 120), unidade = texto(c.unidade, 40), vinculo = texto(c.vinculo, 40);
  const cpf = dig(c.cpf), email = texto(c.email, 254).toLowerCase();
  const campos = {};
  if (nome.split(' ').length < 2) campos.nome = 'Informe o nome e o sobrenome.';
  if (!cpfValido(cpf)) campos.cpf = 'CPF inválido.';
  if (!emailValido(email)) campos.email = 'E-mail inválido.';
  if (!VINCULOS.includes(vinculo)) campos.vinculo = 'Selecione o vínculo.';
  if (c.perfil && c.perfil !== 'usuario') campos.perfil = 'O perfil TI é dado depois, em Permissões.';
  if (!/^[a-z0-9-]{2,40}$/.test(unidade) || !(await unidadeExiste(unidade))) campos.unidade = 'Unidade não encontrada.';
  const ativas = await ferramentasAtivas();
  let ferramentas = Array.isArray(c.ferramentas) ? [...new Set(c.ferramentas.map(String))] : PRESET.usuario.filter(f => ativas.includes(f));
  if (ferramentas.some(f => !ativas.includes(f))) campos.ferramentas = 'Ferramenta inexistente.';
  if (Object.keys(campos).length) throw new ErroHttp(400, 'Revise os campos.', { campos });

  const cpfHash = hmac(cpf);
  if (!(await db().collection('usuarios').where('cpfHash', '==', cpfHash).limit(1).get()).empty) throw new ErroHttp(409, 'Já existe um cadastro com este CPF.', { campos: { cpf: 'CPF já cadastrado.' } });

  let id;
  try { id = (await auth().createUser({ email, password: crypto.randomBytes(24).toString('base64url') + 'aA1', displayName: nome, emailVerified: false })).uid; }
  catch (e) {
    if (e.code === 'auth/email-already-exists') throw new ErroHttp(409, 'Revise os campos.', { campos: { email: 'Este e-mail já está em uso.' } });
    throw e;
  }
  const ref = db().collection('usuarios').doc(id), fRef = db().collection('fichas').doc(id);
  const usuario = { nome, nomeBusca: normBusca(nome), palavras: palavras(nome), cpfHash, status: 'ativo', perfil: 'usuario', unidade, vinculo, ferramentas, motivoRecusa: null, conviteUsado: null, origem: 'manual', criadoPor: ctx.uid, criadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() };
  try {
    await db().runTransaction(async tx => {
      tx.set(ref, usuario);
      tx.set(fRef, { nome, cpf, email, unidade, vinculo, atualizadoEm: FieldValue.serverTimestamp() });
      ajustarContadores(tx, null, 'ativo');
      registrarAuditoria(tx, { ator: ctx.uid, alvo: id, acao: 'criou_usuario', detalhes: { unidade, vinculo, ferramentas } });
    });
    await sincronizarClaims(id, usuario);
  } catch (e) { try { await auth().deleteUser(id); } catch (e2) { /* segue */ } throw e; }
  return { id };
}

module.exports = rota({ metodos: ['GET', 'POST'], ti: true }, (ctx, req) => req.method === 'GET' ? listar(req) : criar(ctx, req));
module.exports.listar = listar;   /* reaproveitado por /api/ti/painel */
