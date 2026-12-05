'use strict';
const crypto = require('crypto');
const { rota, db, auth, ErroHttp, corpoDe, hmac, limitarChave, ipDe, identidade, temSenha } = require('./_lib/admin');
const { dig, cpfValido } = require('./_lib/validar');

/* "Esqueci minha senha" (e primeiro acesso de quem foi criado pela TI ou veio do sistema antigo): o Firebase envia o link ao e-mail DO CADASTRO. A resposta é sempre a mesma (não revela quem tem conta). */
module.exports = rota({ metodos: ['POST'], publica: true }, async (ctx, req) => {
  const cpf = dig(corpoDe(req).cpf);
  if (!cpfValido(cpf)) throw new ErroHttp(400, 'Informe um CPF válido.');
  await limitarChave('ip|' + ipDe(req), 'recuperar', 30, 3600e3);
  const h = hmac(cpf);
  await limitarChave('cpf|' + h, 'recuperar', 3, 3600e3);
  try {
    const q = await db().collection('usuarios').where('cpfHash', '==', h).limit(1).get();
    if (!q.empty) {
      let u = await auth().getUser(q.docs[0].id);
      /* conta antiga (do tempo do login anônimo): ainda sem e-mail e senha. Liga o e-mail da ficha com uma senha
         aleatória que ninguém conhece; quem define a senha de verdade é o dono do e-mail, pelo link enviado. */
      if (!u.disabled && !temSenha(u)) {
        const f = await db().collection('fichas').doc(u.uid).get();
        const email = f.exists ? f.data().email : '';
        if (email) {
          try { u = await auth().updateUser(u.uid, { email, password: crypto.randomBytes(24).toString('base64url') + 'aA1', emailVerified: false }); }
          catch (e) { console.error('[recuperar] migrar conta', e.code || e); }
        }
      }
      if (u.email && temSenha(u) && !u.disabled) {
        const r = await identidade('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email: u.email }, req);
        if (!r.ok) console.error('[recuperar] Identity Toolkit:', r.erro);
      }
    }
  } catch (e) { console.error('[recuperar]', e); }
  return {};
});
