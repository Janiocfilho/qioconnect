/* auth.js — o que as telas de acesso compartilham: chamadas à API, máscaras, validação de CPF,
   mensagens de erro acessíveis por campo, estado de carregamento e botão de mostrar senha. */
window.Auth = (function () {
  const A = {};
  const $ = s => document.querySelector(s);
  const dig = s => String(s || '').replace(/\D/g, '');
  A.dig = dig;

  /* =====================================================================
     INTEGRAÇÃO COM O FIREBASE (a fazer) — só estes métodos precisam ser implementados.
     Cada um devolve { ok: true, ... } ou { ok: false, erro: 'mensagem para o usuário' }.
     ===================================================================== */
  /* Autenticação: CPF + senha para todos (inclusive a TI). Não existe login anônimo.
     O status vem das custom claims (definidas só pelo servidor). Cada método devolve { ok: true, ... } ou { ok: false, erro }. */
  const traduzir = e => {
    const c = (e && e.code) || '', m = (e && e.message) || '';
    if (m === 'config') return 'Firebase não configurado. Preencha o arquivo firebase.js.';
    return ({
      'auth/network-request-failed': 'Sem conexão. Verifique a internet e tente de novo.',
      'auth/operation-not-allowed': 'Este tipo de login não está habilitado no Firebase.',
      'auth/user-disabled': 'Este acesso está desativado. Procure a TI.',
      'auth/invalid-credential': 'CPF ou senha incorretos.', 'auth/wrong-password': 'CPF ou senha incorretos.', 'auth/user-not-found': 'CPF ou senha incorretos.', 'auth/invalid-custom-token': 'Não foi possível entrar. Tente novamente.',
      'auth/too-many-requests': 'Muitas tentativas. Aguarde um pouco e tente de novo.',
      'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase (Authentication > Domínios autorizados).'
    })[c] || 'Não foi possível entrar. Tente novamente.';
  };
  const pronto = async () => { if (!window.fb || !fb.configurado) throw new Error('config'); await fb.pronto; };

  /* lê o status nas claims; forcar = pede token novo ao servidor (pega mudanças feitas pela TI) */
  async function situacao(forcar) {
    const u = fb.auth.currentUser, t = await u.getIdTokenResult(!!forcar), c = t.claims;
    return { uid: u.uid, status: c.status || '', perfil: c.perfil || '', ferramentas: Array.isArray(c.ferramentas) ? c.ferramentas : [], email: u.email || '', foto: u.photoURL || '', nomeAuth: u.displayName || '' };
  }
  /* forcar = true só quando as claims acabaram de mudar no servidor (ex.: cadastro reenviado).
     Logo após entrar por CPF/senha o token já é novo e traz as claims, então não precisa de outra ida ao servidor. */
  async function resultado(forcar) {
    const s = await situacao(!!forcar);
    if (s.status === 'ativo') return { ok: true, situacao: s };
    if (s.status === 'pendente') return { ok: false, pendente: true, uid: s.uid, erro: 'Seu cadastro está aguardando a liberação pela TI. Volte mais tarde.' };
    if (s.status === 'recusado') {
      let motivo = ''; try { const d = await (await fb.firestore()).collection('usuarios').doc(s.uid).get(); motivo = d.exists ? (d.data().motivoRecusa || '') : ''; } catch (e) { /* sem motivo */ }
      return { ok: false, recusado: true, uid: s.uid, erro: 'Seu cadastro foi recusado' + (motivo ? ': ' + motivo : '.') + ' Você pode corrigir e enviar de novo.' };
    }
    if (s.status === 'desativado') return { ok: false, uid: s.uid, erro: 'Seu acesso está desativado. Procure a TI.' };
    return { ok: false, semCadastro: true, uid: s.uid, erro: 'Não encontramos um cadastro para esta conta. Faça o seu cadastro.' };
  }

  /* nome de exibição guardado no aparelho (por uid): o início abre já com o nome, sem esperar o Firestore.
     É só conveniência de tela; a fonte da verdade continua no servidor e é atualizada em segundo plano. */
  A.guardarNome = (uid, nome) => { try { if (uid && nome) localStorage.setItem('cm_nome_' + uid, String(nome).slice(0, 120)); } catch (e) { /* sem armazenamento */ } };
  A.nomeGuardado = uid => { try { return (uid && localStorage.getItem('cm_nome_' + uid)) || ''; } catch (e) { return ''; } };
  /* dica de que há sessão neste aparelho (o Firebase só responde depois de carregar): evita mostrar o formulário de entrada para quem já está logado */
  A.marcarSessao = sim => { try { sim ? localStorage.setItem('cm_sessao', '1') : localStorage.removeItem('cm_sessao'); } catch (e) { /* segue */ } };
  A.esquecerNome = uid => { try { if (uid) localStorage.removeItem('cm_nome_' + uid); } catch (e) { /* segue */ } };

  A.firebase = {
    situacao: async forcar => { await pronto(); return fb.auth.currentUser ? situacao(forcar) : null; },
    /* ---- CPF + senha: o servidor acha a conta pelo CPF, confere a senha e devolve um token; o e-mail nunca vai ao navegador ---- */
    async entrarCpf(d) {
      try {
        await pronto();
        const r = await Api.publico('entrar', { cpf: String(d.cpf).replace(/\D/g, ''), senha: d.senha });
        if (!r.ok) return { ok: false, erro: r.dados.erro || 'Não foi possível entrar.' };
        await fb.auth.signInWithCustomToken(r.dados.token);
        A.guardarNome(fb.auth.currentUser.uid, r.dados.nome); A.marcarSessao(true);
        return await resultado(false);
      } catch (e) { return { ok: false, erro: traduzir(e) }; }
    },
    async recuperarSenha(cpf) {
      const r = await Api.publico('recuperar', { cpf: String(cpf).replace(/\D/g, '') });
      return r.ok ? { ok: true } : { ok: false, erro: r.dados.erro || 'Não foi possível enviar.' };
    },
    /* dados da conta para a tela de troca de senha: { email (mascarado), vinculado } */
    async infoSenha() { const r = await Api.get('vincular'); return r.ok ? { ok: true, dados: r.dados } : { ok: false, erro: r.dados.erro }; },
    /* troca a senha; depois renova a sessão com o e-mail do cadastro (a troca encerra as sessões anteriores) */
    async definirSenha(senha) {
      const r = await Api.post('vincular', { senha });
      if (!r.ok) return { ok: false, erro: r.dados.erro, campos: r.dados.campos };
      try { await fb.auth.signInWithEmailAndPassword(r.dados.email, senha); } catch (e) { return { ok: false, erro: 'Senha salva, mas não foi possível renovar a sessão. Entre de novo com o CPF e a senha.' }; }
      return { ok: true };
    },
    /* envia a ficha para /api/cadastro. dados = campos da ficha + senha + codigoConvite? + aceite.
       Sem sessão: conta nova (com senha); acesso liberado na hora (convite) já entra no sistema.
       Com sessão (cadastro recusado sendo corrigido): reenvia com o token e a senha não muda. */
    async cadastrar(dados) {
      try { await pronto(); } catch (e) { return { ok: false, erro: traduzir(e) }; }
      const logado = !!fb.auth.currentUser;
      const r = logado ? await Api.post('cadastro', dados) : await Api.publico('cadastro', dados);
      if (!r.ok) return { ok: false, erro: r.dados.erro, campos: r.dados.campos, duplicado: !!r.dados.duplicado };
      const status = r.dados.status;
      try {
        if (status === 'ativo') { if (!logado) await fb.auth.signInWithEmailAndPassword(dados.email, dados.senha); else await fb.auth.currentUser.getIdToken(true); }
        else if (logado) await fb.auth.signOut();          /* aguardando a TI: volta para a tela de entrada */
      } catch (e) { /* o cadastro foi salvo; a pessoa entra depois pelo login */ }
      return { ok: true, status };
    },
    async sair() {
      A.marcarSessao(false);
      try { if (window.fb && fb.configurado) { await fb.pronto; if (fb.auth.currentUser) await fb.auth.signOut(); } } catch (e) { /* segue */ }
      return { ok: true };
    },
    /* lista de unidades: responde na hora (última lista salva ou a embutida). O Firestore (SDK pesado) só é consultado quando a
       lista guardada tem mais de 12 h, e com a tela livre, para não competir com o carregamento da página. */
    async unidades() {
      let l = null, t = 0;
      try { l = JSON.parse(localStorage.getItem('cm_unidades') || 'null'); t = +localStorage.getItem('cm_unidades_t') || 0; } catch (e) { /* sem cache */ }
      if (!Array.isArray(l) || !l.length) { l = UNIDADES; t = 0; }
      if (window.fb && fb.configurado && Date.now() - t > 43200000) (window.requestIdleCallback || (f => setTimeout(f, 1500)))(async () => {
        try {
          const s = await (await fb.firestore()).collection('unidades').get();
          const n = s.docs.map(d => ({ id: d.id, nome: d.data().nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
          if (n.length) { localStorage.setItem('cm_unidades', JSON.stringify(n)); localStorage.setItem('cm_unidades_t', String(Date.now())); }
        } catch (e) { /* fica com a lista atual */ }
      }, { timeout: 8000 });
      return { ok: true, dados: l };
    }
  };
  const UNIDADES = [{"id":"hgrs","nome":"Hospital Geral Roberto Santos – HGRS"},{"id":"hge","nome":"Hospital Geral do Estado – HGE"},{"id":"hgesf","nome":"Hospital Geral Ernesto Simões Filho – HGESF"},{"id":"cican","nome":"Centro Estadual de Oncologia da Bahia – CICAN"},{"id":"hgc","nome":"Hospital Geral de Camaçari – HGC"},{"id":"ue-mae-hilda","nome":"Unidade de Emergência do Curuzu (Mãe Hilda)"},{"id":"ue-cajazeiras","nome":"Unidade de Emergência de Cajazeiras VIII (Prof. Hosannah)"},{"id":"ue-piraja","nome":"Unidade de Emergência de Pirajá (Gercino Coelho)"},{"id":"hpjm","nome":"Hospital Psiquiátrico Juliano Moreira – HPJM"},{"id":"heml","nome":"Hospital Especializado Mário Leal – HEML"},{"id":"mtb","nome":"Maternidade Tsylla Balbino - MTB"},{"id":"mas","nome":"Maternidade Albert Sabin – MAS"},{"id":"cepred","nome":"Centro de Prevenção e Reabilitação do Portador de Deficiência – CEPRED"},{"id":"creasi","nome":"Centro de Referência Estadual de Atenção a Saúde do Idoso – CREASI"},{"id":"cedeba","nome":"Centro Estadual Especializado em Diagnóstico, Assistência e Pesquisa – CEDEBA"},{"id":"cesat","nome":"Centro de Estudos de Saúde do Trabalhador – CESAT"},{"id":"heom","nome":"Hospital Especializado Octavio Mangabeira – HEOM"},{"id":"hgmf","nome":"Hospital Geral Menandro de Faria – HGMF"},{"id":"cedap","nome":"Centro Estadual Especializado em Diagnóstico, Assistência e Pesquisa – CEDAP"},{"id":"iperba","nome":"Instituto de Perinatologia da Bahia – IPERBA"},{"id":"ciave","nome":"Centro de Informações Antiveneno – CIAVE"},{"id":"mjbc","nome":"Maternidade João Batista Caribé – MJBC"}];

  A.cpfValido = function (v) {
    const c = dig(v);
    if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
    for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i); if (((s * 10) % 11) % 10 !== +c[t]) return false; }
    return true;
  };
  A.emailValido = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

  /* máscaras: aplicam-se ao digitar */
  A.mascaras = {
    cpf: v => { v = dig(v).slice(0, 11); return v.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2'); },
    cep: v => dig(v).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2'),
    tel: v => { v = dig(v).slice(0, 11); return v.length > 10 ? v.replace(/^(\d\d)(\d{5})(\d)/, '($1) $2-$3') : v.length > 6 ? v.replace(/^(\d\d)(\d{4})(\d)/, '($1) $2-$3') : v.length > 2 ? v.replace(/^(\d\d)(\d)/, '($1) $2') : v; },
    cbo: v => dig(v).slice(0, 6).replace(/^(\d{4})(\d)/, '$1-$2'),
    ano: v => dig(v).slice(0, 4),
    horas: v => dig(v).slice(0, 2),
    data: v => dig(v).slice(0, 8).replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2})\/(\d{2})(\d)/, '$1/$2/$3')
  };
  /* DD/MM/AAAA -> AAAA-MM-DD (vazio se não for uma data real do calendário) */
  A.dataISO = function (v) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(v || '').trim()); if (!m) return '';
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getFullYear() === +m[3] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? `${m[3]}-${m[2]}-${m[1]}` : '';
  };
  A.aplicarMascara = (input, nome) => input.addEventListener('input', () => { input.value = A.mascaras[nome](input.value); });

  /* erro por campo: aria-invalid + mensagem ligada ao campo (leitores de tela leem) */
  /* regra da senha de acesso (a mesma do servidor): 8+ caracteres, com maiúscula, minúscula e número. '' = válida */
  A.regraSenha = (s, cpf) => (!s || s.length < 8 ? 'A senha deve ter pelo menos 8 caracteres.'
    : s.length > 128 ? 'Senha muito longa.'
    : !/\p{Ll}/u.test(s) ? 'A senha deve ter pelo menos uma letra minúscula.'
    : !/\p{Lu}/u.test(s) ? 'A senha deve ter pelo menos uma letra maiúscula.'
    : !/\d/.test(s) ? 'A senha deve ter pelo menos um número.'
    : cpf && s.replace(/\D/g, '').includes(cpf) ? 'Não use o CPF na senha.' : '');
  A.erroCampo = function (input, msg) {
    const m = document.getElementById(input.id + '-erro');
    if (m) m.textContent = msg || '';
    if (msg) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', input.id + '-erro'); if (input._sel) input._sel.setAttribute('aria-invalid', 'true'); }
    else { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); if (input._sel) input._sel.removeAttribute('aria-invalid'); }
  };
  /* o erro de um campo some assim que a pessoa começa a corrigi-lo */
  A.limparAoDigitar = raiz => ['input', 'change'].forEach(ev => raiz.addEventListener(ev, e => {
    const t = e.target; if (t && t.getAttribute && t.getAttribute('aria-invalid') === 'true') A.erroCampo(t, '');
  }));
  A.limparErros = raiz => raiz.querySelectorAll('[aria-invalid]').forEach(i => A.erroCampo(i, ''));

  /* faixa de aviso do topo do cartão (usa .alerta do estilo.css) */
  A.alerta = function (tipo, texto) {
    const a = $('#alerta'); if (!a) return;
    if (!texto) { a.hidden = true; return; }
    a.className = 'alerta ' + (tipo || 'erro');
    a.querySelector('i').className = 'fa-solid ' + ({ erro: 'fa-circle-exclamation', aviso: 'fa-clock', ok: 'fa-circle-check' }[tipo] || 'fa-circle-info');
    a.querySelector('span').textContent = texto;
    a.hidden = false;
    a.style.animation = 'none'; void a.offsetWidth; a.style.animation = '';
  };

  A.ocupado = function (btn, sim, rotulo) {
    if (sim) { btn.dataset.html = btn.innerHTML; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> ' + (rotulo || 'Aguarde...'); }
    else { btn.disabled = false; btn.removeAttribute('aria-busy'); if (btn.dataset.html) btn.innerHTML = btn.dataset.html; }
  };

  A.verSenha = function (botao, input) {
    botao.addEventListener('click', () => {
      const mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      botao.setAttribute('aria-pressed', mostrar);
      botao.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
      botao.querySelector('i').className = 'fa-solid ' + (mostrar ? 'fa-eye' : 'fa-eye-slash');
    });
  };

  /* ---- seletor estilizado (lista flutuante estilo iOS) no lugar do <select> nativo ----
     O <select> continua no DOM (escondido) e guarda o valor; assim a validação e a coleta não mudam. */
  /* rola só a lista (scrollIntoView rolaria a página inteira e, no celular, fechava o painel) */
  const rolarLista = (lista, el) => { if (!lista || !el) return; const t = el.offsetTop, b = t + el.offsetHeight; if (t < lista.scrollTop) lista.scrollTop = t - 6; else if (b > lista.scrollTop + lista.clientHeight) lista.scrollTop = b - lista.clientHeight + 6; };
  A.selecionar = function (sel) {
    if (sel._sel) return;
    const wrap = document.createElement('div'); wrap.className = 'sel';
    sel.parentNode.insertBefore(wrap, sel); wrap.appendChild(sel);
    sel.classList.add('sel-nativo'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'sel-btn';
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="sel-txt"></span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
    wrap.appendChild(btn); sel._sel = btn;
    const txt = btn.firstChild, rot = document.querySelector(`label[for="${sel.id}"]`);
    if (rot) { if (!rot.id) rot.id = sel.id + '-rot'; btn.setAttribute('aria-labelledby', rot.id); rot.addEventListener('click', e => { e.preventDefault(); btn.focus(); }); }
    const atualizar = () => { const v = sel.value; txt.textContent = v ? sel.selectedOptions[0].textContent : 'Selecione'; txt.classList.toggle('sel-ph', !v); };
    atualizar(); sel.addEventListener('change', atualizar);

    let painel = null, fundo = null, ativo = -1, buffer = '', tbuf = 0, larguraAberta = 0, topoAberto = 0;
    const fechar = (volta) => {
      if (!painel) return; painel.remove(); painel = null; btn.setAttribute('aria-expanded', 'false');
      if (fundo) { fundo.remove(); fundo = null; }
      document.removeEventListener('pointerdown', fora, true); window.removeEventListener('resize', aoRedimensionar); window.removeEventListener('scroll', rolagem, true);
      if (volta) btn.focus({ preventScroll: true });
    };
    const fora = e => { if (painel && !painel.contains(e.target) && !btn.contains(e.target)) fechar(); };
    /* no celular o teclado, a barra de endereço e o scrollIntoView disparam resize/scroll logo ao abrir: só fecha se a largura mudou
       (girar a tela) ou se o botão saiu do lugar (rolagem de verdade) */
    const aoRedimensionar = () => { if (innerWidth !== larguraAberta) fechar(); };
    const rolagem = e => { if (painel && !painel.contains(e.target) && Math.abs(btn.getBoundingClientRect().top - topoAberto) > 6) fechar(); };
    const escolher = v => { sel.value = v; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); fechar(true); };
    function abrir() {
      if (painel) return fechar(true);
      const ops = [...sel.options].filter(o => o.value);
      painel = document.createElement('div'); painel.className = 'sel-painel';
      painel.innerHTML = (ops.length > 8 ? '<div class="sel-busca"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="text" placeholder="Pesquisar" autocomplete="off" aria-label="Pesquisar"></div>' : '') +
        `<div class="sel-lista" role="listbox">${ops.map(o => `<div class="sel-op${o.value === sel.value ? ' selecionada' : ''}" role="option" data-v="${A.esc(o.value)}" aria-selected="${o.value === sel.value}"><span>${A.esc(o.textContent)}</span><i class="fa-solid fa-check" aria-hidden="true"></i></div>`).join('')}</div>`;
      /* tela estreita: folha presa embaixo (com fundo que fecha ao toque), fácil de usar com o polegar */
      const folha = matchMedia('(max-width:640px)').matches, toque = matchMedia('(pointer:coarse)').matches;
      if (folha) { fundo = document.createElement('div'); fundo.className = 'sel-fundo'; fundo.addEventListener('click', () => fechar(true)); document.body.appendChild(fundo); painel.classList.add('sel-folha'); }
      document.body.appendChild(painel); btn.setAttribute('aria-expanded', 'true');
      larguraAberta = innerWidth; topoAberto = btn.getBoundingClientRect().top;
      const r = btn.getBoundingClientRect(), abaixo = innerHeight - r.bottom - 12, acima = r.top - 12, sobe = abaixo < 220 && acima > abaixo, h = Math.min(300, sobe ? acima : abaixo);
      if (!folha) painel.style.cssText = `left:${Math.max(8, Math.min(r.right - Math.max(r.width, 280), innerWidth - Math.max(r.width, 280) - 8))}px;min-width:${Math.max(r.width, 280)}px;max-height:${h}px;` + (sobe ? `bottom:${innerHeight - r.top + 6}px` : `top:${r.bottom + 6}px`);
      const lista = painel.querySelector('.sel-lista'), itens = () => [...lista.querySelectorAll('.sel-op:not(.escondida)')], busca = painel.querySelector('input');
      const marcar = i => { const it = itens(); if (!it.length) return; ativo = (i + it.length) % it.length; lista.querySelectorAll('.ativo').forEach(x => x.classList.remove('ativo')); it[ativo].classList.add('ativo'); rolarLista(lista, it[ativo]); };
      const atual = lista.querySelector('.selecionada'); ativo = -1; marcar(atual ? itens().indexOf(atual) : 0);
      lista.addEventListener('mousedown', e => e.preventDefault());
      lista.addEventListener('click', e => { const o = e.target.closest('.sel-op'); if (o) escolher(o.dataset.v); });
      lista.addEventListener('mousemove', e => { const o = e.target.closest('.sel-op'); if (o && !o.classList.contains('ativo')) marcar(itens().indexOf(o)); });
      if (busca) busca.addEventListener('input', () => { const t = busca.value.toLowerCase().trim(); lista.querySelectorAll('.sel-op').forEach(o => o.classList.toggle('escondida', !o.textContent.toLowerCase().includes(t))); marcar(0); });
      if (!toque) (busca || btn).focus({ preventScroll: true });   /* no toque, focar a busca abriria o teclado sozinho */
      painel.addEventListener('keydown', teclas);
      if (!folha) { document.addEventListener('pointerdown', fora, true); window.addEventListener('scroll', rolagem, true); }
      window.addEventListener('resize', aoRedimensionar);
    }
    function teclas(e) {
      const it = [...painel.querySelectorAll('.sel-op:not(.escondida)')];
      if (e.key === 'ArrowDown') { e.preventDefault(); mover(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); mover(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (it[ativo]) escolher(it[ativo].dataset.v); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); fechar(true); }
      function mover(d) { ativo = (ativo + d + it.length) % it.length; painel.querySelectorAll('.ativo').forEach(x => x.classList.remove('ativo')); it[ativo].classList.add('ativo'); rolarLista(painel.querySelector('.sel-lista'), it[ativo]); }
    }
    btn.addEventListener('click', abrir);
    btn.addEventListener('keydown', e => {
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); abrir(); return; }
      if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey) {      /* digitar a inicial escolhe a opção */
        clearTimeout(tbuf); buffer += e.key.toLowerCase(); tbuf = setTimeout(() => buffer = '', 700);
        const o = [...sel.options].find(o => o.value && o.textContent.toLowerCase().startsWith(buffer)); if (o) escolher(o.value);
      }
    });
  };
  A.focarPrimeiroErro = raiz => { const i = raiz.querySelector('[aria-invalid=true]'); if (i) (i._sel || i).focus(); };
  A.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* campo de senha com botão de mostrar/ocultar (HTML pronto para as telas) */
  A.htmlSenha = (id, rotulo, auto, extra) => `<div class="linha"><label for="${id}">${rotulo}</label><div class="linha-valor"><input id="${id}" name="${id}" type="password" autocomplete="${auto}" maxlength="128" required>
    <button type="button" class="ver-senha" data-alvo="${id}" aria-label="Mostrar senha" aria-pressed="false"><i class="fa-solid fa-eye-slash"></i></button></div>${extra || ''}<div class="msg-erro" id="${id}-erro" role="alert"></div></div>`;
  A.ativarVerSenha = raiz => raiz.querySelectorAll('.ver-senha').forEach(b => A.verSenha(b, document.getElementById(b.dataset.alvo)));

  return A;
})();
