'use strict';
/* Exclui de vez uma conta: Firebase Auth + usuarios/{id} + fichas/{id} (e ajusta os contadores).
   Fica um registro em "auditoria" só com o nome e a situação (sem CPF nem dados da ficha), por LGPD e rastreabilidade.
   Regras: só TI; não vale para a própria conta nem para contas com perfil TI (tire o perfil em Permissões antes). */
const { rota, db, auth, FieldValue, ErroHttp, idValido, corpoDe, texto, registrarAuditoria, ajustarContadores } = require('../_lib/admin');

module.exports = rota({ metodos: ['POST'], ti: true }, async (ctx, req) => {
  const c = corpoDe(req), id = c.id, motivo = texto(c.motivo, 300);
  if (!idValido(id)) throw new ErroHttp(400, 'Identificador inválido.');
  if (id === ctx.uid) throw new ErroHttp(400, 'Você não pode excluir a sua própria conta.');

  const uRef = db().collection('usuarios').doc(id), fRef = db().collection('fichas').doc(id);
  const removido = await db().runTransaction(async tx => {
    const s = await tx.get(uRef);
    if (!s.exists) throw new ErroHttp(404, 'Cadastro não encontrado. Atualize a lista.');
    const d = s.data();
    if (d.perfil === 'ti') throw new ErroHttp(409, 'Esta conta tem perfil TI. Mude o perfil em Permissões de acesso antes de excluir.');
    tx.delete(uRef);
    tx.delete(fRef);
    ajustarContadores(tx, d.status, null);
    registrarAuditoria(tx, { ator: ctx.uid, alvo: id, acao: 'excluiu', motivo: motivo || null, detalhes: { nome: d.nome || '', status: d.status } });
    return d;
  });

  try { await auth().deleteUser(id); }
  catch (e) {
    if (e.code !== 'auth/user-not-found') {
      console.error('[excluir] falha no Auth', e);
      throw new ErroHttp(502, 'Os dados foram apagados, mas a conta de login não foi removida. Repita a ação.');
    }
  }
  return { excluido: true, nome: removido.nome || '' };
});
