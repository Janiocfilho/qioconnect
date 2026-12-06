/* ti.js — Painel TI: guarda de acesso, abas, novo acesso, convites e permissões por ferramenta.
   Fala com as rotas /api/ti/* (Vercel). IMPORTANTE: esconder o painel aqui NÃO é segurança; quem autoriza é o servidor
   (token com claim perfil=ti e conferência no Firestore em toda rota). Visual: padrão iOS do site (grupos, linhas, interruptores, folhas e alertas). */
window.TI = (function () {
  const $ = s => document.querySelector(s), esc = s => Tela.esc(s);
  /* nomes, ícones e cores iguais aos do menu do index (cada ferramenta tem a mesma identidade em todo o site) */
  const FERR_PADRAO = [['filtro', 'Filtro Avançado'], ['indicador', 'Atendimentos'], ['pdf_excel', 'Relatório MP'], ['altas-pendentes', 'Altas Pendentes'], ['acessos', 'Sistemas & Acessos']];
  const FERR_VISUAL = { filtro: ['fa-sliders', 'ic-roxo'], indicador: ['fa-chart-pie', 'ic-azul'], pdf_excel: ['fa-file-pdf', 'ic-vermelho'], 'altas-pendentes': ['fa-user-doctor', 'ic-verde'], acessos: ['fa-arrow-up-right-from-square', 'ic-laranja'] };
  const NOME_FERR = Object.fromEntries(FERR_PADRAO);   /* o nome do menu vale mesmo que a coleção "ferramentas" use outro */
  const nomeFerr = f => NOME_FERR[f.id] || f.nome;
  const visual = id => FERR_VISUAL[id] || ['fa-toolbox', 'ic-cinza'];
  const PERFIS = { usuario: 'Usuário', ti: 'TI' };
  const VINCULOS = ['Estatutário', 'REDA', 'CLT', 'Cargo comissionado', 'Cedido', 'Terceirizado', 'Cooperado', 'Residente', 'Estagiário', 'Voluntário'];
  let MEU_UID = '';
  let FERRAMENTAS = FERR_PADRAO.map(([id, nome]) => ({ id, nome }));
  try { const c = JSON.parse(localStorage.getItem('cm_ferramentas2') || 'null'); if (c && Array.isArray(c.l) && c.l.length) FERRAMENTAS = c.l; } catch (e) { /* lista embutida */ }
  const PRESET = { usuario: ['filtro', 'indicador', 'acessos'], ti: FERR_PADRAO.map(f => f[0]) };
  const aviso = (tipo, icone, msg) => `<div class="alerta ${tipo}"><i class="fa-solid ${icone}"></i><span>${msg}</span></div>`;
  const iniciais = n => String(n || '').split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase();

  const API = {
    sessao: () => Api.get('ti/sessao'),
    /* coleção "ferramentas" (leitura liberada a quem está logado). Usa a última lista guardada no aparelho (12 h) e só então o Firestore,
       que é o pedaço mais pesado da página; se falhar, usa a lista embutida. */
    async ferramentas() {
      let c = null; try { c = JSON.parse(localStorage.getItem('cm_ferramentas2') || 'null'); } catch (e) { /* sem cache */ }
      if (c && Array.isArray(c.l) && c.l.length) { FERRAMENTAS = c.l; if (Date.now() - c.t < 43200000) return { ok: true, dados: c.l }; }
      try {
        const s = await (await fb.firestore()).collection('ferramentas').orderBy('ordem').get();
        const l = s.docs.filter(d => d.data().ativa !== false).map(d => ({ id: d.id, nome: d.data().nome }));
        if (l.length) { FERRAMENTAS = l; try { localStorage.setItem('cm_ferramentas2', JSON.stringify({ t: Date.now(), l })); } catch (e) { /* segue */ } return { ok: true, dados: l }; }
      } catch (e) { /* usa a lista atual */ }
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
    return `<label class="ti-linha"><span class="ic-sq ${cor}"><i class="fa-solid ${ic}"></i></span><span class="ti-tx"><span class="ti-nm">${esc(nomeFerr(f))}</span></span><input type="checkbox" class="ti-sw"${nome ? ` name="${nome}"` : ''} value="${esc(f.id)}"${marcado ? ' checked' : ''}></label>`;
  };
  const vazioEditor = () => `<div class="grupo"><div class="ti-vazio"><span class="ic-sq ic-indigo"><i class="fa-solid fa-user-lock"></i></span><b>Permissões de acesso</b><span>Escolha um usuário na lista para ver e alterar o perfil e as ferramentas que ele acessa.</span></div></div>`;
  const rotuloU = u => [PERFIS[u.perfil] || u.perfil, u.ferramentas.length + ' ferramenta' + (u.ferramentas.length === 1 ? '' : 's'), u.status !== 'ativo' ? u.status : ''].filter(Boolean).join(' · ');

  /* ---- Permissões ---- */
  /* esqueleto da lista de usuários (aparece no mesmo instante em que a aba abre) */
  const ESQ_USUARIOS = Array.from({ length: 6 }, (_, i) => `<div class="ti-u sk" aria-hidden="true"><span class="ti-av sk-b"></span><span class="ti-tx"><span class="sk-b" style="width:${[58, 46, 64, 40, 52, 44][i]}%;height:13px"></span><span class="sk-b" style="width:${[34, 28, 38, 30, 26, 32][i]}%;height:10px;margin-top:7px"></span></span></div>`).join('');
  /* a lista da aba Permissões é só de memória (tem dados pessoais); passar o mouse na aba já começa a buscá-la */
  const cachePerm = new Map(); let aquecida = null;
  function aquecerPermissoes() { if (!aquecida && !cachePerm.has('')) aquecida = API.usuarios('').then(r => { if (r.ok) cachePerm.set('', r.dados); aquecida = null; return r; }); return aquecida; }

  function montarPermissoes(painel, recarregar) {
    painel.innerHTML = `<div class="ti-grade">
      <div class="ti-col">
        <label class="busca-ios"><i class="fa-solid fa-magnifying-glass"></i><input id="tiBusca" type="search" placeholder="Buscar por nome ou CPF completo" aria-label="Buscar usuário" autocomplete="off"></label>
        <h3 class="grupo-t ti-gt">Usuários</h3>
        <div class="grupo ti-lista" id="tiUsers" aria-busy="true">${ESQ_USUARIOS}</div>
      </div>
      <div class="ti-col" id="tiEd">${vazioEditor()}</div>
    </div>`;
    let sel = null, ferr = FERRAMENTAS, lista = [], seq = 0;   /* ferr já começa com a lista guardada: o editor nunca abre sem ferramentas */

    const linhaU = u => `<button type="button" class="ti-u${sel && sel.id === u.id ? ' ativo' : ''}" data-id="${esc(u.id)}"><span class="ti-av">${esc(iniciais(u.nome))}</span><span class="ti-tx"><span class="ti-nm">${esc(u.nome)}</span><span class="ti-sub">${esc(rotuloU(u))}</span></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`;
    const desenhar = (dados, q, animar) => {
      lista = dados; const cx = $('#tiUsers'), antes = new Set([...cx.querySelectorAll('.ti-u[data-id]')].map(n => n.dataset.id));
      cx.innerHTML = lista.length ? lista.map(linhaU).join('') : `<p class="vazio aparece">${q ? 'Nenhum usuário encontrado para esta busca.' : 'Nenhum usuário encontrado.'}</p>`;
      Tela.entrar([...cx.querySelectorAll('.ti-u')].filter(n => animar || !antes.has(n.dataset.id)), 12);
    };
    /* silencioso = refresca sem esqueleto nem animação (depois de salvar/excluir) */
    const carregar = async silencioso => {
      const q = $('#tiBusca').value.trim(), meu = ++seq, cx = $('#tiUsers');
      let mostrou = false;
      if (!silencioso) {
        if (cachePerm.has(q)) { desenhar(cachePerm.get(q), q, true); mostrou = true; }          /* o que já se sabe aparece na hora */
        else if (cx.querySelector('.ti-u:not(.sk)')) cx.classList.add('carregando');             /* a lista anterior fica esmaecida */
        else cx.innerHTML = ESQ_USUARIOS;
        cx.setAttribute('aria-busy', 'true');
      }
      const r = await ((!q && aquecida) || API.usuarios(q));
      if (meu !== seq) return;                                                                     /* resposta de uma busca antiga: descarta */
      cx.classList.remove('carregando'); cx.setAttribute('aria-busy', 'false');
      if (!r.ok) { if (!mostrou) cx.innerHTML = `<p class="vazio">${esc(r.dados.erro || 'Não foi possível carregar.')}</p>`; return; }
      const mudou = JSON.stringify(r.dados) !== JSON.stringify(lista);
      cachePerm.set(q, r.dados);
      if (mostrou && !mudou) return;                                                               /* nada mudou: não mexe na tela */
      desenhar(r.dados, q, !silencioso);
    };

    const editor = u => {
      sel = u; $('#tiEd').classList.remove('aparece'); void $('#tiEd').offsetWidth; $('#tiEd').classList.add('aparece');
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
        const b = $('#tiSalvar'), rot = b.innerHTML; b.disabled = true; b.setAttribute('aria-busy', 'true'); b.innerHTML = '<span class="spinner" aria-hidden="true"></span> Salvando…';
        const r = await API.salvarPermissoes(u.id, { perfil, ferramentas: ids, motivo }); b.disabled = false; b.removeAttribute('aria-busy'); b.innerHTML = rot;
        if (!r.ok) { $('#tiRet').innerHTML = aviso('erro', 'fa-circle-exclamation', esc(r.dados.erro)); return; }
        Tela.aviso('Permissões salvas'); u.perfil = perfil; u.ferramentas = ids; cachePerm.clear(); desenhar(lista, $('#tiBusca').value.trim(), false); editor(u); carregar(true);
      });

      const ex = $('#tiExcluir');
      if (ex) ex.addEventListener('click', async () => {
        if (!(await confirmar({ titulo: 'Excluir conta?', texto: 'A conta de ' + u.nome + ' será apagada do banco de dados e deixará de aparecer no painel. Isso não pode ser desfeito.', ok: 'Excluir', perigo: true }))) return;
        ex.disabled = true; ex.querySelector('span').textContent = 'Excluindo…'; const r = await API.excluir(u.id); ex.disabled = false; ex.querySelector('span').textContent = 'Excluir conta';
        if (!r.ok) { $('#tiRet').innerHTML = aviso('erro', 'fa-circle-exclamation', esc(r.dados.erro || 'Não foi possível excluir.')); return; }
        Tela.aviso('Conta excluída'); sel = null; $('#tiEd').innerHTML = vazioEditor(); cachePerm.clear(); desenhar(lista.filter(x => x.id !== u.id), $('#tiBusca').value.trim(), false); carregar(true); if (recarregar) recarregar();
      });
    };

    $('#tiUsers').addEventListener('click', e => {
      const b = e.target.closest('.ti-u'); if (!b) return;
      const u = lista.find(x => x.id === b.dataset.id); if (!u) return;
      editor(u); $('#tiUsers').querySelectorAll('.ti-u').forEach(x => x.classList.toggle('ativo', x === b));   /* só troca a marcação: não rebusca a lista */
      if (matchMedia('(max-width:820px)').matches) $('#tiEd').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    let t; $('#tiBusca').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => carregar(), 220); });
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

  /* abas, botões e o painel de permissões já vêm no HTML (nada aparece "de repente" quando este script carrega): aqui só se liga o comportamento.
     opcoes.sessao = Promise com a checagem de perfil (a página a obtém junto com a primeira lista, numa só chamada). */
  async function iniciar(opcoes) {
    const sessao = (opcoes && opcoes.sessao) || API.sessao();
    const abas = document.getElementById('tiAbas'), cad = document.getElementById('cadastros'), painel = document.getElementById('painelPerm');
    const recarregar = opcoes && opcoes.recarregar;
    const bConv = document.getElementById('btnConvite'), bNovo = document.getElementById('btnNovo'), botoes = [bConv, bNovo];
    bConv.addEventListener('click', novoConvite); bNovo.addEventListener('click', () => novoCadastro(recarregar));
    abas.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      abas.querySelectorAll('button').forEach(x => x.classList.toggle('ativo', x === b));
      const per = b.dataset.a === 'per'; cad.hidden = per; painel.hidden = !per; botoes.forEach(x => { x.hidden = per; });
      if (!per) return;
      painel.classList.remove('entra'); void painel.offsetWidth; painel.classList.add('entra');
      if (!painel.dataset.ok) { painel.dataset.ok = 1; montarPermissoes(painel, recarregar); }
    });
    const aq = e => { const b = e.target.closest && e.target.closest('button[data-a=per]'); if (b && !painel.dataset.ok) aquecerPermissoes(); };
    abas.addEventListener('pointerover', aq); abas.addEventListener('pointerdown', aq);
    const s = await sessao;
    if (!s.ok || s.dados.perfil !== 'ti') { bloquear(s); return false; }   /* nega por padrão */
    MEU_UID = s.dados.uid || '';
    /* a lista de ferramentas só é buscada com a tela livre (e quase sempre vem do cache do aparelho) */
    (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => API.ferramentas(), { timeout: 5000 });
    return true;
  }
  return { iniciar, API, confirmar, editarFicha, uid: () => MEU_UID };
})();
