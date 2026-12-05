'use strict';
/* Cria unidades, ferramentas e contadores/resumo. Seguro para rodar de novo.
   --recalcular: recontar contadores/resumo a partir dos usuários. */
require('./_env');
const { db, iniciar } = require('../api/_lib/admin');
const { UNIDADES, FERRAMENTAS, STATUS, CAMPO_CONTADOR } = require('../api/_lib/constantes');

(async () => {
  iniciar();
  const existentes = new Set((await db().collection('ferramentas').get()).docs.map(d => d.id));
  const w = db().batch();
  UNIDADES.forEach(u => w.set(db().collection('unidades').doc(u.id), { nome: u.nome }, { merge: true }));
  FERRAMENTAS.forEach(([id, nome], i) => w.set(db().collection('ferramentas').doc(id), Object.assign({ nome, ordem: i + 1 }, existentes.has(id) ? {} : { ativa: true }), { merge: true }));
  await w.commit();
  const ref = db().collection('contadores').doc('resumo');
  if (process.argv.includes('--recalcular')) {
    const o = {};
    for (const s of STATUS) o[CAMPO_CONTADOR[s]] = (await db().collection('usuarios').where('status', '==', s).count().get()).data().count;
    await ref.set(o); console.log('Contadores recalculados:', o);
  } else if (!(await ref.get()).exists) await ref.set({ pendentes: 0, ativos: 0, recusados: 0, desativados: 0 });
  console.log('Pronto: ' + UNIDADES.length + ' unidades e ' + FERRAMENTAS.length + ' ferramentas.');
})().catch(e => { console.error(e.message || e); process.exit(1); });
