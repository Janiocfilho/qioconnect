'use strict';
const { rota, db, auth, ErroHttp, corpoDe, hmac, limitarChave, ipDe, identidade, temSenha } = require('./_lib/admin');
const { dig, cpfValido } = require('./_lib/validar');

/* Entrada por CPF + senha. O e-mail do cadastro nunca sai do servidor: o servidor acha o uid pelo CPF, confere a senha
   no Firebase Auth e devolve um token personalizado para o navegador entrar na MESMA conta (mesmo uid e permissões). */
module.exports = rota({ metodos: ['POST'], publica: true }, async (ctx, req) => {
  const c = corpoDe(req), cpf = dig(c.cpf), senha = typeof c.senha === 'string' ? c.senha : '';
  if (!cpfValido(cpf) || !senha || senha.length > 200) throw new ErroHttp(400, 'Informe o CPF e a senha.');
  const h = hmac(cpf);
  /* limites (por IP e por CPF, este trava força bruta) e busca da conta rodam juntos: três idas ao Firestore em paralelo, não em fila */
  const [, , q] = await Promise.all([
    limitarChave('ip|' + ipDe(req), 'entrar', 60, 15 * 60e3),
    limitarChave('cpf|' + h, 'entrar', 8, 15 * 60e3),
    db().collection('usuarios').where('cpfHash', '==', h).limit(1).get()
  ]);

  const falha = new ErroHttp(401, 'CPF ou senha incorretos.');
  if (q.empty) throw falha;
  const uid = q.docs[0].id, nome = String(q.docs[0].data().nome || '').slice(0, 120);
  let u; try { u = await auth().getUser(uid); } catch (e) { throw falha; }
  if (u.disabled || !u.email || !temSenha(u)) throw falha;

  const r = await identidade('accounts:signInWithPassword', { email: u.email, password: senha, returnSecureToken: false }, req);
  if (!r.ok) {
    if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL/.test(r.erro)) throw falha;
    if (/TOO_MANY_ATTEMPTS/.test(r.erro)) throw new ErroHttp(429, 'Muitas tentativas. Aguarde um pouco e tente de novo.');
    console.error('[entrar] Identity Toolkit:', r.erro);
    throw new ErroHttp(502, 'Não foi possível entrar agora. Tente novamente em instantes.');
  }
  return { token: await auth().createCustomToken(uid), nome };
});
