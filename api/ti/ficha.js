'use strict';
const { rota, db, ErroHttp, idValido, ms, usuarioPublico, registrarAuditoria, nomesDe } = require('../_lib/admin');

module.exports = rota({ metodos: ['GET'], ti: true }, async (ctx, req) => {
  const id = req.query.id;
  if (!idValido(id)) throw new ErroHttp(400, 'Identificador inválido.');
  const [u, f] = await db().getAll(db().collection('usuarios').doc(id), db().collection('fichas').doc(id));
  if (!u.exists) throw new ErroHttp(404, 'Cadastro não encontrado.');
  const h = await db().collection('auditoria').where('alvo', '==', id).orderBy('quando', 'desc').limit(30).get();
  const nomes = await nomesDe(h.docs.map(d => d.data().ator));
  const historico = h.docs.map(d => { const x = d.data(); return { quando: ms(x.quando), acao: x.acao, ator: nomes[x.ator] || '', motivo: x.motivo || '' }; });

  const w = db().batch();
  registrarAuditoria(w, { ator: ctx.uid, alvo: id, acao: 'visualizou_ficha' });
  await w.commit();

  let ficha = null;
  if (f.exists) { ficha = Object.assign({}, f.data()); delete ficha.atualizadoEm; }
  return { usuario: usuarioPublico(id, u.data()), ficha, historico };
});
