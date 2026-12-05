'use strict';
/* Prepara as credenciais para os scripts na sua máquina. Duas formas (a primeira tem prioridade):
   1. Arquivo da chave de serviço na raiz do projeto, com o nome  serviceAccount.json  (o que o Firebase baixa; já está no .gitignore).
      Dele saem FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY. Só falta CPF_PEPPER (no .env.local).
   2. Variáveis em .env.local / .env. */
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');

/* procura na raiz o JSON da chave de serviço, com qualquer nome (o Firebase baixa como "qio-connect-firebase-adminsdk-....json") */
function acharChave() {
  const candidatos = fs.readdirSync(raiz).filter(f => /\.json$/i.test(f) && !['package.json', 'package-lock.json', 'vercel.json', 'firebase.json', '.firebaserc'].includes(f));
  candidatos.sort((x, y) => (x === 'serviceAccount.json' ? -1 : y === 'serviceAccount.json' ? 1 : 0));
  for (const f of candidatos) {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(raiz, f), 'utf8')); } catch (e) { continue; }
    if (j && j.type === 'service_account') return { f, j };
  }
  return null;
}
const achada = acharChave();
if (achada) {
  const { f, j } = achada;
  if (!j.project_id || !j.client_email || !j.private_key || !/BEGIN PRIVATE KEY/.test(j.private_key)) { console.error(f + ': a "private_key" está vazia ou incompleta. Use o arquivo original baixado do Firebase, sem editar.'); process.exit(1); }
  process.env.FIREBASE_PROJECT_ID = j.project_id; process.env.FIREBASE_CLIENT_EMAIL = j.client_email; process.env.FIREBASE_PRIVATE_KEY = j.private_key;
  console.log('Chave de serviço lida de: ' + f);
} else {
  console.log('Nenhum JSON de chave de serviço encontrado na pasta do projeto; usando as variáveis do .env.local.');
}

for (const nome of ['.env.local', '.env']) {
  const p = path.join(raiz, nome);
  if (!fs.existsSync(p)) continue;
  fs.readFileSync(p, 'utf8').split(/\r?\n/).forEach(l => {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  });
}
if (/xxxx|seu-projeto/.test((process.env.FIREBASE_CLIENT_EMAIL || '') + (process.env.FIREBASE_PROJECT_ID || ''))) { console.error('As credenciais ainda são as do exemplo (.env.example). Coloque o JSON baixado do Firebase na pasta do projeto.'); process.exit(1); }
console.log('Projeto: ' + (process.env.FIREBASE_PROJECT_ID || '(não definido)') + ' | conta: ' + (process.env.FIREBASE_CLIENT_EMAIL || '(não definida)'));
