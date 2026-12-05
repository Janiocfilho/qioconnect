'use strict';
const { rota, db, auth, ErroHttp, corpoDe, temSenha } = require('./_lib/admin');
const { regraSenha } = require('./_lib/validar');

const mascarar = e => { const [u, d] = String(e).split('@'); return u.slice(0, 2) + '***@' + d; };

/* Troca a senha de acesso (a conta já nasce com senha no cadastro). O e-mail vem SEMPRE da ficha do cadastro (o cliente não escolhe). Mantém o uid. */
module.exports = rota({ metodos: ['GET', 'POST'] }, async (ctx, req) => {
  const [u, f] = await db().getAll(db().collection('usuarios').doc(ctx.uid), db().collection('fichas').doc(ctx.uid));
  if (!u.exists || !f.exists || !f.data().email) throw new ErroHttp(409, 'O seu cadastro não tem e-mail. Procure a TI.');
  if (u.data().status !== 'ativo') throw new ErroHttp(403, 'O acesso ainda não foi liberado.');
  const email = f.data().email;

  if (req.method === 'GET') {
    let conta; try { conta = await auth().getUser(ctx.uid); } catch (e) { conta = null; }
    return { email: mascarar(email), vinculado: temSenha(conta) };
  }
  const senha = corpoDe(req).senha, erro = regraSenha(senha, f.data().cpf);
  if (erro) throw new ErroHttp(400, 'Revise a senha.', { campos: { senha: erro } });
  try { await auth().updateUser(ctx.uid, { email, password: senha, emailVerified: false }); }
  catch (e) {
    if (e.code === 'auth/email-already-exists') throw new ErroHttp(409, 'O e-mail do seu cadastro já está vinculado a outro acesso. Procure a TI.');
    throw e;
  }
  return { email };            /* o navegador usa para renovar a sessão (trocar a senha encerra a sessão anterior) */
});
