'use strict';
const { rota, db } = require('../_lib/admin');

async function resumo() {
  const s = await db().collection('contadores').doc('resumo').get(), d = s.exists ? s.data() : {};
  const n = v => Math.max(0, +v || 0);
  return { pendentes: n(d.pendentes), ativos: n(d.ativos), recusados: n(d.recusados), desativados: n(d.desativados) };
}

module.exports = rota({ metodos: ['GET'], ti: true }, () => resumo());
module.exports.resumo = resumo;   /* reaproveitado por /api/ti/painel */
