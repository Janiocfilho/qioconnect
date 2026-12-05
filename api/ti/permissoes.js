'use strict';
const { rota, db, FieldValue, ErroHttp, idValido, corpoDe, texto, registrarAuditoria, sincronizarClaims, ferramentasAtivas } = require('../_lib/admin');
const { PERFIS } = require('../_lib/constantes');

module.exports = rota({ metodos: ['POST'], ti: true }, async (ctx, req) => {
  const c = corpoDe(req), id = c.id, perfil = c.perfil, motivo = texto(c.motivo, 200);
  if (!idValido(id)) throw new ErroHttp(400, 'Identificador inválido.');
  if (!PERFIS.includes(perfil)) throw new ErroHttp(400, 'Perfil inválido.');
  if (motivo.length < 3) throw new ErroHttp(400, 'Informe o motivo da alteração.');
  if (!Array.isArray(c.ferramentas) || c.ferramentas.length > 20) throw new ErroHttp(400, 'Lista de ferramentas inválida.');
  const ferramentas = [...new Set(c.ferramentas.map(String))], ativas = await ferramentasAtivas();
  if (ferramentas.some(f => !ativas.includes(f))) throw new ErroHttp(400, 'Há ferramenta inexistente na lista.');
  if (id === ctx.uid && perfil !== 'ti') throw new ErroHttp(400, 'Você não pode tirar o seu próprio perfil de TI.');

  const ref = db().collection('usuarios').doc(id);
  const { depois } = await db().runTransaction(async tx => {
    const s = await tx.get(ref);
    if (!s.exists) throw new ErroHttp(404, 'Usuário não encontrado.');
    const d = s.data();
    if (d.status !== 'ativo') throw new ErroHttp(409, 'Só é possível alterar permissões de usuários ativos.');
    tx.update(ref, { perfil, ferramentas, atualizadoEm: FieldValue.serverTimestamp() });
    registrarAuditoria(tx, { ator: ctx.uid, alvo: id, acao: 'alterou_permissoes', motivo, detalhes: { perfilAntes: d.perfil, perfilDepois: perfil, ferramentasAntes: d.ferramentas || [], ferramentasDepois: ferramentas } });
    return { antes: d, depois: Object.assign({}, d, { perfil, ferramentas }) };
  });

  await sincronizarClaims(id, depois);
  /* rebaixamento vale na hora: toda rota da TI confere o Firestore. Não revogamos o token (derrubaria o uid anônimo da pessoa). */
  return {};
});
