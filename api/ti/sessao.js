'use strict';
const { rota } = require('../_lib/admin');
module.exports = rota({ metodos: ['GET'], ti: true }, async ctx => ({ perfil: 'ti', uid: ctx.uid }));
