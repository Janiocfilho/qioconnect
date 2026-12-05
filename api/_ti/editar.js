'use strict';
const { rota, db, auth, FieldValue, ErroHttp, corpoDe, idValido, hmac, usuarioPublico, registrarAuditoria } = require('../_lib/admin');
const { validarFicha, normBusca, palavras } = require('../_lib/validar');

/* TI edita as informações da ficha. Mantém coerentes: usuarios (nome, busca, CPF, unidade, vínculo) e o Firebase Auth
   (e-mail e nome de exibição). O CPF é só o identificador de entrada: a senha não muda. A auditoria guarda QUAIS campos
   mudaram, nunca os valores (a ficha tem dados pessoais). */
module.exports = rota({ metodos: ['POST'], ti: true }, async (ctx, req) => {
  const c = corpoDe(req), id = c.id;
  if (!idValido(id)) throw new ErroHttp(400, 'Identificador inválido.');
  const { ficha, erros } = validarFicha(c.ficha, { edicao: true });
  if (Object.keys(erros).length) throw new ErroHttp(400, 'Revise os campos destacados.', { campos: erros });

  const uRef = db().collection('usuarios').doc(id), fRef = db().collection('fichas').doc(id);
  const [u, f, un] = await db().getAll(uRef, fRef, db().collection('unidades').doc(ficha.unidade));
  if (!u.exists) throw new ErroHttp(404, 'Cadastro não encontrado.');
  if (!un.exists) throw new ErroHttp(400, 'Revise os campos destacados.', { campos: { unidade: 'Unidade não encontrada.' } });

  const atual = u.data(), antes = f.exists ? f.data() : {};
  const alterados = Object.keys(ficha).filter(k => typeof ficha[k] !== 'boolean' && String(antes[k] == null ? '' : antes[k]) !== String(ficha[k]));
  if (!alterados.length && ficha.matriculaDerivadaDoCpf === (antes.matriculaDerivadaDoCpf === true)) {
    const igual = Object.assign({}, antes); delete igual.atualizadoEm;
    return { alterados: [], ficha: igual, usuario: usuarioPublico(id, atual) };
  }

  const cpfHash = hmac(ficha.cpf), mudouCpf = cpfHash !== atual.cpfHash;
  const mudouEmail = ficha.email !== String(antes.email || ''), mudouNome = ficha.nome !== String(atual.nome || '');
  const msgCpf = 'Já existe um cadastro com este CPF.';
  if (mudouCpf) {
    const dup = await db().collection('usuarios').where('cpfHash', '==', cpfHash).limit(3).get();
    if (dup.docs.some(d => d.id !== id)) throw new ErroHttp(409, 'Revise os campos destacados.', { campos: { cpf: msgCpf } });
  }

  /* Firebase Auth primeiro (o e-mail pode já estar em uso); se o banco falhar depois, volta o e-mail antigo */
  const emailAntigo = String(antes.email || '');
  let authAlterado = false;
  if (mudouEmail || mudouNome) {
    const up = {}; if (mudouEmail) up.email = ficha.email; if (mudouNome) up.displayName = ficha.nome;
    try { await auth().updateUser(id, up); authAlterado = true; }
    catch (e) {
      if (e.code === 'auth/email-already-exists') throw new ErroHttp(409, 'Revise os campos destacados.', { campos: { email: 'Este e-mail já está em uso em outro cadastro.' } });
      if (e.code !== 'auth/user-not-found') throw e;
    }
  }

  try {
    await db().runTransaction(async tx => {
      const cur = await tx.get(uRef);
      const dup = mudouCpf ? await tx.get(db().collection('usuarios').where('cpfHash', '==', cpfHash).limit(3)) : null;
      if (!cur.exists) throw new ErroHttp(404, 'Cadastro não encontrado.');
      if (dup && dup.docs.some(d => d.id !== id)) throw new ErroHttp(409, 'Revise os campos destacados.', { campos: { cpf: msgCpf } });
      tx.update(uRef, { nome: ficha.nome, nomeBusca: normBusca(ficha.nome), palavras: palavras(ficha.nome), cpfHash, unidade: ficha.unidade, vinculo: ficha.vinculo, atualizadoEm: FieldValue.serverTimestamp() });
      tx.set(fRef, Object.assign({}, ficha, { atualizadoEm: FieldValue.serverTimestamp() }), { merge: true });
      registrarAuditoria(tx, { ator: ctx.uid, alvo: id, acao: 'editou_ficha', detalhes: { campos: alterados } });
    });
  } catch (e) {
    if (authAlterado && mudouEmail && emailAntigo) { try { await auth().updateUser(id, { email: emailAntigo }); } catch (e2) { console.error('[editar] voltar e-mail', e2); } }
    throw e;
  }

  const nova = Object.assign({}, antes, ficha); delete nova.atualizadoEm;
  return { alterados, ficha: nova, usuario: usuarioPublico(id, Object.assign({}, atual, { nome: ficha.nome, unidade: ficha.unidade, vinculo: ficha.vinculo })) };
});
