/* ti.js — Painel da TI: guarda de acesso, abas, novo acesso, convites e permissões por ferramenta.
   Fala com as rotas /api/ti/* (Vercel). IMPORTANTE: esconder o painel aqui NÃO é segurança; quem autoriza é o servidor
   (token com claim perfil=ti e conferência no Firestore em toda rota). */
window.TI = (function () {
  const $ = s => document.querySelector(s), esc = s => Tela.esc(s);
  const FERR_PADRAO = [['filtro', 'Filtro'], ['indicador', 'Indicadores'], ['pdf_excel', 'PDF / Excel'], ['altas-pendentes', 'Altas pendentes'], ['acessos', 'Sistemas e acessos']];
  const PERFIS = { usuario: 'Usuário', ti: 'TI' };
  const VINCULOS = ['Estatutário', 'REDA', 'CLT', 'Cargo comissionado', 'Cedido', 'Terceirizado', 'Cooperado', 'Residente', 'Estagiário', 'Voluntário'];
  let FERRAMENTAS = FERR_PADRAO.map(([id, nome]) => ({ id, nome }));
  const PRESET = { usuario: ['filtro', 'indicador', 'acessos'], ti: FERR_PADRAO.map(f => f[0]) };
  const aviso = (tipo, icone, msg) => `<div class="alerta ${tipo}"><i class="fa-solid ${icone}"></i><span>${msg}</span></div>`;

  const API = {
    sessao: () => Api.get('ti/sessao'),
    /* coleção "ferramentas" (leitura liberada a quem está logado); se falhar, usa a lista embutida */
    async ferramentas() {
      try {
        const s = await fb.db.collection('ferramentas').orderBy('ordem').get();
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
    auditoria: cursor => Api.get('ti/auditoria', { cursor })
  };

  const CSS = `.ti-abas{margin-bottom:18px}.ti-bloq{max-width:520px;margin:12vh auto;text-align:center}.ti-bloq i{font-size:2rem;color:var(--erro)}
.ti-grade{display:grid;grid-template-columns:minmax(240px,320px) 1fr;gap:20px}@media(max-width:760px){.ti-grade{grid-template-columns:1fr}}
.ti-u{display:flex;flex-direction:column;gap:2px;width:100%;padding:10px 12px;text-align:left;background:transparent;border:0;border-bottom:1px solid var(--borda);border-radius:10px}.ti-u small{color:var(--texto-mudo)}.ti-u.ativo{background:var(--primaria-suave);color:var(--primaria)}
.ti-f{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 4px;border-bottom:1px solid var(--borda)}.ti-f input{width:20px;height:20px;accent-color:var(--primaria)}
.ti-campos{display:grid;gap:10px;margin:14px 0}.ti-campos input,.ti-campos select{padding:10px 12px;border:1px solid var(--borda);border-radius:12px;background:var(--superficie);color:inherit;font:inherit}
.ti-modal{position:fixed;inset:0;z-index:50;display:grid;place-items:center;background:rgba(0,0,0,.45)}.ti-modal .cartao{width:min(460px,92vw)}`;

  function bloquear(r) {
    const falha = r && !r.ok && r.dados && r.dados.http !== 403 && r.dados.http !== 401;   /* erro do servidor, não falta de permissão */
    document.querySelector('.pagina').innerHTML = falha
      ? '<div class="cartao ti-bloq"><i class="fa-solid fa-triangle-exclamation"></i><h2 style="margin:10px 0 6px">Não foi possível abrir o painel</h2><p>' + esc(r.dados.erro || 'Erro desconhecido.') + '</p></div>'
      : '<div class="cartao ti-bloq"><i class="fa-solid fa-lock"></i><h2 style="margin:10px 0 6px">Acesso restrito à TI</h2><p>Esta área é exclusiva do perfil da TI. Se você precisa dela, fale com a coordenação.</p></div>';
  }

  /* ---- Permissões ---- */
  function montarPermissoes(painel) {
    painel.innerHTML = `<div class="ti-grade"><div class="cartao"><label class="busca"><i class="fa-solid fa-magnifying-glass"></i><input id="tiBusca" type="search" placeholder="Buscar usuário" aria-label="Buscar usuário" autocomplete="off"></label><div id="tiUsers" style="margin-top:8px"></div></div><div class="cartao" id="tiEd"><p class="vazio">Escolha um usuário para ver e alterar as ferramentas que ele acessa.</p></div></div>`;
    let sel = null, ferr = [], lista = [];
    const carregar = async () => {
      const r = await API.usuarios($('#tiBusca').value.trim());
      if (!r.ok) { $('#tiUsers').innerHTML = `<p class="vazio">${esc(r.dados.erro || 'Não foi possível carregar.')}</p>`; return; }
      lista = r.dados;
      $('#tiUsers').innerHTML = r.dados.length ? r.dados.map(u => `<button type="button" class="ti-u${sel && sel.id === u.id ? ' ativo' : ''}" data-id="${u.id}"><b>${esc(u.nome)}</b><small>${PERFIS[u.perfil] || u.perfil} · ${u.ferramentas.length} ferramenta${u.ferramentas.length === 1 ? '' : 's'}${u.status !== 'ativo' ? ' · ' + esc(u.status) : ''}</small></button>`).join('') : '<p class="vazio">Nenhum usuário encontrado.</p>';
    };
    const editor = u => {
      sel = u;
      $('#tiEd').innerHTML = `<h3 class="cartao-cab"><i class="fa-solid fa-user-lock"></i>${esc(u.nome)}</h3>
        <div class="ti-campos"><label>Perfil<select id="tiPerfil">${Object.entries(PERFIS).map(([k, v]) => `<option value="${k}"${k === u.perfil ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
        <div id="tiFerr">${ferr.map(f => `<label class="ti-f"><span>${esc(f.nome)}</span><input type="checkbox" value="${f.id}"${u.ferramentas.includes(f.id) ? ' checked' : ''}></label>`).join('')}</div>
        <div class="ti-campos"><input id="tiMotivo" maxlength="200" placeholder="Motivo da alteração (fica no registro)" aria-label="Motivo da alteração"></div>
        <div id="tiRet"></div><div class="acoes-ficha"><button class="btn principal" id="tiSalvar" type="button"><i class="fa-solid fa-floppy-disk"></i> Salvar permissões</button></div>`;
      $('#tiPerfil').addEventListener('change', e => { if (e.target.value === 'ti' && !confirm('O perfil TI libera este painel e todas as ferramentas. Confirmar?')) { e.target.value = u.perfil; return; } document.querySelectorAll('#tiFerr input').forEach(c => c.checked = PRESET[e.target.value].includes(c.value)); });
      $('#tiSalvar').addEventListener('click', async () => {
        const motivo = $('#tiMotivo').value.trim(), perfil = $('#tiPerfil').value, ids = [...document.querySelectorAll('#tiFerr input:checked')].map(c => c.value);
        if (!motivo) { $('#tiRet').innerHTML = '<div class="alerta erro"><i class="fa-solid fa-circle-exclamation"></i><span>Informe o motivo da alteração.</span></div>'; return; }
        if (!confirm('Alterar as permissões de ' + u.nome + '?')) return;
        const b = $('#tiSalvar'); b.disabled = true; const r = await API.salvarPermissoes(u.id, { perfil, ferramentas: ids, motivo }); b.disabled = false;
        if (!r.ok) { $('#tiRet').innerHTML = `<div class="alerta erro"><i class="fa-solid fa-circle-exclamation"></i><span>${esc(r.dados.erro)}</span></div>`; return; }
        Tela.aviso('Permissões salvas'); u.perfil = perfil; u.ferramentas = ids; await carregar();
      });
    };
    $('#tiUsers').addEventListener('click', async e => { const b = e.target.closest('.ti-u'); if (!b) return; const u = lista.find(x => x.id === b.dataset.id); if (u) { editor(u); carregar(); } });
    let t; $('#tiBusca').addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });
    API.ferramentas().then(r => { ferr = r.dados; }); carregar();
  }

  /* ---- modais (Novo acesso, Convite) ---- */
  function modal(titulo, icone, corpo, aoEnviar, rotuloEnviar) {
    const m = document.createElement('div'); m.className = 'ti-modal';
    m.innerHTML = `<form class="cartao"><h3 class="cartao-cab"><i class="fa-solid ${icone}"></i>${titulo}</h3><div class="ti-campos">${corpo}</div><div id="tiRet"></div><div class="acoes-ficha"><button class="btn" type="button" data-x>Fechar</button><button class="btn principal" type="submit">${rotuloEnviar}</button></div></form>`;
    document.body.appendChild(m);
    const f = m.querySelector('form'), ret = m.querySelector('#tiRet'), enviar = f.querySelector('[type=submit]');
    m.addEventListener('click', e => { if (e.target === m || e.target.dataset.x !== undefined) m.remove(); });
    f.addEventListener('submit', async e => {
      e.preventDefault(); enviar.disabled = true; ret.innerHTML = '';
      const r = await aoEnviar(f);
      if (!r.ok) { enviar.disabled = false; const c = r.dados.campos ? ' ' + Object.values(r.dados.campos).map(esc).join(' ') : ''; ret.innerHTML = aviso('erro', 'fa-circle-exclamation', esc(r.dados.erro || 'Não foi possível concluir.') + c); return; }
      enviar.remove(); ret.innerHTML = r.html;
      const cp = ret.querySelector('[data-copiar]'); if (cp) cp.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(cp.dataset.copiar).then(() => Tela.aviso('Copiado'), () => Tela.aviso('Não foi possível copiar')); });
      if (r.depois) r.depois();
    });
    return f;
  }
  const copiavel = t => `<code>${esc(t)}</code> <button type="button" class="btn mini" data-copiar="${esc(t)}"><i class="fa-regular fa-copy"></i> Copiar</button>`;
  const opcoesFerr = () => FERRAMENTAS.map(f => `<label class="ti-f"><span>${esc(f.nome)}</span><input type="checkbox" name="ferr" value="${esc(f.id)}"${PRESET.usuario.includes(f.id) ? ' checked' : ''}></label>`).join('');

  /* TI cria um acesso (conta real com CPF e e-mail). A pessoa define a senha em "Esqueci minha senha" na tela de entrada. */
  function novoCadastro(aoCriar) {
    const f = modal('Novo acesso', 'fa-user-plus', `<input name="nome" placeholder="Nome completo" required maxlength="120"><input name="cpf" placeholder="CPF" inputmode="numeric" required maxlength="14" autocomplete="off"><input name="email" type="email" placeholder="E-mail" required maxlength="254" autocomplete="off"><select name="unidade" required><option value="">Unidade</option></select><select name="vinculo" required><option value="">Vínculo</option>${VINCULOS.map(v => `<option>${esc(v)}</option>`).join('')}</select><div>${opcoesFerr()}</div><p class="vazio">O perfil TI é dado depois, em Permissões.</p>`,
      async f => {
        const r = await API.criarUsuario({ nome: f.nome.value.trim(), cpf: f.cpf.value.trim(), email: f.email.value.trim(), unidade: f.unidade.value, vinculo: f.vinculo.value, perfil: 'usuario', ferramentas: [...f.querySelectorAll('[name=ferr]:checked')].map(c => c.value) });
        if (!r.ok) return r;
        return { ok: true, depois: aoCriar, html: aviso('ok', 'fa-circle-check', `Acesso criado.<br><small>Avise a pessoa para tocar em "Esqueci minha senha" na tela de entrada e informar o CPF: o link para criar a senha vai para o e-mail cadastrado.</small>`) };
      }, 'Criar acesso');
    Auth.firebase.unidades().then(r => { if (r.ok) f.unidade.insertAdjacentHTML('beforeend', r.dados.map(u => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join('')); });
  }

  function novoConvite() {
    modal('Gerar convite', 'fa-ticket', `<label>Validade<select name="dias"><option value="1">1 dia</option><option value="7" selected>7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option></select></label><div>${opcoesFerr()}</div><p class="vazio">Uso único. Quem se cadastrar com o código já entra com o acesso liberado.</p>`,
      async f => {
        const r = await API.criarConvite({ perfilInicial: 'usuario', ferramentasIniciais: [...f.querySelectorAll('[name=ferr]:checked')].map(c => c.value), expiraEm: Date.now() + (+f.dias.value) * 864e5 - 60e3 });
        return r.ok ? { ok: true, html: aviso('ok', 'fa-ticket', `Convite: ${copiavel(r.dados.codigo)}<br><small>Vale até ${new Date(r.dados.expiraEm).toLocaleDateString('pt-BR')}.</small>`) } : r;
      }, 'Gerar código');
  }

  async function iniciar(opcoes) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const s = await API.sessao();
    if (!s.ok || s.dados.perfil !== 'ti') return bloquear(s);   /* nega por padrão */
    API.ferramentas();
    const pag = document.querySelector('.pagina'), cad = pag.querySelector('section.cartao');
    const abas = document.createElement('div'); abas.className = 'segmento ti-abas'; abas.setAttribute('role', 'group');
    abas.innerHTML = '<button type="button" class="ativo" data-a="cad">Cadastros</button><button type="button" data-a="per">Permissões de acesso</button>';
    const painel = document.createElement('div'); painel.hidden = true; cad.before(abas); cad.after(painel);
    const pil = document.querySelector('.pilulas'), recarregar = opcoes && opcoes.recarregar;
    const mk = (cls, icone, rotulo, fn) => { const b = document.createElement('button'); b.className = 'btn' + cls; b.type = 'button'; b.innerHTML = `<i class="fa-solid ${icone}"></i> ${rotulo}`; b.addEventListener('click', fn); pil.prepend(b); return b; };
    const botoes = [mk('', 'fa-ticket', 'Gerar convite', novoConvite), mk(' principal', 'fa-user-plus', 'Novo acesso', () => novoCadastro(recarregar))];
    abas.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; abas.querySelectorAll('button').forEach(x => x.classList.toggle('ativo', x === b)); const per = b.dataset.a === 'per'; cad.hidden = per; painel.hidden = !per; botoes.forEach(x => { x.hidden = per; }); if (per && !painel.dataset.ok) { painel.dataset.ok = 1; montarPermissoes(painel); } });
    return true;
  }
  return { iniciar, API };
})();
