# Contas Médicas (QIO Connect)

## Estrutura
```
public/        front estático (HTML, CSS, JS, imagens); a Vercel serve esta pasta
  firebase.js  configuração web do Firebase + chamadas à API
  auth.js, ti.js, lib.js, tema.js
api/           funções da Vercel (cadastro.js, ti/*.js, _lib/ com os utilitários)
config/        firestore.rules e firestore.indexes.json
scripts/       semear-dados.js, criar-primeiro-ti.js (rodam na sua máquina)
tests/         testes (npm test)
vercel.json  firebase.json  package.json  .env.example  LEIA-ME.md
```

Front estático (HTML/CSS/JS, sem bundler) na Vercel + funções em `api/` (Node, `firebase-admin`) + Firebase Spark (Auth e Firestore). Sem Cloud Functions.

## Como funciona
- **Login único: CPF + senha, para todos (inclusive a TI).** Não existe login anônimo nem botão "entrar neste aparelho". A tela de entrada tem só CPF, senha, "Esqueci minha senha" e o link para o cadastro.
- **Cadastro:** a ficha completa termina com a criação da senha (mín. 8 caracteres, com letra maiúscula, minúscula e número). `/api/cadastro` cria a conta no Firebase Auth (e-mail da ficha + senha) e o registro em `usuarios`/`fichas`. Convite válido = acesso já ativo e a pessoa entra direto; sem convite fica *pendente* até a TI liberar.
- **Entrar:** `/api/entrar` acha a conta pelo CPF, confere a senha no Firebase Auth e devolve um token para o navegador. O e-mail nunca é enviado ao navegador.
- **Status e permissões:** custom claims `{ perfil, status, ferramentas }`, definidas só pelo servidor. O token é renovado no front (`getIdToken(true)`).
- **Firestore:** o navegador só lê `usuarios/{seu uid}`, `ferramentas` (logado) e `unidades` (público). Toda escrita passa pelo servidor.
- **Esqueci minha senha:** `/api/recuperar` pede ao Firebase que envie o link ao e-mail do cadastro (resposta sempre igual, para não revelar quem tem conta). Também é o primeiro acesso de quem foi criado pela TI e a migração de contas do sistema antigo (anônimo): o servidor liga o e-mail da ficha à conta antiga e o dono do e-mail define a senha pelo link.
- **Trocar senha:** *Configurações > Senha de acesso* (`conta.html`).
- **Proteção:** `/api/entrar` limitado por IP (60 por 15 min) e por CPF (8 por 15 min); `/api/cadastro` por IP (`LIMITE_CADASTRO_HORA`).
- **Acesso criado pela TI ("Novo acesso"):** a TI informa nome, CPF, e-mail, unidade e vínculo; a conta nasce ativa com uma senha aleatória que ninguém conhece. A pessoa usa *Esqueci minha senha* na tela de entrada para criar a dela.
- **Perfil TI:** a primeira pessoa é criada pelo script (`npm run primeiro-ti`); as demais, por outro TI em *Permissões*.

