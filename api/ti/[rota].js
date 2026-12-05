'use strict';
/* Uma única função da Vercel para todas as rotas /api/ti/* (o plano Hobby aceita no máximo 12 funções).
   Os handlers ficam em api/_ti/ (pasta com "_" não vira função). Cada um continua exigindo perfil TI.
   Os require são explícitos para a Vercel incluir todos os arquivos no pacote. */
const ROTAS = {
  acao: require('../_ti/acao.js'),
  auditoria: require('../_ti/auditoria.js'),
  convites: require('../_ti/convites.js'),
<<<<<<< HEAD
=======
  editar: require('../_ti/editar.js'),
>>>>>>> bbbb7d6 (Painel TI: historico das fichas limitado a 5, botao de editar ficha e carregamento mais rapido)
  excluir: require('../_ti/excluir.js'),
  exportar: require('../_ti/exportar.js'),
  ficha: require('../_ti/ficha.js'),
  limpeza: require('../_ti/limpeza.js'),
  permissoes: require('../_ti/permissoes.js'),
  resumo: require('../_ti/resumo.js'),
  sessao: require('../_ti/sessao.js'),
  usuarios: require('../_ti/usuarios.js')
};

module.exports = async (req, res) => {
  const nome = String((req.query && req.query.rota) || '');
  if (!Object.prototype.hasOwnProperty.call(ROTAS, nome)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({ ok: false, dados: { erro: 'Rota não encontrada.' } });
  }
  return ROTAS[nome](req, res);
};
