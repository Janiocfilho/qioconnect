/* lib.js — o que todas as telas compartilham: bibliotecas sob demanda (PDF, Excel, ZIP),
   cabeçalho (data + unidade), envio de arquivo, alternância antes/depois do envio,
   aviso, contagem animada, lista expansível e lista de resumo. */
window.LIBS = {
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  excel: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js',
  xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'
};
window.carregarLib = (function () {
  const cache = {};
  return function (url) {
    return cache[url] || (cache[url] = new Promise(function (ok, erro) {
      const s = document.createElement('script');
      s.src = url; s.async = true; s.onload = ok;
      s.onerror = function () { delete cache[url]; erro(new Error('Falha ao carregar ' + url)); };
      document.head.appendChild(s);
    }));
  };
})();

/* baixa as bibliotecas pesadas em segundo plano assim que a tela abre, para o processamento não esperar a internet.
   urls: scripts (carregarLib) · extras: arquivos que só precisam estar no cache do navegador (ex.: worker do PDF). */
window.preaquecerLibs = function (urls, extras) {
  const ir = function () {
    (urls || []).forEach(function (u) { window.carregarLib(u).catch(function () { /* tenta de novo quando for usar */ }); });
    (extras || []).forEach(function (u) { const l = document.createElement('link'); l.rel = 'prefetch'; l.as = 'script'; l.href = u; document.head.appendChild(l); });
  };
  (window.requestIdleCallback || function (f) { setTimeout(f, 400); })(ir, { timeout: 2000 });
};

window.Tela = (function () {
  const $ = s => document.querySelector(s);
  const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T = { unidade: null, extra: '' };

  T.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  T.semAcento = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  T.plural = (n, s, p) => n === 1 ? s : p;

  /* aviso rápido no rodapé */
  let tAviso;
  T.aviso = texto => {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = texto; t.classList.add('on');
    clearTimeout(tAviso); tAviso = setTimeout(() => t.classList.remove('on'), 2200);
  };

  /* entrada escalonada (só opacity/transform) */
  T.entrar = (nos, limite = 12) => {
    if (reduzido) return;
    [...nos].slice(0, limite).forEach((n, i) => { n.classList.remove('entra'); n.style.setProperty('--i', i); void n.offsetWidth; n.classList.add('entra'); });
  };

  /* cabeçalho: data de hoje + nome da unidade (vem no hash do index) + texto extra (ex.: período) */
  const sub = () => { const s = $('#unidadeSub'); if (s) s.textContent = [T.unidade && T.unidade.nome, T.extra].filter(Boolean).join(' · '); };
  T.periodo = texto => { T.extra = texto || ''; sub(); };
  T.topo = aoMudarUnidade => {
    const h = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const d = $('#dataHoje'); if (d) d.textContent = h.charAt(0).toUpperCase() + h.slice(1);
    const ler = () => {
      try {
        const x = decodeURIComponent(location.hash || '');
        if (x.includes('#unidade=')) T.unidade = JSON.parse(x.split('#unidade=')[1]);
      } catch (e) {}
      sub(); if (aoMudarUnidade) aoMudarUnidade(T.unidade);
    };
    window.addEventListener('hashchange', ler); ler();
  };

  /* antes/depois do envio: [data-antes] some e [data-depois] aparece (e vice-versa) */
  T.modo = depois => {
    document.querySelectorAll('[data-antes]').forEach(n => { n.hidden = depois; });
    document.querySelectorAll('[data-depois]').forEach(n => { n.hidden = !depois; });
    T.entrar(document.querySelectorAll(depois ? '[data-depois]' : '[data-antes]'));
  };

  /* mensagens da zona de envio */
  T.erro = texto => { const e = $('#erroEnvio'); if (!e) return; $('#erroTexto').textContent = texto || ''; e.hidden = !texto; };
  T.status = texto => { const s = $('#statusEnvio'); if (s) s.textContent = texto || ''; };

  /* zona de envio: clique, teclado, arrastar e soltar. aoReceber recebe um array de File */
  T.upload = (zona, input, aoReceber) => {
    zona.addEventListener('click', e => { if (e.target !== input) input.click(); });
    zona.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('arrastando'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('arrastando'));
    zona.addEventListener('drop', e => { e.preventDefault(); zona.classList.remove('arrastando'); if (e.dataTransfer.files.length) aoReceber([...e.dataTransfer.files]); });
    input.addEventListener('change', () => { const f = [...input.files]; input.value = ''; if (f.length) aoReceber(f); });
  };

  /* lista de resumo: [{valor, rotulo, sub?, suf?, destaque?, alerta?}] */
  T.stats = itens => itens.map(i =>
    `<div class="stat${i.destaque ? ' destaque' : ''}${i.alerta ? ' critico' : ''}"><b class="stat-valor" data-n="${i.valor}"${i.suf ? ` data-suf="${i.suf}"` : ''}>0</b><span class="stat-rotulo">${i.rotulo}${i.sub ? `<small>${i.sub}</small>` : ''}</span></div>`).join('');

  /* contagem animada dos [data-n] */
  T.contar = raiz => {
    raiz.querySelectorAll('[data-n]').forEach(b => {
      const alvo = +b.dataset.n, suf = b.dataset.suf || '', f = v => v.toLocaleString('pt-BR') + suf;
      if (reduzido || alvo < 2) { b.textContent = f(alvo); return; }
      const t0 = performance.now(), dur = 700;
      const passo = t => { const p = Math.min(1, (t - t0) / dur); b.textContent = f(Math.round(alvo * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(passo); };
      requestAnimationFrame(passo);
    });
  };

  /* arquivos lidos: [{nome, detalhe, erro}] */
  T.arquivos = itens => itens.map(a =>
    `<div class="arquivo-item${a.erro ? ' erro' : ''}"><span><i class="fa-solid ${a.erro ? 'fa-circle-xmark' : 'fa-file-circle-check'}"></i>${T.esc(a.nome)}</span><small>${T.esc(a.detalhe || '')}</small></div>`).join('');

  /* lista expansível: clique no topo do item abre/fecha; aoAbrir(item, abrindo) monta o conteúdo */
  T.acordeao = (lista, aoAbrir) => lista.addEventListener('click', e => {
    const topo = e.target.closest('.item-topo'); if (!topo) return;
    const item = topo.closest('.item'), abrir = !item.classList.contains('aberto');
    if (aoAbrir) aoAbrir(item, abrir);
    item.classList.toggle('aberto', abrir);
    topo.setAttribute('aria-expanded', abrir);
  });

  return T;
})();
