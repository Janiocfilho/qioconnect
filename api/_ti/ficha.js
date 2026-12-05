'use strict';
const { rota, db, ErroHttp, idValido, ms, usuarioPublico, registrarAuditoria, nomesDe } = require('../_lib/admin');

const HISTORICO = 5;   /* só as ações mais recentes aparecem na ficha */

module.exports = rota({ metodos: ['GET'], ti: true }, async (ctx, req) => {
  const id = req.query.id;
  if (!idValido(id)) throw new ErroHttp(400, 'Identificador inválido.');
  /* cadastro e histórico são independentes: buscados ao mesmo tempo */
  const [[u, f], h] = await Promise.all([
    db().getAll(db().collection('usuarios').doc(id), db().collection('fichas').doc(id)),
    db().collection('auditoria').where('alvo', '==', id).orderBy('quando', 'desc').limit(HISTORICO).get()
  ]);
  if (!u.exists) throw new ErroHttp(404, 'Cadastro não encontrado.');

  /* o registro de "ficha consultada" e os nomes de quem agiu também andam juntos */
  const w = db().batch();
  registrarAuditoria(w, { ator: ctx.uid, alvo: id, acao: 'visualizou_ficha' });
  const [nomes] = await Promise.all([nomesDe(h.docs.map(d => d.data().ator)), w.commit()]);
  const historico = h.docs.map(d => { const x = d.data(); return { quando: ms(x.quando), acao: x.acao, ator: nomes[x.ator] || '', motivo: x.motivo || '' }; });

  let ficha = null;
  if (f.exists) { ficha = Object.assign({}, f.data()); delete ficha.atualizadoEm; }
  return { usuario: usuarioPublico(id, u.data()), ficha, historico };
});
