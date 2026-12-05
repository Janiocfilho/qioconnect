'use strict';
const { rota, db, ErroHttp, idValido, corpoDe, registrarAuditoria } = require('../_lib/admin');

module.exports = rota({ metodos: ['POST'], ti: true }, async (ctx, req) => {
  const ids = [...new Set(Array.isArray(corpoDe(req).ids) ? corpoDe(req).ids : [])];
  if (!ids.length || ids.length > 100 || !ids.every(idValido)) throw new ErroHttp(400, 'Informe de 1 a 100 cadastros.');
  const snaps = await db().getAll(...ids.map(i => db().collection('fichas').doc(i)));
  const w = db().batch(), out = [];
  snaps.forEach(s => {
    if (!s.exists) return;
    const ficha = Object.assign({}, s.data()); delete ficha.atualizadoEm;
    out.push({ id: s.id, ficha });
    registrarAuditoria(w, { ator: ctx.uid, alvo: s.id, acao: 'exportou_ficha' });
  });
  if (out.length) await w.commit();
  return out;
});
