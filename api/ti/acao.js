'use strict';
const { rota, db, FieldValue, ErroHttp, idValido, corpoDe, texto, registrarAuditoria, ajustarContadores, sincronizarClaims, alterarConta } = require('../_lib/admin');
const { PRESET } = require('../_lib/constantes');

const TRANSICOES = {
  aprovar: { de: ['pendente', 'recusado'], para: 'ativo', audit: 'aprovou' },
  recusar: { de: ['pendente'], para: 'recusado', audit: 'recusou' },
  desativar: { de: ['ativo'], para: 'desativado', audit: 'desativou' },
  reativar: { de: ['desativado'], para: 'ativo', audit: 'reativou' }
};

module.exports = rota({ metodos: ['POST'], ti: true }, async (ctx, req) => {
  const c = corpoDe(req), id = c.id, acao = c.acao, motivo = texto(c.motivo, 300), T = TRANSICOES[acao];
  if (!idValido(id)) throw new ErroHttp(400, 'Identificador inválido.');
  if (!T) throw new ErroHttp(400, 'Ação inválida.');
  if (acao === 'recusar' && motivo.length < 3) throw new ErroHttp(400, 'Informe o motivo da recusa.');
  if (id === ctx.uid && (acao === 'desativar' || acao === 'recusar')) throw new ErroHttp(400, 'Você não pode fazer isso com a sua própria conta.');

  const ref = db().collection('usuarios').doc(id);
  const dados = await db().runTransaction(async tx => {
    const s = await tx.get(ref);
    if (!s.exists) throw new ErroHttp(404, 'Cadastro não encontrado.');
    const d = s.data();
    if (d.status === T.para) return d;                       /* já está assim: só refaz a sincronização com o Auth */
    if (!T.de.includes(d.status)) throw new ErroHttp(409, 'Esta ação não vale para um cadastro ' + d.status + '. Atualize a lista.');
    const novo = { status: T.para, motivoRecusa: acao === 'recusar' ? motivo : null, atualizadoEm: FieldValue.serverTimestamp() };
    if (T.para === 'ativo' && (!d.ferramentas || !d.ferramentas.length)) novo.ferramentas = (PRESET[d.perfil] || PRESET.usuario).slice();
    tx.update(ref, novo);
    ajustarContadores(tx, d.status, T.para);
    registrarAuditoria(tx, { ator: ctx.uid, alvo: id, acao: T.audit, motivo: motivo || null, detalhes: { de: d.status, para: T.para } });
    return Object.assign({}, d, { status: T.para, ferramentas: novo.ferramentas || d.ferramentas });
  });

  try {
    await sincronizarClaims(id, dados);
    if (acao === 'desativar') await alterarConta(id, true);   /* disabled + revokeRefreshTokens */
    if (acao === 'reativar') await alterarConta(id, false);
  } catch (e) {
    console.error('[acao] falha no Auth', e);
    throw new ErroHttp(502, 'A situação foi salva, mas a sessão do usuário não foi atualizada. Repita a ação.');
  }
  return { status: T.para };
});