## Publicar (ordem)
1. **Firebase Console** (projeto `qio-connect`, plano Spark): em *Authentication > Sign-in method* deixe habilitado **somente E-mail/senha** e **desative o Anônimo**. Em *Modelos* deixe o e-mail de redefinição de senha em português. Em *Domínios autorizados* adicione o domínio da Vercel.
2. **Firestore:** crie o banco em modo produção e publique regras e índices: `firebase deploy --only firestore` (usa `firebase.json` e `.firebaserc`).
3. **`public/firebase.js`:** já aponta para o projeto `qio-connect`. Opcional: chave reCAPTCHA v3 do App Check.
4. **Vercel > Environment Variables:** `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (chave de serviço; nunca versionar), `CPF_PEPPER` (segredo longo, ex.: `openssl rand -hex 32`; trocar depois quebra a busca por CPF). Opcional: `FIREBASE_API_KEY`, `APPCHECK_ENFORCE=true`, `LIMITE_CADASTRO_HORA` (padrão 30 por IP).
5. **Dados iniciais** (na sua máquina, com `.env.local` preenchido, após `npm install`): `npm run semear` (unidades, ferramentas, contadores).
6. **Primeiro TI:** `npm run primeiro-ti -- --nome "Nome Sobrenome" --cpf 000.000.000-00 --email nome@dominio.com --senha "SenhaForte123"`. Entre no site com esse CPF e senha. Se já existir cadastro com o CPF (conta antiga), ele é aproveitado e ganha e-mail e senha.
7. Deploy na Vercel (importar o repositório do GitHub). Para testar local use `vercel dev` (as rotas `/api` não rodam abrindo o HTML direto; `vercel.json` já aponta `outputDirectory` para `public`).

## Rotas (`api/`)
`POST /api/cadastro` (com ou sem token: pessoa nova ou cadastro recusado sendo corrigido) · `POST /api/entrar` e `POST /api/recuperar` (públicas, sem token) · `GET|POST /api/vincular` (trocar senha) · `GET /api/ti/painel|resumo|usuarios|ficha|auditoria|sessao` · `POST /api/ti/acao|permissoes|usuarios|convites|editar|exportar|excluir|limpeza`.
Todas recebem `Authorization: Bearer <idToken>` e respondem `{ ok, dados }`. Rotas `/api/ti/*` exigem claim `perfil=ti` e conferem o Firestore. `excluir` apaga a conta de vez (Auth + `usuarios` + `fichas`, ajusta contadores e deixa só nome/situação em `auditoria`); não vale para a própria conta nem para perfil TI. `editar` (corpo `{ id, ficha }`) altera a ficha, mantém `usuarios` e o e-mail/nome no Firebase Auth coerentes e grava em `auditoria` só os NOMES dos campos alterados. A ficha aberta mostra as 5 ações mais recentes do histórico. `painel` devolve perfil + contadores + 1ª página da lista numa só chamada (carga inicial do Painel TI). Acrescentei `sessao` e `exportar` à tabela do projeto (o painel precisa delas).
Manutenção: `POST /api/ti/limpeza` apaga contas anônimas antigas (sobras do sistema anterior) sem cadastro e inativas há 30+ dias, além de registros vencidos de limite de tentativas (repita com o `proximo` retornado até acabar). `npm run semear:recalcular` refaz os contadores se saírem do lugar.

## Ferramentas por claim
As ferramentas atuais rodam só no navegador, então hoje a claim `ferramentas` apenas esconde itens do menu. Para uma rota de servidor de uma ferramenta, use `rota({ metodos:['POST'], ferramenta:'filtro' }, ...)` em `api/_lib/admin.js`: ela exige o claim no servidor.

## Desempenho e carregamento
- Os scripts do Firebase (app + auth) carregam com `defer`; o **Firestore é baixado só onde é usado** (`fb.firestore()` em `firebase.js`). A tela de entrada e o cadastro não o carregam no início. O App Check não é mais carregado por padrão: para usá-lo, preencha `APP_CHECK_SITE_KEY` e acrescente `firebase-app-check-compat.js` nas páginas.
- A fonte Inter e os scripts não bloqueiam mais a primeira pintura.
- `index.html` fica coberto por uma tela de carregamento (`html.verificando`) até a sessão ser confirmada: nenhum menu, nome ou e-mail aparece antes do login. Nome e permissões da última visita ficam guardados no aparelho (`cm_nome_<uid>`) e são conferidos com o servidor em segundo plano; se a TI desativar ou mudar o acesso, a tela se ajusta (ou volta ao login).
- `/api/entrar` consulta limites e conta em paralelo e já devolve o nome; logo após entrar o token novo não é renovado de novo.
- Ferramentas de PDF/Excel baixam as bibliotecas (cdnjs) em segundo plano ao abrir a tela, e o `index` pré-busca as páginas das ferramentas.
- `vercel.json` define cache de 1 h para CSS/JS com revalidação em segundo plano (7 dias) e 1 dia para imagens. Ao mudar CSS/JS, aumente o `?v=` nas páginas (hoje `v=9`).
- **Painel TI (v9):** a carga inicial é **uma** chamada (`/api/ti/painel`), antes eram três (sessão, contadores, lista), cada uma repetindo a verificação do token e a leitura do perfil. Abas, botões e esqueletos da lista já vêm no HTML (`ti.css` é um arquivo próprio, não mais injetado por `ti.js`), então nada "salta" quando o script chega. Trocar de aba usa a lista já carregada (só em memória) e revalida em segundo plano; passar o mouse/encostar na aba já busca os dados. Respostas de buscas antigas são descartadas. Aprovar/recusar/desativar/reativar/excluir recolhem a linha na hora e ajustam os contadores sem recarregar a lista. As leituras (GET) do painel reaproveitam por 15 s a verificação do token (`CACHE_TI_MS` em `api/_lib/admin.js`): uma desativação pode levar até 15 s para valer nas *leituras*; gravações sempre verificam de novo. O Firestore (SDK pesado) só é baixado com a tela livre e quando a lista de unidades/ferramentas guardada no aparelho tem mais de 12 h.

## Cuidados
- Desativar usa `disabled` + `revokeRefreshTokens`: a pessoa é desconectada e não consegue entrar até ser reativada. Os dados e a senha são mantidos.
- A ficha guarda CPF e dados pessoais (LGPD): só o servidor lê (`fichas`), e todo acesso à ficha/exportação fica em `auditoria`.
- Plano Spark: o painel lê só `contadores/resumo` a cada 30 s; listas paginadas em 20.
- Testes: `npm test` (validações e carga das rotas com firebase-admin simulado).
- Mantenha pelo menos dois usuários TI. Se a TI esquecer a senha, usa *Esqueci minha senha*; se perder o e-mail, rode `npm run primeiro-ti` de novo.
- Quem tinha acesso no sistema antigo (anônimo) e ainda não tem senha entra pela primeira vez com *Esqueci minha senha* (o link vai ao e-mail da ficha).
- Se aparecer "API_KEY_HTTP_REFERRER_BLOCKED" nos logs da Vercel, no Google Cloud Console (APIs e serviços > Credenciais) adicione o domínio do site às restrições da chave web.
- `limpeza` nunca apaga contas com senha.

## Telas
index, login, cadastro, admin (Painel TI), filtro, indicador, pdf_excel, altas-pendentes, acessos, suporte, configuracoes, conta (trocar senha).
