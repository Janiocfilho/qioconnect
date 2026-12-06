'use strict';
/* Carga inicial do Painel TI em UMA chamada: confirma o perfil, traz os contadores e a primeira página da lista.
   Antes eram três chamadas (sessao, resumo, usuarios), cada uma repetindo a verificação do token e a leitura do perfil. */
const { rota } = require('../_lib/admin');
const { resumo } = require('./resumo.js');
const { listar } = require('./usuarios.js');

module.exports = rota({ metodos: ['GET'], ti: true }, async (ctx, req) => {
  const [contadores, lista] = await Promise.all([resumo(), listar(req)]);
  return { perfil: 'ti', uid: ctx.uid, resumo: contadores, lista };
});
