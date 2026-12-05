'use strict';
/* carrega .env.local / .env (sem dependências) para rodar os scripts na sua máquina */
const fs = require('fs'), path = require('path');
for (const nome of ['.env.local', '.env']) {
  const p = path.join(__dirname, '..', nome);
  if (!fs.existsSync(p)) continue;
  fs.readFileSync(p, 'utf8').split(/\r?\n/).forEach(l => {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  });
}
