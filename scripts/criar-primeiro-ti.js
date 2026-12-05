'use strict';
/* Cria (ou promove) um usuário TI com CPF + senha. Uso:
     npm run primeiro-ti -- --nome "Nome Sobrenome" --cpf 000.000.000-00 --email nome@dominio.com --senha "SenhaForte123"
   - Se já existir cadastro com esse CPF (ex.: conta antiga do login anônimo), a conta é aproveitada: mantém o uid e ganha e-mail + senha.
   - Se não existir, cria a conta no Firebase Auth e o cadastro.
   Depois é só entrar na tela de login com o CPF e a senha. Serve também para recuperar o acesso da TI. */
require('./_env');
const { db, auth, FieldValue, registrarAuditoria, ajustarContadores, sincronizarClaims, hmac, iniciar } = require('../api/_lib/admin');
const { PRESET } = require('../api/_lib/constantes');
const { normBusca, palavras, dig, cpfValido, emailValido, regraSenha } = require('../api/_lib/validar');

const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; };
(async () => {
  const cpf = dig(arg('--cpf')), email = (arg('--email') || '').trim().toLowerCase(), senha = arg('--senha');
  const uso = 'Uso: npm run primeiro-ti -- --nome "..." --cpf ... --email ... --senha "..."';
  if (!cpfValido(cpf)) throw new Error('Informe um CPF válido com --cpf.\n' + uso);
  if (!emailValido(email)) throw new Error('Informe um e-mail válido com --email.\n' + uso);
  const erroSenha = regraSenha(senha, cpf); if (erroSenha) throw new Error(erroSenha + ' (--senha)\n' + uso);
  iniciar();

  const cpfHash = hmac(cpf), existente = await db().collection('usuarios').where('cpfHash', '==', cpfHash).limit(1).get();
  let uid;
  if (!existente.empty) {
    uid = existente.docs[0].id;
    try { await auth().updateUser(uid, { email, password: senha, disabled: false }); }
    catch (e) {
      if (e.code === 'auth/email-already-exists') throw new Error('Esse e-mail já pertence a outra conta do Firebase Auth.');
      /* cadastro antigo cuja conta no Auth já não existe (ex.: login anônimo apagado): recria a conta com o MESMO uid e reaproveita o cadastro */
      if (e.code === 'auth/user-not-found') {
        try { await auth().createUser({ uid, email, password: senha, displayName: arg('--nome') || 'TI' }); }
        catch (e2) { if (e2.code === 'auth/email-already-exists') throw new Error('Esse e-mail já pertence a outra conta do Firebase Auth.'); throw e2; }
      } else throw e;
    }
  } else {
    try { uid = (await auth().createUser({ email, password: senha, displayName: arg('--nome') || 'TI' })).uid; }
    catch (e) { if (e.code === 'auth/email-already-exists') { uid = (await auth().getUserByEmail(email)).uid; await auth().updateUser(uid, { password: senha, disabled: false }); } else throw e; }
  }

  const ref = db().collection('usuarios').doc(uid), fRef = db().collection('fichas').doc(uid);
  const doc = await db().runTransaction(async tx => {
    const s = await tx.get(ref), antes = s.exists ? s.data() : null;
    const nome = arg('--nome') || (antes && antes.nome) || 'TI';
    const novo = { nome, nomeBusca: normBusca(nome), palavras: palavras(nome), cpfHash, status: 'ativo', perfil: 'ti', ferramentas: PRESET.ti, motivoRecusa: null, atualizadoEm: FieldValue.serverTimestamp() };
    if (antes) tx.update(ref, novo); else tx.set(ref, Object.assign({ unidade: '', vinculo: '', conviteUsado: null, origem: 'script', criadoEm: FieldValue.serverTimestamp() }, novo));
    tx.set(fRef, { nome, cpf, email, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true });
    ajustarContadores(tx, antes ? antes.status : null, 'ativo');
    registrarAuditoria(tx, { ator: uid, alvo: uid, acao: antes ? 'alterou_permissoes' : 'criou_usuario', motivo: 'TI definido por script', detalhes: { origem: 'script' } });
    return novo;
  });
  await sincronizarClaims(uid, doc);
  await auth().revokeRefreshTokens(uid);
  console.log('Pronto: ' + email + ' agora é TI. Entre no site com o CPF e a senha informados.');
})().catch(e => { console.error(e.message || e); process.exit(1); });