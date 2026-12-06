/* ti.js — Painel TI: guarda de acesso, abas, novo acesso, convites e permissões por ferramenta.
   Fala com as rotas /api/ti/* (Vercel). IMPORTANTE: esconder o painel aqui NÃO é segurança; quem autoriza é o servidor
   (token com claim perfil=ti e conferência no Firestore em toda rota). Visual: padrão iOS do site (grupos, linhas, interruptores, folhas e alertas). */
window.TI = (function () {
  const $ = s => document.querySelector(s), esc = s => Tela.esc(s);
  const FERR_PADRAO = [['filtro', 'Filtro'], ['indicador', 'Indicadores'], ['pdf_excel', 'PDF / Excel'], ['altas-pendentes', 'Altas pendentes'], ['acessos', 'Sistemas e acessos']];
  const FERR_VISUAL = { filtro: ['fa-filter', 'ic-azul'], indicador: ['fa-chart-pie', 'ic-laranja'], pdf_excel: ['fa-file-excel', 'ic-verde'], 'altas-pendentes': ['fa-clock', 'ic-vermelho'], acessos: ['fa-link', 'ic-indigo'] };
  const visual = id => FERR_VISUAL[id] || ['fa-toolbox', 'ic-cinza'];
  const PERFIS = { usuario: 'Usuário', ti: 'TI' };
  const VINCULOS = ['Estatutário', 'REDA', 'CLT', 'Cargo comissionado', 'Cedido', 'Terceirizado', 'Cooperado', 'Residente', 'Estagiário', 'Voluntário'];
  let MEU_UID = '';
  let FERRAMENTAS = FERR_PADRAO.map(([id, nome]) => ({ id, nome }));
  const PRESET = { usuario: ['filtro', 'indicador', 'acessos'], ti: FERR_PADRAO.map(f => f[0]) };
  const aviso = (tipo, icone, msg) => `<div class="alerta ${tipo}"><i class="fa-solid ${icone}"></i><span>${msg}</span></div>`;
  const iniciais = n => String(n || '').split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase();

  const API = {
    sessao: () => Api.get('ti/sessao'),
    /* coleção "ferramentas" (leitura liberada a quem está logado); se falhar, usa a lista embutida */
    async ferramentas() {
      try {
        const s = await (await fb.firestore()).collection('ferramentas').orderBy('ordem').get();
        const l = s.docs.filter(d => d.data().ativa !== false).map(d => ({ id: d.id, nome: d.data().nome }));
        if (l.length) { FERRAMENTAS = l; return { ok: true, dados: l }; }
      } catch (e) { /* usa a lista embutida */ }
      return { ok: true, dados: FERRAMENTAS };
    },
    /* sem busca: usuários ativos; com busca (nome ou CPF completo): qualquer situação */
    async usuarios(q) { const r = await Api.get('ti/usuarios', q ? { q } : { status: 'ativo' }); return r.ok ? { ok: true, dados: r.dados.itens } : r; },
    salvarPermissoes: (id, corpo) => Api.post('ti/permissoes', Object.assign({ id }, corpo)),
    criarUsuario: d => Api.post('ti/usuarios', d),
    criarConvite: d => Api.post('ti/convites', d),
    excluir: (id, motivo) => Api.post('ti/excluir', { id, motivo }),
    editarFicha: (id, ficha) => Api.post('ti/editar', { id, ficha }),
    auditoria: cursor => Api.get('ti/auditoria', { cursor })
  };

  const CSS = `
.ti-abas.segmento{display:flex;width:100%;max-width:440px;margin-bottom:18px}.ti-abas button{flex:1}
.ti-bloq{max-width:520px;margin:12vh auto;text-align:center}.ti-bloq i{font-size:2rem;color:var(--erro)}
.btn.perigo{color:var(--erro)}.btn.perigo:hover{color:var(--erro);background:var(--erro-fundo)}

/* Permissões: lista à esquerda, editor à direita */
.ti-grade{display:grid;grid-template-columns:minmax(260px,340px) minmax(0,1fr);gap:24px;align-items:start}
@media(max-width:820px){.ti-grade{grid-template-columns:minmax(0,1fr)}}
.ti-col .grupo{overflow:hidden;border-radius:14px}
.ti-gt{margin-top:20px}.ti-col>.grupo-t{margin-left:16px}
.ti-lista{max-height:min(560px,60vh);overflow:auto}
.ti-u{position:relative;display:flex;align-items:center;gap:12px;width:100%;min-height:58px;padding:8px 14px 8px 16px;text-align:left;font:inherit;color:var(--texto);background:transparent;border:0;cursor:pointer;transition:background-color .15s var(--ease)}
.ti-u+.ti-u::before{content:"";position:absolute;top:0;left:66px;right:0;height:.5px;background:rgba(60,60,67,.18)}
.ti-u:hover{background:rgba(118,118,128,.07)}.ti-u:active{background:rgba(118,118,128,.16)}
.ti-u.ativo{background:var(--primaria-suave)}.ti-u.ativo .ti-nm{color:var(--primaria)}
.ti-u>.fa-chevron-right{font-size:.8rem;color:#C7C7CC}
.ti-av{flex-shrink:0;display:grid;place-items:center;width:38px;height:38px;font-size:.82rem;font-weight:700;color:var(--primaria);background:var(--primaria-suave);border-radius:50%}
.ti-av.g{width:56px;height:56px;font-size:1.1rem}
.ti-tx{flex:1;min-width:0;display:flex;flex-direction:column}
.ti-nm{font-size:.95rem;font-weight:500;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ti-sub{margin-top:1px;font-size:.76rem;line-height:1.3;color:var(--texto-mudo)}
.ti-cab{display:flex;align-items:center;gap:14px;padding:16px}
.ti-cab .ti-nm{font-size:1.1rem;font-weight:600;white-space:normal}
.ti-seg-l{padding:12px 16px}.ti-seg{display:flex;width:100%}.ti-seg button{flex:1}
.ti-linha{position:relative;display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:8px 16px;font:inherit;text-align:left;color:var(--texto);background:transparent;border:0;cursor:pointer}
.ti-linha+.ti-linha::before{content:"";position:absolute;top:0;left:60px;right:0;height:.5px;background:rgba(60,60,67,.18)}
.ti-linha.livre{cursor:text}
.ti-in{width:100%;padding:10px 0;font:inherit;font-size:.95rem;color:var(--texto);background:transparent!important;border:0!important;box-shadow:none!important;outline:0}
.ti-in::placeholder{color:#B4B4B9}
.ti-sw{-webkit-appearance:none;appearance:none;position:relative;flex-shrink:0;width:46px;height:28px;margin:0;border-radius:999px;background:rgba(120,120,128,.32);cursor:pointer;transition:background-color .25s var(--ease)}
.ti-sw::after{content:"";position:absolute;top:2px;left:2px;width:24px;height:24px;border-radius:50%;background:#FFF;box-shadow:0 2px 5px rgba(0,0,0,.28);transition:transform .25s var(--ease)}
.ti-sw:checked{background:var(--primaria)}.ti-sw:checked::after{transform:translateX(18px)}
.ti-sw:focus-visible{outline:2px solid var(--primaria);outline-offset:2px}
.ti-ret:not(:empty){margin-top:16px}
.ti-err:not(:empty){margin:0 0 16px}.ti-sh-corpo .linha.ti-invalido{box-shadow:inset 3px 0 0 var(--erro)}.ti-sh-corpo .linha.ti-invalido label{color:var(--erro)}
.ti-acoes{margin-top:18px}.ti-acoes .btn{width:100%;justify-content:center;padding:13px 16px;font-size:1rem;border-radius:12px}
.ti-perigo{margin-top:18px}.ti-perigo .ti-linha{justify-content:center;gap:8px;color:var(--erro);font-weight:500}.ti-perigo .ti-linha:hover{background:var(--erro-fundo)}
.ti-vazio{display:flex;flex-direction:column;align-items:center;gap:6px;padding:40px 24px;text-align:center;color:var(--texto-mudo);font-size:.88rem}
.ti-vazio b{margin-top:8px;font-size:1rem;color:var(--texto)}
.ti-vazio .ic-sq{width:52px;height:52px;border-radius:13px}.ti-vazio .ic-sq i{font-size:1.7rem}
.ti-lista .vazio,.ti-vazio+.vazio{padding:24px 16px}

/* folhas (Novo acesso, Convite) */
.ti-modal{position:fixed;inset:0;z-index:50;display:flex;align-items:flex-end;justify-content:center;padding:0;background:rgba(0,0,0,.38);animation:tiFundo .2s ease}
@media(min-width:640px){.ti-modal{align-items:center;padding:24px}}
.ti-sheet{width:min(480px,100%);max-height:92vh;display:flex;flex-direction:column;overflow:hidden;background:var(--fundo);border-radius:22px 22px 0 0;box-shadow:0 20px 60px rgba(0,0,0,.3);animation:tiSobe .3s var(--ease)}
@media(min-width:640px){.ti-sheet{border-radius:22px}}
.ti-sh-cab{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;padding:14px 16px;background:var(--superficie);border-bottom:.5px solid rgba(60,60,67,.18)}
.ti-sh-cab h3{font-size:1rem;font-weight:600;text-align:center}
.ti-txt-btn{padding:6px 4px;font:inherit;font-size:1rem;color:var(--primaria);background:none;border:0;cursor:pointer}
.ti-txt-btn.forte{justify-self:end;font-weight:600}.ti-txt-btn:first-child{justify-self:start}
.ti-txt-btn:disabled{opacity:.4}.ti-txt-btn:active{opacity:.6}
.ti-sh-corpo{overflow:auto;padding:18px 16px 22px;display:flex;flex-direction:column}
.ti-sh-corpo>*{flex-shrink:0}
.ti-sh-corpo .grupo-t{margin-top:18px}.ti-sh-corpo .grupo-t:first-child{margin-top:0}
.ti-sh-corpo .grupo{overflow:hidden;border-radius:14px}
.ti-sh-corpo .linha .linha-valor select{width:100%;padding:11px 0;font:inherit;font-size:.92rem;text-align:right;text-align-last:right;color:var(--texto-opaco);background:transparent;border:0;outline:0;-webkit-appearance:none;appearance:none;cursor:pointer}
.ti-cod{padding:3px 8px;font-size:.95rem;letter-spacing:.04em;background:var(--preenchimento);border-radius:8px;user-select:all}
@keyframes tiFundo{from{opacity:0}to{opacity:1}}
@keyframes tiSobe{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}
html[data-tema=escuro] .alerta-ios{background:rgba(44,44,46,.96)}
html[data-tema=escuro] .ti-sh-cab{background:var(--superficie)}`;

  function bloquear(r) {
    const falha = r && !r.ok && r.dados && r.dados.http !== 403 && r.dados.http !== 401;   /* erro do servidor, não falta de permissão */
    document.querySelector('.pagina').innerHTML = falha
      ? '<div class="cartao ti-bloq"><i class="fa-solid fa-triangle-exclamation"></i><h2 style="margin:10px 0 6px">Não foi possível abrir o painel</h2><p>' + esc(r.dados.erro || 'Erro desconhecido.') + '</p></div>'
      : '<div class="cartao ti-bloq"><i class="fa-solid fa-lock"></i><h2 style="margin:10px 0 6px">Acesso restrito à TI</h2><p>Esta área é exclusiva do perfil da TI. Se você precisa dela, fale com a coordenação.</p></div>';
  }

  /* ---- alerta de confirmação no estilo iOS; devolve Promise<boolean> ---- */
  function confirmar({ titulo, texto, ok = 'Confirmar', perigo = false }) {
    return new Promise(resolve => {
      const f = document.createElement('div'); f.className = 'alerta-fundo'; f.setAttribute('role', 'presentation');
      f.innerHTML = `<div class="alerta-ios" role="alertdialog" aria-modal="true"><h3>${esc(titulo)}</h3><p>${esc(texto || '')}</p><div class="acoes"><button type="button" data-n>Cancelar</button><button type="button" data-s${perigo ? ' class="perigo"' : ''}>${esc(ok)}</button></div></div>`;
      document.body.appendChild(f);
      requestAnimationFrame(() => f.classList.add('on'));
      const tecla = e => { if (e.key === 'Escape') fim(false); };
      const fim = v => { f.classList.remove('on'); document.removeEventListener('keydown', tecla); setTimeout(() => f.remove(), 230); resolve(v); };
      document.addEventListener('keydown', tecla);
      f.addEventListener('click', e => { if (e.target === f || e.target.hasAttribute('data-n')) fim(false); else if (e.target.hasAttribute('data-s')) fim(true); });
      f.querySelector('[data-n]').focus();
    });
  }

  /* linha de ferramenta: ícone colorido + nome + interruptor */
  const linhaFerr = (f, marcado, nome) => {
    const [ic, cor] = visual(f.id);
    return `<label class="ti-linha"><span class="ic-sq ${cor}"><i class="fa-solid ${ic}"></i></span><span class="ti-tx"><span class="ti-nm">${esc(f.nome)}</span></span><input type="checkbox" class="ti-sw"${nome ? ` name="${nome}"` : ''} value="${esc(f.id)}"${marcado ? ' checked' : ''}></label>`;
  };
  const vazioEditor = () => `<div class="grupo"><div class="ti-vazio"><span class="ic-sq ic-indigo"><i class="fa-solid fa-user-lock"></i></span><b>Permissões de acesso</b><span>Escolha um usuário na lista para ver e alterar o perfil e as ferramentas que ele acessa.</span></div></div>`;
  const rotuloU = u => [PERFIS[u.perfil] || u.perfil, u.ferramentas.length + ' ferramenta' + (u.ferramentas.length === 1 ? '' : 's'), u.status !== 'ativo' ? u.status : ''].filter(Boolean).join(' · ');

  /* ---- Permissões ---- */
  function montarPermissoes(painel, recarregar) {
    painel.innerHTML = `<div class="ti-grade">
      <div class="ti-col">
        <label class="busca-ios"><i class="fa-solid fa-magnifying-glass"></i><input id="tiBusca" type="search" placeholder="Buscar por nome ou CPF completo" aria-label="Buscar usuário" autocomplete="off"></label>
        <h3 class="grupo-t ti-gt">Usuários</h3>
        <div class="grupo ti-lista" id="tiUsers"></div>
      </div>
      <div class="ti-col" id="tiEd">${vazioEditor()}</div>
    </div>`;
    let sel = null, ferr = [], lista = [];

    const carregar = async () => {
      const r = await API.usuarios($('#tiBusca').value.trim());
      if (!r.ok) { $('#tiUsers').innerHTML = `<p class="vazio">${esc(r.dados.erro || 'Não foi possível carregar.')}</p>`; return; }
      lista = r.dados;
      $('#tiUsers').innerHTML = lista.length
        ? lista.map(u => `<button type="button" class="ti-u${sel && sel.id === u.id ? ' ativo' : ''}" data-id="${esc(u.id)}"><span class="ti-av">${esc(iniciais(u.nome))}</span><span class="ti-tx"><span class="ti-nm">${esc(u.nome)}</span><span class="ti-sub">${esc(rotuloU(u))}</span></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`).join('')
        : '<p class="vazio">Nenhum usuário encontrado.</p>';
    };

    const editor = u => {
      sel = u;
      $('#tiEd').innerHTML = `
        <div class="grupo"><div class="ti-cab"><span class="ti-av g">${esc(iniciais(u.nome))}</span><div class="ti-tx"><span class="ti-nm">${esc(u.nome)}</span><span class="ti-sub">${esc(rotuloU(u))}</span></div></div></div>
        <h3 class="grupo-t ti-gt">Perfil</h3>
        <div class="grupo"><div class="ti-seg-l"><div class="segmento ti-seg" id="tiPerfil" role="group" aria-label="Perfil">${Object.entries(PERFIS).map(([k, v]) => `<button type="button" data-v="${k}" class="${k === u.perfil ? 'ativo' : ''}">${v}</button>`).join('')}</div></div></div>
        <p class="grupo-r">O perfil TI libera o painel da TI e todas as ferramentas.</p>
        <h3 class="grupo-t ti-gt">Ferramentas</h3>
        <div class="grupo" id="tiFerr">${ferr.map(f => linhaFerr(f, u.ferramentas.includes(f.id))).join('')}</div>
        <h3 class="grupo-t ti-gt">Motivo da alteração</h3>
        <div class="grupo"><label class="ti-linha livre"><input id="tiMotivo" class="ti-in" maxlength="200" placeholder="Fica no registro de auditoria" aria-label="Motivo da alteração" autocomplete="off"></label></div>
        <div class="ti-ret" id="tiRet"></div>
        <div class="ti-acoes"><button class="btn principal" id="tiSalvar" type="button"><i class="fa-solid fa-floppy-disk"></i> Salvar permissões</button></div>
        ${u.id === MEU_UID ? '' : '<div class="grupo ti-perigo"><button type="button" class="ti-linha" id="tiExcluir"><i class="fa-solid fa-trash"></i><span>Excluir conta</span></button></div>'}`;

      $('#tiPerfil').addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        const novo = b.dataset.v; if (novo === $('#tiPerfil .ativo').dataset.v) return;
        if (novo === 'ti' && !(await confirmar({ titulo: 'Dar perfil TI?', texto: 'O perfil TI libera o painel da TI e todas as ferramentas.', ok: 'Dar perfil TI' }))) return;
        $('#tiPerfil').querySelectorAll('button').forEach(x => x.classList.toggle('ativo', x === b));
        document.querySelectorAll('#tiFerr input').forEach(c => { c.checked = PRESET[novo].includes(c.value); });
      });

      $('#tiSalvar').addEventListener('click', async () => {
        const motivo = $('#tiMotivo').value.trim(), perfil = $('#tiPerfil .ativo').dataset.v, ids = [...document.querySelectorAll('#tiFerr input:checked')].map(c => c.value);
        if (!motivo) { $('#tiRet').innerHTML = aviso('erro', 'fa-circle-exclamation', 'Informe o motivo da alteração.'); $('#tiMotivo').focus(); return; }
        if (!(await confirmar({ titulo: 'Alterar permissões?', texto: 'As permissões de ' + u.nome + ' serão alteradas.', ok: 'Alterar' }))) return;
        const b = $('#tiSalvar'); b.disabled = true; const r = await API.salvarPermissoes(u.id, { perfil, ferramentas: ids, motivo }); b.disabled = false;
        if (!r.ok) { $('#tiRet').innerHTML = aviso('erro', 'fa-circle-exclamation', esc(r.dados.erro)); return; }
        Tela.aviso('Permissões salvas'); u.perfil = perfil; u.ferramentas = ids; await carregar(); editor(u);
      });

      const ex = $('#tiExcluir');
      if (ex) ex.addEventListener('click', async () => {
        if (!(await confirmar({ titulo: 'Excluir conta?', texto: 'A conta de ' + u.nome + ' será apagada do banco de dados e deixará de aparecer no painel. Isso não pode ser desfeito.', ok: 'Excluir', perigo: true }))) return;
        ex.disabled = true; ex.querySelector('span').textContent = 'Excluindo…'; const r = await API.excluir(u.id); ex.disabled = false; ex.querySelector('span').textContent = 'Excluir conta';
        if (!r.ok) { $('#tiRet').innerHTML = aviso('erro', 'fa-circle-exclamation', esc(r.dados.erro || 'Não foi possível excluir.')); return; }
        Tela.aviso('Conta excluída'); sel = null; $('#tiEd').innerHTML = vazioEditor(); await carregar(); if (recarregar) recarregar();
      });
    };

    $('#tiUsers').addEventListener('click', e => {
      const b = e.target.closest('.ti-u'); if (!b) return;
      const u = lista.find(x => x.id === b.dataset.id); if (!u) return;
      editor(u); carregar();
      if (matchMedia('(max-width:820px)').matches) $('#tiEd').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    let t; $('#tiBusca').addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });
    API.ferramentas().then(r => { ferr = r.dados; }); carregar();
  }

  /* ---- folhas (Novo acesso, Convite) ---- */
  function modal(titulo, corpo, aoEnviar, rotuloEnviar) {
    const m = document.createElement('div'); m.className = 'ti-modal';
    m.innerHTML = `<form class="ti-sheet" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><div class="ti-sh-cab"><button class="ti-txt-btn" type="button" data-x>Fechar</button><h3>${esc(titulo)}</h3><button class="ti-txt-btn forte" type="submit">${esc(rotuloEnviar)}</button></div><div class="ti-sh-corpo"><div class="ti-ret ti-err" id="tiErr" role="alert"></div>${corpo}<div class="ti-ret" id="tiRet"></div></div></form>`;
    document.body.appendChild(m);
    const f = m.querySelector('form'), ret = m.querySelector('#tiRet'), err = m.querySelector('#tiErr'), enviar = f.querySelector('[type=submit]'), fechar = f.querySelector('[data-x]');
    const sair = () => { document.removeEventListener('keydown', tecla); m.remove(); };
    const tecla = e => { if (e.key === 'Escape') sair(); };
    document.addEventListener('keydown', tecla);
    m.addEventListener('click', e => { if (e.target === m || e.target === fechar) sair(); });
    f.addEventListener('submit', async e => {
      e.preventDefault(); enviar.disabled = true; ret.innerHTML = ''; err.innerHTML = ''; f.querySelectorAll('.ti-invalido').forEach(x => x.classList.remove('ti-invalido'));
      let r; try { r = await aoEnviar(f); } catch (x) { console.error(x); r = { ok: false, dados: { erro: 'Falha ao salvar. Confira a conexão e tente de novo.' } }; }
      if (r.ok && r.fechar) { sair(); if (r.depois) r.depois(); return; }
      if (!r.ok) {
        enviar.disabled = false; const campos = (r.dados && r.dados.campos) || {}, c = Object.keys(campos).length ? ' ' + Object.values(campos).map(esc).join(' ') : '';
        err.innerHTML = aviso('erro', 'fa-circle-exclamation', esc((r.dados && r.dados.erro) || 'Não foi possível concluir.') + c);   /* no topo da folha: no fim ficava fora da tela */
        let primeiro = null;
        Object.keys(campos).forEach(k => { const el = f.elements[k]; if (el && el.closest) { const l = el.closest('.linha'); if (l) l.classList.add('ti-invalido'); primeiro = primeiro || el; } });
        err.scrollIntoView({ block: 'start', behavior: 'smooth' }); if (primeiro && primeiro.focus) primeiro.focus({ preventScroll: true });
        return;
      }
      enviar.style.visibility = 'hidden'; fechar.textContent = 'Concluir'; ret.innerHTML = r.html;
      const cp = ret.querySelector('[data-copiar]'); if (cp) cp.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(cp.dataset.copiar).then(() => Tela.aviso('Copiado'), () => Tela.aviso('Não foi possível copiar')); });
      if (r.depois) r.depois();
    });
    /* listas no estilo iOS do resto do site (lista flutuante / folha no celular) no lugar do <select> nativo */
    if (window.Auth && Auth.selecionar) f.querySelectorAll('select').forEach(sl => { try { Auth.selecionar(sl); } catch (e) { /* fica o nativo */ } });
    const p = f.querySelector('input,select'); if (p) p.focus();
    return f;
  }
  const copiavel = t => `<code class="ti-cod">${esc(t)}</code> <button type="button" class="btn mini" data-copiar="${esc(t)}"><i class="fa-solid fa-copy"></i> Copiar</button>`;
  const secaoFerr = () => `<h3 class="grupo-t">Ferramentas liberadas</h3><div class="grupo">${FERRAMENTAS.map(f => linhaFerr(f, PRESET.usuario.includes(f.id), 'ferr')).join('')}</div>`;
  /* linha de formulário (rótulo à esquerda, valor à direita), como nos ajustes do iOS */
  const campo = (id, rotulo, entrada) => `<div class="linha"><label for="tiN_${id}">${rotulo}</label><div class="linha-valor">${entrada}</div></div>`;

  /* TI cria um acesso (conta real com CPF e e-mail). A pessoa define a senha em "Esqueci minha senha" na tela de entrada. */
  function novoCadastro(aoCriar) {
    const f = modal('Novo acesso', `<div class="grupo">
        ${campo('nome', 'Nome', '<input id="tiN_nome" name="nome" placeholder="Nome completo" required maxlength="120" autocomplete="off">')}
        ${campo('cpf', 'CPF', '<input id="tiN_cpf" name="cpf" placeholder="000.000.000-00" inputmode="numeric" required maxlength="14" autocomplete="off">')}
        ${campo('email', 'E-mail', '<input id="tiN_email" name="email" type="email" placeholder="nome@dominio.com" required maxlength="254" autocomplete="off">')}
      </div>
      <h3 class="grupo-t">Lotação</h3>
      <div class="grupo">
        ${campo('unidade', 'Unidade', '<select id="tiN_unidade" name="unidade" required><option value="">Selecione</option></select>')}
        ${campo('vinculo', 'Vínculo', `<select id="tiN_vinculo" name="vinculo" required><option value="">Selecione</option>${VINCULOS.map(v => `<option>${esc(v)}</option>`).join('')}</select>`)}
      </div>
      ${secaoFerr()}
      <p class="grupo-r">O perfil TI é dado depois, em Permissões de acesso.</p>`,
      async f => {
        const r = await API.criarUsuario({ nome: f.nome.value.trim(), cpf: f.cpf.value.trim(), email: f.email.value.trim(), unidade: f.unidade.value, vinculo: f.vinculo.value, perfil: 'usuario', ferramentas: [...f.querySelectorAll('[name=ferr]:checked')].map(c => c.value) });
        if (!r.ok) return r;
        return { ok: true, depois: aoCriar, html: aviso('ok', 'fa-circle-check', `Acesso criado.<br><small>Avise a pessoa para tocar em "Esqueci minha senha" na tela de entrada e informar o CPF: o link para criar a senha vai para o e-mail cadastrado.</small>`) };
      }, 'Criar');
    Auth.firebase.unidades().then(r => { if (r.ok) f.unidade.insertAdjacentHTML('beforeend', r.dados.map(u => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join('')); });
  }

  function novoConvite() {
    modal('Gerar convite', `<div class="grupo">${campo('dias', 'Validade', '<select id="tiN_dias" name="dias"><option value="1">1 dia</option><option value="7" selected>7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option></select>')}</div>
      ${secaoFerr()}
      <p class="grupo-r">Uso único. Quem se cadastrar com o código já entra com o acesso liberado.</p>`,
      async f => {
        const r = await API.criarConvite({ perfilInicial: 'usuario', ferramentasIniciais: [...f.querySelectorAll('[name=ferr]:checked')].map(c => c.value), expiraEm: Date.now() + (+f.dias.value) * 864e5 - 60e3 });
        return r.ok ? { ok: true, html: aviso('ok', 'fa-ticket', `Convite: ${copiavel(r.dados.codigo)}<br><small>Vale até ${new Date(r.dados.expiraEm).toLocaleDateString('pt-BR')}.</small>`) } : r;
      }, 'Gerar');
  }

  /* ---- TI edita as informações da ficha (folha com todos os campos) ---- */
  const ESTADOS_CIVIS = ['Solteiro(a)', 'Casado(a)', 'União estável', 'Separado(a)', 'Divorciado(a)', 'Viúvo(a)'];
  const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
  const GRAUS = ['Fundamental incompleto', 'Fundamental completo', 'Médio incompleto', 'Médio completo', 'Técnico', 'Superior incompleto', 'Superior completo', 'Pós-graduação', 'Mestrado', 'Doutorado'];
  const maskCpf = v => String(v || '').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  const maskTel = v => String(v || '').replace(/^(\d\d)(\d{5})(\d{4})$/, '($1) $2-$3').replace(/^(\d\d)(\d{4})(\d{4})$/, '($1) $2-$3');
  const isoParaBr = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v).split('-').reverse().join('/') : String(v || '');
  const fmtData = v => { const d = String(v || '').replace(/\D/g, '').slice(0, 8); return d.slice(0, 2) + (d.length > 2 ? '/' + d.slice(2, 4) : '') + (d.length > 4 ? '/' + d.slice(4) : ''); };
  /* dd/mm/aaaa -> aaaa-mm-dd; '' se vazio; null se a data não existe */
  const brParaIso = v => { v = String(v || '').trim(); if (!v) return ''; const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v); if (!m) return null; const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])); return d.getUTCFullYear() === +m[3] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[1] ? m[3] + '-' + m[2] + '-' + m[1] : null; };
  const maskCep = v => String(v || '').replace(/^(\d{5})(\d{3})$/, '$1-$2');
  /* [campo, rótulo, tipo, opções]: tipo = texto | data | num | email | lista */
  const GRUPOS_FICHA = [
    ['Dados pessoais', [['nome', 'Nome', 'texto'], ['dataNascimento', 'Nascimento', 'data'], ['estadoCivil', 'Estado civil', 'lista', ESTADOS_CIVIS], ['naturalidade', 'Naturalidade', 'texto'], ['ufNaturalidade', 'UF', 'lista', UFS], ['nacionalidade', 'Nacionalidade', 'texto'], ['nomeMae', 'Nome da mãe', 'texto'], ['nomePai', 'Nome do pai', 'texto'], ['numDependentes', 'Dependentes', 'num']]],
    ['Documentos e contato', [['cpf', 'CPF', 'num'], ['rg', 'RG', 'texto'], ['matricula', 'Matrícula', 'texto'], ['email', 'E-mail', 'email'], ['telefone', 'Telefone', 'num']]],
    ['Endereço', [['endereco', 'Endereço', 'texto'], ['complemento', 'Complemento', 'texto'], ['bairro', 'Bairro', 'texto'], ['cidade', 'Cidade', 'texto'], ['cep', 'CEP', 'num']]],
    ['Formação', [['grauInstrucao', 'Instrução', 'lista', GRAUS], ['curso', 'Curso', 'texto'], ['instituicao', 'Instituição', 'texto'], ['anoIngressoCurso', 'Ano de ingresso', 'num'], ['anoConclusaoCurso', 'Ano de conclusão', 'num']]],
    ['Vínculo e função', [['unidade', 'Unidade', 'lista'], ['vinculo', 'Vínculo', 'lista', VINCULOS], ['dataInicio', 'Início', 'data'], ['cargo', 'Cargo', 'texto'], ['profissao', 'Profissão', 'texto'], ['cbo', 'CBO', 'num'], ['especialidade', 'Especialidade', 'texto'], ['cargaHoraria', 'Carga horária (h/sem)', 'num'], ['conselho', 'Conselho', 'texto']]]
  ];
  const OBRIGATORIOS = ['nome', 'cpf', 'email', 'unidade', 'vinculo'];
  const ROTULO_CAMPO = {}; GRUPOS_FICHA.forEach(g => g[1].forEach(c => { ROTULO_CAMPO[c[0]] = c[1]; }));

  /* ficha = dados atuais ({} se o acesso não tem ficha); unidades = [[id, nome], ...]; aoSalvar(dados) recebe { ficha, usuario, alterados } */
  function editarFicha({ ficha, usuario, unidades, aoSalvar }) {
    const f0 = Object.assign({}, ficha || {}), mask = { cpf: maskCpf, telefone: maskTel, cep: maskCep, dataNascimento: isoParaBr, dataInicio: isoParaBr };
    f0.nome = f0.nome || (usuario && usuario.nome) || ''; f0.unidade = f0.unidade || (usuario && usuario.unidade) || ''; f0.vinculo = f0.vinculo || (usuario && usuario.vinculo) || '';
    f0.matricula = f0.matriculaDerivadaDoCpf ? '' : (f0.matricula || '');
    const opcoes = (lista, atual, req) => `<option value="">${req ? 'Selecione' : '—'}</option>` + lista.map(o => { const [v, n] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(n)}</option>`; }).join('');
    const entrada = ([k, , tipo, lista]) => {
      const v = (mask[k] || (x => x))(f0[k] == null ? '' : f0[k]), req = OBRIGATORIOS.includes(k), r = req ? ' required' : '';
      if (tipo === 'lista') {
        let ops = k === 'unidade' ? unidades.slice() : lista.slice();
        if (v && !ops.some(o => (Array.isArray(o) ? o[0] : o) === v)) ops.push([v, v]);
        return `<select id="tiN_${k}" name="${k}"${r}>${opcoes(ops, v, req)}</select>`;
      }
      if (tipo === 'data') return `<input id="tiN_${k}" name="${k}" type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" value="${esc(v)}" autocomplete="off" data-data>`;
      if (tipo === 'email') return `<input id="tiN_${k}" name="${k}" type="email" value="${esc(v)}" maxlength="254"${r} autocomplete="off">`;
      if (k === 'matricula') return `<input id="tiN_${k}" name="${k}" value="${esc(v)}" maxlength="20" placeholder="Vazio = início do CPF" autocomplete="off">`;
      return `<input id="tiN_${k}" name="${k}" value="${esc(v)}" maxlength="160"${tipo === 'num' ? ' inputmode="numeric"' : ''}${r} autocomplete="off">`;
    };
    const corpo = GRUPOS_FICHA.map(([titulo, cs]) => `<h3 class="grupo-t">${titulo}</h3><div class="grupo">${cs.map(c => campo(c[0], c[1], entrada(c))).join('')}</div>`).join('')
      + '<p class="grupo-r">A senha de acesso não muda. Alterar o CPF ou o e-mail muda também o que a pessoa usa para entrar e recuperar a senha.</p>';
    const folha = modal('Editar ficha', corpo, async f => {
      const dados = {}, invalidas = {};
      GRUPOS_FICHA.forEach(g => g[1].forEach(([k, rot, tipo]) => {
        const v = f.elements[k].value.trim();
        if (tipo === 'data') { const iso = brParaIso(v); if (iso === null) invalidas[k] = rot + ': data inválida, use dd/mm/aaaa.'; dados[k] = iso || ''; } else dados[k] = v;
      }));
      if (Object.keys(invalidas).length) return { ok: false, dados: { erro: 'Revise os campos destacados.', campos: invalidas } };
      const r = await API.editarFicha(usuario.id, dados);
      if (!r.ok) { if (r.dados.campos) r.dados.campos = Object.fromEntries(Object.entries(r.dados.campos).map(([k, m]) => [k, (ROTULO_CAMPO[k] || k) + ': ' + m])); return r; }
      Tela.aviso(r.dados.alterados.length ? 'Ficha atualizada' : 'Nenhuma alteração');
      return { ok: true, fechar: true, depois: () => { if (r.dados.alterados.length) aoSalvar(r.dados); } };
    }, 'Salvar');
    /* a data se formata sozinha enquanto digita: 25122026 -> 25/12/2026 */
    folha.addEventListener('input', e => { if (e.target.matches && e.target.matches('[data-data]')) e.target.value = fmtData(e.target.value); });
  }

  async function iniciar(opcoes) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const sessao = API.sessao();   /* a checagem corre em paralelo; abas e botões já ficam no lugar (sem a tela pular) */
    const pag = document.querySelector('.pagina'), cad = pag.querySelector('section.cartao');
    const abas = document.createElement('div'); abas.className = 'segmento ti-abas'; abas.setAttribute('role', 'group');
    abas.innerHTML = '<button type="button" class="ativo" data-a="cad">Cadastros</button><button type="button" data-a="per">Permissões de acesso</button>';
    const painel = document.createElement('div'); painel.hidden = true; cad.before(abas); cad.after(painel);
    const pil = document.querySelector('.pilulas'), recarregar = opcoes && opcoes.recarregar;
    const mk = (cls, icone, rotulo, fn) => { const b = document.createElement('button'); b.className = 'btn' + cls; b.type = 'button'; b.innerHTML = `<i class="fa-solid ${icone}"></i> ${rotulo}`; b.addEventListener('click', fn); pil.prepend(b); return b; };
    const botoes = [mk('', 'fa-ticket', 'Gerar convite', novoConvite), mk(' principal', 'fa-user-plus', 'Novo acesso', () => novoCadastro(recarregar))];
    abas.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; abas.querySelectorAll('button').forEach(x => x.classList.toggle('ativo', x === b)); const per = b.dataset.a === 'per'; cad.hidden = per; painel.hidden = !per; botoes.forEach(x => { x.hidden = per; }); if (per && !painel.dataset.ok) { painel.dataset.ok = 1; montarPermissoes(painel, recarregar); } });
    const s = await sessao;
    if (!s.ok || s.dados.perfil !== 'ti') { bloquear(s); return false; }   /* nega por padrão */
    MEU_UID = s.dados.uid || '';
    API.ferramentas();
    return true;
  }
  return { iniciar, API, confirmar, editarFicha, uid: () => MEU_UID };
})();
