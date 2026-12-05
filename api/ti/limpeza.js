'use strict';
const { rota, db, auth, Timestamp, corpoDe } = require('../_lib/admin');

/* Apaga contas anônimas sem cadastro e sem uso há N dias (padrão 30, mínimo 7). Chame de novo com o "proximo" até acabar. */
module.exports = rota({ metodos: ['POST'], ti: true }, async (ctx, req) => {
  const c = corpoDe(req), dias = Math.max(7, Math.min(+c.dias || 30, 365)), corte = Date.now() - dias * 864e5;
  const pagina = await auth().listUsers(1000, typeof c.proximo === 'string' ? c.proximo : undefined);
  const velhos = pagina.users.filter(u => {
    if (u.providerData && u.providerData.length) return false;
    const t = Math.max(Date.parse(u.metadata.creationTime) || 0, Date.parse(u.metadata.lastSignInTime) || 0, Date.parse(u.metadata.lastRefreshTime || '') || 0);
    return t < corte;
  });
  let apagar = [];
  for (let i = 0; i < velhos.length; i += 300) {
    const lote = velhos.slice(i, i + 300);
    const snaps = await db().getAll(...lote.map(u => db().collection('usuarios').doc(u.uid)));
    snaps.forEach((s, j) => { if (!s.exists) apagar.push(lote[j].uid); });
  }
  let apagados = 0;
  for (let i = 0; i < apagar.length; i += 1000) { const r = await auth().deleteUsers(apagar.slice(i, i + 1000)); apagados += r.successCount; }

  const lim = await db().collection('limites').where('expira', '<', Timestamp.now()).limit(300).get();
  if (!lim.empty) { const w = db().batch(); lim.docs.forEach(d => w.delete(d.ref)); await w.commit(); }
  return { examinados: pagina.users.length, apagados, limitesRemovidos: lim.size, proximo: pagina.pageToken || null };
});
