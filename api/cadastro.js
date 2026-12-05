'use strict';
const { rota, db, auth, FieldValue, ErroHttp, corpoDe, hmac, ajustarContadores, registrarAuditoria, sincronizarClaims, limitarPorIp } = require('./_lib/admin');
const { validarFicha, regraSenha, normalizarCodigo, codigoValido, palavras, normBusca } = require('./_lib/validar');

/* Cadastro. Duas situações:
   - SEM token (pessoa nova): exige a senha; cria a conta no Firebase Auth (e-mail da ficha + senha) e o cadastro.
   - COM token (cadastro recusado que está sendo corrigido): reaproveita a conta; a senha não muda. */
module.exports = rota({ metodos: ['POST'], opcional: true }, async (ctx, req) => {
  const corpo = corpoDe(req);
  const { ficha, erros } = validarFicha(corpo);
  const novo = !ctx.uid;

  let codigo = '';
  if (corpo.codigoConvite != null && String(corpo.codigoConvite).trim() !== '') {
    codigo = normalizarCodigo(corpo.codigoConvite);
    if (!codigoValido(codigo)) erros.codigoConvite = 'Código de convite inválido.';
  }
  if (novo) { const m = regraSenha(corpo.senha, ficha.cpf); if (m) erros.senha = m; }
  if (Object.keys(erros).length) throw new ErroHttp(400, 'Revise os campos destacados.', { campos: erros });

  await limitarPorIp(req, 'cadastro', +process.env.LIMITE_CADASTRO_HORA || 30, 3600e3);

  const un = await db().collection('unidades').doc(ficha.unidade).get();
  if (!un.exists) throw new ErroHttp(400, 'Revise os campos destacados.', { campos: { unidade: 'Unidade não encontrada.' } });

  const cpfHash = hmac(ficha.cpf);
  const msgCpf = 'Já existe um cadastro com este CPF. Entre com o CPF e a senha; se esqueceu a senha, use "Esqueci minha senha".';

  /* pessoa nova: confere o CPF e cria a conta (uid) antes da transação */
  let uid = ctx.uid, criou = false;
  if (novo) {
    const dup = await db().collection('usuarios').where('cpfHash', '==', cpfHash).limit(1).get();
    if (!dup.empty) throw new ErroHttp(409, msgCpf, { duplicado: true });
    try { uid = (await auth().createUser({ email: ficha.email, password: corpo.senha, displayName: ficha.nome, emailVerified: false })).uid; criou = true; }
    catch (e) {
      if (e.code === 'auth/email-already-exists') throw new ErroHttp(409, 'Revise os campos destacados.', { campos: { email: 'Este e-mail já está em uso em outro cadastro.' }, duplicado: true });
      throw e;
    }
  }

  const uRef = db().collection('usuarios').doc(uid), fRef = db().collection('fichas').doc(uid);
  const cRef = codigo ? db().collection('convites').doc(codigo) : null;

  try {
    const status = await db().runTransaction(async tx => {
      const atual = await tx.get(uRef);
      const dup = await tx.get(db().collection('usuarios').where('cpfHash', '==', cpfHash).limit(3));
      const cs = cRef ? await tx.get(cRef) : null;

      if (atual.exists && atual.data().status !== 'recusado') throw new ErroHttp(409, 'Você já tem um cadastro (' + atual.data().status + ').', { duplicado: true });
      if (dup.docs.some(d => d.id !== uid)) throw new ErroHttp(409, msgCpf, { duplicado: true });
      if (cs) {
        const c = cs.exists ? cs.data() : null;
        if (!c || c.usadoPor || !c.expiraEm || c.expiraEm.toMillis() < Date.now()) throw new ErroHttp(400, 'Revise os campos destacados.', { campos: { codigoConvite: 'Convite inválido, expirado ou já usado.' } });
      }
      const novoStatus = cs ? 'ativo' : 'pendente';
      const reenvio = atual.exists;
      const usuario = {
        nome: ficha.nome, nomeBusca: normBusca(ficha.nome), palavras: palavras(ficha.nome),
        status: novoStatus, perfil: 'usuario', unidade: ficha.unidade, vinculo: ficha.vinculo,
        ferramentas: cs ? (cs.data().ferramentasIniciais || []) : [],
        motivoRecusa: null, conviteUsado: cs ? codigo : null, cpfHash,
        criadoEm: reenvio ? atual.data().criadoEm : FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp()
      };
      tx.set(uRef, usuario);
      tx.set(fRef, Object.assign({}, ficha, { atualizadoEm: FieldValue.serverTimestamp() }));
      if (cs) tx.update(cRef, { usadoPor: uid, usadoEm: FieldValue.serverTimestamp() });
      ajustarContadores(tx, reenvio ? atual.data().status : null, novoStatus);
      registrarAuditoria(tx, { ator: uid, alvo: uid, acao: 'cadastro_enviado', detalhes: { reenvio, convite: !!cs } });
      ctx._usuario = usuario;
      return novoStatus;
    });
    await sincronizarClaims(uid, ctx._usuario);
    return { status };
  } catch (e) {
    if (criou) { try { await auth().deleteUser(uid); } catch (e2) { console.error('[cadastro] deleteUser', e2); } }   /* não deixa conta órfã */
    throw e;
  }
});
