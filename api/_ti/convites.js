'use strict';
const { rota, db, FieldValue, Timestamp, ErroHttp, corpoDe, registrarAuditoria, ferramentasAtivas } = require('../_lib/admin');
const { PRESET } = require('../_lib/constantes');
const { gerarCodigo, formatarCodigo } = require('../_lib/validar');

module.exports = rota({ metodos: ['POST'], ti: true }, async (ctx, req) => {
  const c = corpoDe(req);
  if (c.perfilInicial && c.perfilInicial !== 'usuario') throw new ErroHttp(400, 'Convites só criam o perfil de usuário. O perfil TI é dado depois, em Permissões.');
  const ativas = await ferramentasAtivas();
  const ferramentas = Array.isArray(c.ferramentasIniciais) ? [...new Set(c.ferramentasIniciais.map(String))] : PRESET.usuario.filter(f => ativas.includes(f));
  if (ferramentas.some(f => !ativas.includes(f))) throw new ErroHttp(400, 'Há ferramenta inexistente na lista.');
  const agora = Date.now(), max = agora + 30 * 864e5;
  const exp = c.expiraEm == null ? agora + 7 * 864e5 : (typeof c.expiraEm === 'number' ? c.expiraEm : Date.parse(c.expiraEm));
  if (!Number.isFinite(exp) || exp <= agora || exp > max) throw new ErroHttp(400, 'A validade deve ser futura e de no máximo 30 dias.');

  for (let i = 0; i < 5; i++) {
    const codigo = gerarCodigo(), ref = db().collection('convites').doc(codigo);
    try {
      await ref.create({ perfilInicial: 'usuario', ferramentasIniciais: ferramentas, expiraEm: Timestamp.fromMillis(exp), usadoPor: null, criadoPor: ctx.uid, criadoEm: FieldValue.serverTimestamp() });
    } catch (e) { if (e.code === 6 || /ALREADY_EXISTS/.test(String(e.message))) continue; throw e; }
    const w = db().batch();
    registrarAuditoria(w, { ator: ctx.uid, acao: 'criou_convite', detalhes: { final: codigo.slice(-4), ferramentas, expiraEm: exp } });
    await w.commit();
    return { codigo: formatarCodigo(codigo), expiraEm: exp };
  }
  throw new ErroHttp(500, 'Não foi possível gerar o código. Tente de novo.');
});
