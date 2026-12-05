'use strict';
/* Prepara as credenciais para os scripts na sua máquina. Duas formas (a primeira tem prioridade):
   1. Arquivo da chave de serviço na raiz do projeto, com o nome  serviceAccount.json  (o que o Firebase baixa; já está no .gitignore).
      Dele saem FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY. Só falta CPF_PEPPER (no .env.local).
   2. Variáveis em .env.local / .env. */
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');

const arquivoChave = path.join(raiz, 'serviceAccount.json');
if (fs.existsSync(arquivoChave)) {
  let j; try { j = JSON.parse(fs.readFileSync(arquivoChave, 'utf8')); } catch (e) { console.error('serviceAccount.json não é um JSON válido. Baixe a chave de novo.'); process.exit(1); }
  if (!j.project_id || !j.client_email || !j.private_key) { console.error('serviceAccount.json incompleto (faltam project_id, client_email ou private_key).'); process.exit(1); }
  process.env.FIREBASE_PROJECT_ID = j.project_id; process.env.FIREBASE_CLIENT_EMAIL = j.client_email; process.env.FIREBASE_PRIVATE_KEY = j.private_key;
}

for (const nome of ['.env.local', '.env']) {
  const p = path.join(raiz, nome);
  if (!fs.existsSync(p)) continue;
  fs.readFileSync(p, 'utf8').split(/\r?\n/).forEach(l => {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  });
}
console.log('Projeto: ' + (process.env.FIREBASE_PROJECT_ID || '(não definido)') + ' | conta: ' + (process.env.FIREBASE_CLIENT_EMAIL || '(não definida)'));
