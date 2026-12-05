/* tema.js — preferências do usuário (tema claro/escuro, tamanho do texto, cor de destaque etc.)
   Carregue no <head> de TODAS as telas, antes do CSS terminar de pintar, para não piscar.

   Como funciona:
   • index.html é a "fonte da verdade": guarda no localStorage (chave cm_prefs) e avisa os iframes por postMessage.
   • Telas dentro de iframe pedem as preferências ao index e aplicam sozinhas; ao mudar algo, avisam o index.
   • Telas abertas fora do index (login, cadastro…) leem o localStorage direto.
   • As preferências viram atributos em <html> (data-tema, data-texto…), usados por tema.css.
   TODO Firebase (opcional): salvar `Prefs.get()` no perfil do usuário para acompanhar a pessoa entre aparelhos. */
(function () {
  'use strict';
  var CHAVE = 'cm_prefs';
  var PADRAO = {
    tema: 'auto',            // 'claro' | 'escuro' | 'auto' (segue o aparelho)
    texto: 'padrao',         // 'pequeno' | 'padrao' | 'grande' | 'enorme'
    acento: 'verde',         // 'verde' | 'azul' | 'roxo' | 'laranja'
    reduzir: false,          // reduz animações
    contraste: false,        // contraste maior
    lembrarUnidade: true,    // reabre na última unidade escolhida
    unidadeId: '',           // última unidade (preenchida pelo index)
    telaInicial: 'home',     // 'home' | 'ultima'
    ultimaTela: 'home',      // última tela aberta (preenchida pelo index)
    ferramentasAbertas: true // grupo "Ferramentas" do menu começa aberto
  };
  var VALIDOS = {
    tema: ['claro', 'escuro', 'auto'],
    texto: ['pequeno', 'padrao', 'grande', 'enorme'],
    acento: ['verde', 'azul', 'roxo', 'laranja'],
    telaInicial: ['home', 'ultima']
  };
  var BOOL = ['reduzir', 'contraste', 'lembrarUnidade', 'ferramentasAbertas'];
  var TEXTO = ['unidadeId', 'ultimaTela'];

  var raiz = document.documentElement;
  var ehTopo = window.top === window;
  var ouvintes = [];
  var usuario = null;
  var escuro = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;

  function limpar(p) {            // aceita só chaves e valores conhecidos
    var o = {}, k;
    p = p && typeof p === 'object' ? p : {};
    for (k in VALIDOS) if (VALIDOS[k].indexOf(p[k]) > -1) o[k] = p[k];
    BOOL.forEach(function (b) { if (typeof p[b] === 'boolean') o[b] = p[b]; });
    TEXTO.forEach(function (t) { if (typeof p[t] === 'string' && p[t].length < 80) o[t] = p[t]; });
    return o;
  }
  function mesclar(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }

  var atual = (function () {
    try { return mesclar(PADRAO, limpar(JSON.parse(localStorage.getItem(CHAVE) || '{}'))); }
    catch (e) { return mesclar(PADRAO, {}); }
  })();

  function efetivo(p) {
    p = p || atual;
    if (p.tema === 'auto') return escuro && escuro.matches ? 'escuro' : 'claro';
    return p.tema;
  }
  function aplicar() {
    raiz.setAttribute('data-tema', efetivo());
    raiz.setAttribute('data-tema-pref', atual.tema);
    raiz.setAttribute('data-texto', atual.texto);
    raiz.setAttribute('data-acento', atual.acento);
    raiz.setAttribute('data-reduzir', atual.reduzir ? 'sim' : 'nao');
    raiz.setAttribute('data-contraste', atual.contraste ? 'sim' : 'nao');
    raiz.style.colorScheme = efetivo() === 'escuro' ? 'dark' : 'light';
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', efetivo() === 'escuro' ? '#000000' : '#F2F2F7');
    ouvintes.forEach(function (f) { try { f(mesclar(atual, {}), efetivo()); } catch (e) {} });
  }
  function gravar() { try { localStorage.setItem(CHAVE, JSON.stringify(atual)); } catch (e) {} }

  function transmitir() {          // só o index: manda para todos os iframes
    var msg = { cm: 'prefs', prefs: atual, usuario: usuario };
    var f = document.querySelectorAll('iframe'), i;
    for (i = 0; i < f.length; i++) { try { f[i].contentWindow.postMessage(msg, '*'); } catch (e) {} }
  }

  var Prefs = {
    padrao: mesclar(PADRAO, {}),
    get: function () { return mesclar(atual, {}); },
    efetivo: function () { return efetivo(); },
    usuario: function () { return usuario; },
    aoMudar: function (f) { ouvintes.push(f); },
    set: function (parcial) {
      atual = mesclar(atual, limpar(parcial));
      aplicar();
      if (ehTopo) { gravar(); transmitir(); }
      else { try { parent.postMessage({ cm: 'prefs-set', prefs: limpar(parcial) }, '*'); } catch (e) {} }
    },
    restaurar: function () {
      var manter = { unidadeId: atual.unidadeId, ultimaTela: atual.ultimaTela };
      Prefs.set(mesclar(PADRAO, manter));
    },
    /* só o index chama: informa o usuário logado para as telas filhas */
    definirUsuario: function (u) { usuario = u; if (ehTopo) transmitir(); },
    transmitir: transmitir
  };
  window.Prefs = Prefs;

  aplicar();

  if (escuro) {
    var mudou = function () { if (atual.tema === 'auto') { aplicar(); } };
    if (escuro.addEventListener) escuro.addEventListener('change', mudou); else if (escuro.addListener) escuro.addListener(mudou);
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object' || typeof d.cm !== 'string') return;
    if (ehTopo) {
      // só aceita mensagens de iframes desta página
      var frames = document.querySelectorAll('iframe'), ok = false, i;
      for (i = 0; i < frames.length; i++) if (frames[i].contentWindow === e.source) ok = true;
      if (!ok) return;
      if (d.cm === 'prefs-set') { atual = mesclar(atual, limpar(d.prefs)); aplicar(); gravar(); transmitir(); }
      else if (d.cm === 'prefs-pedir') { try { e.source.postMessage({ cm: 'prefs', prefs: atual, usuario: usuario }, '*'); } catch (x) {} }
    } else if (e.source === parent && d.cm === 'prefs') {
      atual = mesclar(atual, limpar(d.prefs));
      if (d.usuario && typeof d.usuario === 'object') usuario = d.usuario;
      aplicar();
    }
  });

  // storage: login/cadastro em outra aba acompanham mudanças feitas no sistema
  window.addEventListener('storage', function (e) {
    if (e.key !== CHAVE) return;
    try { atual = mesclar(PADRAO, limpar(JSON.parse(e.newValue || '{}'))); aplicar(); } catch (x) {}
  });

  if (!ehTopo) { try { parent.postMessage({ cm: 'prefs-pedir' }, '*'); } catch (e) {} }
})();
