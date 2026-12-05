/* firebase.js — SDK web (CDN, versão "compat") + chamadas à API da Vercel.
   Carregue DEPOIS de firebase-app-compat e firebase-auth-compat (todos com `defer`, para não bloquear a tela).
   O Firestore é carregado sob demanda: fb.firestore() devolve uma Promise com o banco (baixa o SDK só se ainda não estiver na página).
   Para ativar o App Check, preencha APP_CHECK_SITE_KEY e acrescente firebase-app-check-compat.js nas páginas.
   Expõe: window.fb = { configurado, auth, firestore(), pronto }  e  window.Api = { get, post, chamar, publico }.
   PREENCHA a configuração abaixo (Firebase Console > Configurações do projeto > Seus apps > Web). Esses valores são públicos. */
(function () {
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBk3ICI85yEH0nBYxgr917LRg46nfcWY5A',
    authDomain: 'qio-connect.firebaseapp.com',
    projectId: 'qio-connect',
    appId: '1:1045861167348:web:30f53776ba6b40c175eea1'
  };
  var APP_CHECK_SITE_KEY = '';   /* chave reCAPTCHA v3 do App Check (opcional, mas recomendada) */

  var configurado = !!window.firebase && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.apiKey.indexOf('COLE_') !== 0;
  if (!configurado) {
    window.fb = { configurado: false };
    window.Api = { chamar: function () { return Promise.resolve({ ok: false, dados: { erro: 'Firebase não configurado. Preencha firebase.js.' } }); } };
    window.Api.get = window.Api.post = window.Api.publico = window.Api.chamar;
    return;
  }

  if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
  var auth = firebase.auth();
  if (APP_CHECK_SITE_KEY && firebase.appCheck) { try { firebase.appCheck().activate(APP_CHECK_SITE_KEY, true); } catch (e) { /* segue sem */ } }

  /* resolve quando o Firebase já leu a sessão guardada no aparelho */
  var pronto = new Promise(function (ok) { var off = auth.onAuthStateChanged(function () { off(); ok(); }); });

  async function tokenAppCheck() {
    if (!APP_CHECK_SITE_KEY) return '';
    try { return (await firebase.appCheck().getToken()).token; } catch (e) { return ''; }
  }

  async function chamar(metodo, rota, corpo, query, repetiu) {
    await pronto;
    var u = auth.currentUser;
    if (!u) return { ok: false, dados: { erro: 'Sessão ausente. Entre novamente.', semSessao: true } };
    var token;
    try { token = await u.getIdToken(!!repetiu); } catch (e) { return { ok: false, dados: { erro: 'Sessão expirada. Entre novamente.', semSessao: true } }; }
    var qs = '';
    if (query) { var p = new URLSearchParams(); Object.keys(query).forEach(function (k) { if (query[k] !== undefined && query[k] !== null && query[k] !== '') p.set(k, query[k]); }); qs = p.toString() ? '?' + p.toString() : ''; }
    var h = { Authorization: 'Bearer ' + token };
    if (corpo) h['Content-Type'] = 'application/json';
    var ac = await tokenAppCheck(); if (ac) h['X-Firebase-AppCheck'] = ac;
    var r;
    try { r = await fetch('/api/' + rota + qs, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined }); }
    catch (e) { return { ok: false, dados: { erro: 'Sem conexão com o servidor.' } }; }
    var j = null; try { j = await r.json(); } catch (e) { /* não era JSON */ }
    /* token antigo (sem as claims novas): renova e tenta uma vez de novo */
    if ((r.status === 401 || r.status === 403) && !repetiu) return chamar(metodo, rota, corpo, query, true);
    if (j && typeof j.ok === 'boolean') { if (!j.ok) j.dados.http = r.status; return j; }
    return { ok: false, dados: { erro: 'Resposta inesperada do servidor (' + r.status + ').', http: r.status } };
  }

  /* rotas públicas (sem token): entrar por CPF e recuperar senha */
  async function publico(rota, corpo) {
    var r;
    try { r = await fetch('/api/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) }); }
    catch (e) { return { ok: false, dados: { erro: 'Sem conexão com o servidor.' } }; }
    var j = null; try { j = await r.json(); } catch (e) { /* não era JSON */ }
    if (j && typeof j.ok === 'boolean') { if (!j.ok) j.dados.http = r.status; return j; }
    return { ok: false, dados: { erro: 'Resposta inesperada do servidor (' + r.status + ').', http: r.status } };
  }

  /* Firestore sob demanda: só baixa o SDK (a parte mais pesada) nas telas que realmente leem o banco */
  var dbPromessa = null;
  function firestore() {
    if (dbPromessa) return dbPromessa;
    dbPromessa = new Promise(function (ok, erro) {
      function pronto() { try { ok(firebase.firestore()); } catch (e) { dbPromessa = null; erro(e); } }
      if (firebase.firestore) return pronto();
      var s = document.createElement('script');
      s.src = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js';
      s.onload = pronto; s.onerror = function () { dbPromessa = null; erro(new Error('firestore')); };
      document.head.appendChild(s);
    });
    return dbPromessa;
  }

  window.fb = { configurado: true, auth: auth, firestore: firestore, pronto: pronto };
  window.Api = { chamar: chamar, publico: publico, get: function (r, q) { return chamar('GET', r, null, q); }, post: function (r, c) { return chamar('POST', r, c || {}); } };
})();
