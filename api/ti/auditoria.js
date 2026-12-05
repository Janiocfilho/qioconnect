'use strict';
const { rota, db, Timestamp, FieldPath, ms, codificarCursor, lerCursor, nomesDe } = require('../_lib/admin');

module.exports = rota({ metodos: ['GET'], ti: true }, async (ctx, req) => {
  const limite = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 20);
  let q = db().collection('auditoria').orderBy('quando', 'desc').orderBy(FieldPath.documentId(), 'desc');
  const cur = lerCursor(req.query.cursor);
  if (cur) q = q.startAfter(Timestamp.fromMillis(cur.t), cur.id);
  const snap = await q.limit(limite + 1).get(), docs = snap.docs.slice(0, limite);
  const nomes = await nomesDe(docs.flatMap(d => [d.data().ator, d.data().alvo]));
  const ult = docs[docs.length - 1];
  return {
    itens: docs.map(d => { const x = d.data(); return { id: d.id, quando: ms(x.quando), acao: x.acao, ator: x.ator, atorNome: nomes[x.ator] || '', alvo: x.alvo, alvoNome: nomes[x.alvo] || '', motivo: x.motivo || '', detalhes: x.detalhes || {} }; }),
    proximo: snap.docs.length > limite && ult ? codificarCursor({ t: ms(ult.data().quando) || 0, id: ult.id }) : null
  };
});
