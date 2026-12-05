'use strict';
const crypto = require('crypto');
const { UFS, VINCULOS, ESTADOS_CIVIS, GRAUS } = require('./constantes');

const dig = s => String(s == null ? '' : s).replace(/\D/g, '');
const limparTexto = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const semAcento = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const normBusca = s => semAcento(limparTexto(s)).toLowerCase();
const palavras = nome => [...new Set(normBusca(nome).split(' ').filter(p => p.length >= 2))].slice(0, 10);

function cpfValido(v) {
  const c = dig(v);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i); if (((s * 10) % 11) % 10 !== +c[t]) return false; }
  return true;
}
const emailValido = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
function dataISOValida(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
/* regra da senha de acesso (mesma do front); cpf = só dígitos, para impedir senha que contenha o CPF */
const regraSenha = (s, cpf) => (typeof s !== 'string' || s.length < 8 ? 'A senha deve ter pelo menos 8 caracteres.'
  : s.length > 128 ? 'Senha muito longa.'
  : !/\p{Ll}/u.test(s) ? 'A senha deve ter pelo menos uma letra minúscula.'
  : !/\p{Lu}/u.test(s) ? 'A senha deve ter pelo menos uma letra maiúscula.'
  : !/\d/.test(s) ? 'A senha deve ter pelo menos um número.'
  : cpf && s.replace(/\D/g, '').includes(cpf) ? 'Não use o CPF na senha.' : '');
const nomeCompleto = v => v.split(' ').length >= 2 && /^[\p{L}][\p{L}' .-]*$/u.test(v);

/* ---- código de convite: 12 caracteres sem ambiguidade (sem 0/O/1/I) ---- */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const normalizarCodigo = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const codigoValido = c => c.length === 12 && [...c].every(x => ALFABETO.includes(x));
const gerarCodigo = () => Array.from({ length: 12 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');
const formatarCodigo = c => c.match(/.{4}/g).join('-');

/* ---- ficha cadastral: devolve { ficha, erros } (erros = { campo: mensagem }) ---- */
/* opcoes.edicao (TI editando uma ficha): só nome, CPF, e-mail, unidade e vínculo continuam obrigatórios; matrícula vazia
   vira os 5 primeiros dígitos do CPF; a declaração (aceite) não é exigida. */
const NUCLEO_EDICAO = ['nome', 'cpf', 'email', 'unidade', 'vinculo'];
function validarFicha(corpo, opcoes) {
  const edicao = !!(opcoes && opcoes.edicao);
  const erros = {}, f = {}, ANO = new Date().getFullYear(), hoje = Date.now();
  corpo = corpo && typeof corpo === 'object' ? corpo : {};
  const ler = id => {
    const v = corpo[id];
    if (v == null) return '';
    if (typeof v !== 'string' && typeof v !== 'number') { erros[id] = 'Valor inválido.'; return ''; }
    return limparTexto(v);
  };
  const campo = (id, { obrig, max, valida, digitos }) => {
    let v = ler(id);
    if (erros[id]) return;
    if (digitos) v = dig(v);
    if (!v) { if (obrig && (!edicao || NUCLEO_EDICAO.includes(id))) erros[id] = 'Campo obrigatório.'; f[id] = ''; return; }
    if (v.length > max) { erros[id] = 'Texto muito longo.'; return; }
    const m = valida ? valida(v) : '';
    if (m) erros[id] = m; else f[id] = v;
  };
  const enumera = (lista) => v => lista.includes(v) ? '' : 'Selecione uma opção válida.';
  const ano = v => /^\d{4}$/.test(v) && +v >= 1950 && +v <= ANO + 10 ? '' : 'Ano inválido.';

  campo('nome', { obrig: 1, max: 120, valida: v => nomeCompleto(v) ? '' : 'Informe o nome e o sobrenome, somente com letras.' });
  campo('dataNascimento', { obrig: 1, max: 10, valida: v => { if (!dataISOValida(v)) return 'Data inválida.'; const i = (hoje - Date.parse(v + 'T00:00:00Z')) / (365.25 * 864e5); return i < 14 || i > 100 ? 'Data de nascimento inválida.' : ''; } });
  campo('estadoCivil', { obrig: 1, max: 30, valida: enumera(ESTADOS_CIVIS) });
  campo('numDependentes', { max: 2, digitos: 1 });
  campo('naturalidade', { obrig: 1, max: 80 });
  campo('ufNaturalidade', { obrig: 1, max: 2, valida: enumera(UFS) });
  campo('nacionalidade', { obrig: 1, max: 60 });
  campo('nomeMae', { obrig: 1, max: 120 });
  campo('nomePai', { obrig: 1, max: 120 });
  campo('cpf', { obrig: 1, max: 11, digitos: 1, valida: v => cpfValido(v) ? '' : 'CPF inválido. Confira os números.' });
  campo('rg', { obrig: 1, max: 25, valida: v => /^[A-Za-z0-9.\-/ ]{4,25}$/.test(v) ? '' : 'RG inválido.' });
  campo('email', { obrig: 1, max: 254, valida: v => emailValido(v) ? '' : 'E-mail inválido.' });
  campo('telefone', { obrig: 1, max: 11, digitos: 1, valida: v => [10, 11].includes(v.length) ? '' : 'Informe o DDD e o número.' });
  campo('cep', { obrig: 1, max: 8, digitos: 1, valida: v => v.length === 8 ? '' : 'CEP inválido.' });
  campo('cidade', { obrig: 1, max: 80 });
  campo('bairro', { obrig: 1, max: 80 });
  campo('endereco', { obrig: 1, max: 160 });
  campo('complemento', { max: 80 });
  campo('grauInstrucao', { obrig: 1, max: 40, valida: enumera(GRAUS) });
  campo('curso', { obrig: 1, max: 120 });
  campo('instituicao', { obrig: 1, max: 120 });
  campo('anoIngressoCurso', { obrig: 1, max: 4, valida: ano });
  campo('anoConclusaoCurso', { obrig: 1, max: 4, valida: ano });
  if (!erros.anoConclusaoCurso && !erros.anoIngressoCurso && f.anoConclusaoCurso && f.anoIngressoCurso && +f.anoConclusaoCurso < +f.anoIngressoCurso) erros.anoConclusaoCurso = 'A conclusão não pode ser anterior ao ingresso.';
  campo('unidade', { obrig: 1, max: 40, valida: v => /^[a-z0-9-]{2,40}$/.test(v) ? '' : 'Unidade inválida.' });
  campo('vinculo', { obrig: 1, max: 40, valida: enumera(VINCULOS) });
  campo('dataInicio', { max: 10, valida: v => !dataISOValida(v) ? 'Data inválida.' : (Date.parse(v + 'T00:00:00Z') < Date.parse('1950-01-01') || Date.parse(v + 'T00:00:00Z') > hoje + 366 * 864e5 ? 'Data fora do intervalo esperado.' : '') });
  campo('cargo', { max: 120 });
  campo('profissao', { max: 80 });
  campo('cbo', { max: 6, digitos: 1, valida: v => v.length === 6 ? '' : 'O CBO tem 6 dígitos.' });
  campo('especialidade', { max: 80 });
  campo('cargaHoraria', { max: 2, digitos: 1, valida: v => +v >= 1 && +v <= 80 ? '' : 'Informe de 1 a 80 horas.' });
  campo('conselho', { max: 60 });

  /* matrícula: informada ou derivada dos 5 primeiros dígitos do CPF */
  if (corpo.semMatricula === true || (edicao && !ler('matricula'))) { if (f.cpf) { f.matricula = f.cpf.slice(0, 5); f.matriculaDerivadaDoCpf = true; } }
  else {
    const m = ler('matricula');
    if (!m) erros.matricula = 'Informe a matrícula ou marque que não possui.';
    else if (!/^[A-Za-z0-9./-]{1,20}$/.test(m)) erros.matricula = 'Matrícula inválida.';
    else { f.matricula = m; f.matriculaDerivadaDoCpf = false; }
  }
  if (!edicao && corpo.aceite !== true) erros.aceite = 'É necessário confirmar a declaração.';
  return { ficha: f, erros };
}

module.exports = { dig, limparTexto, semAcento, normBusca, palavras, cpfValido, emailValido, dataISOValida, validarFicha, regraSenha, normalizarCodigo, codigoValido, gerarCodigo, formatarCodigo };
