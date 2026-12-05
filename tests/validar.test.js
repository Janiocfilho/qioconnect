'use strict';
const test = require('node:test'), assert = require('node:assert');
const V = require('../api/_lib/validar');

const base = () => ({ nome: 'Ana Paula Souza', dataNascimento: '1990-05-14', estadoCivil: 'Solteiro(a)', naturalidade: 'Salvador', ufNaturalidade: 'BA', nacionalidade: 'Brasileira', nomeMae: 'Maria da Silva', nomePai: 'Não declarado', cpf: '111.444.777-35', rg: '12.345.678-90', semMatricula: true, email: 'ana@exemplo.com', telefone: '(71) 98888-7777', cep: '40000-000', cidade: 'Salvador', bairro: 'Centro', endereco: 'Rua das Flores, 100', grauInstrucao: 'Superior completo', curso: 'Enfermagem', instituicao: 'UFBA', anoIngressoCurso: '2008', anoConclusaoCurso: '2012', unidade: 'hgrs', vinculo: 'REDA', aceite: true });

test('cpf', () => { assert.ok(V.cpfValido('111.444.777-35')); assert.ok(!V.cpfValido('111.111.111-11')); assert.ok(!V.cpfValido('123')); });
test('ficha válida é normalizada', () => {
  const { ficha, erros } = V.validarFicha(base());
  assert.deepStrictEqual(erros, {});
  assert.strictEqual(ficha.cpf, '11144477735'); assert.strictEqual(ficha.telefone, '71988887777'); assert.strictEqual(ficha.cep, '40000000');
  assert.strictEqual(ficha.matricula, '11144'); assert.strictEqual(ficha.matriculaDerivadaDoCpf, true);
});
test('ficha inválida aponta os campos', () => {
  const c = base(); c.cpf = '111.111.111-11'; c.nome = 'Ana'; c.vinculo = 'X'; c.aceite = false; c.anoConclusaoCurso = '2000';
  const { erros } = V.validarFicha(c);
  ['cpf', 'nome', 'vinculo', 'aceite', 'anoConclusaoCurso'].forEach(k => assert.ok(erros[k], k));
});
test('rejeita tipos estranhos', () => { const c = base(); c.nome = { $ne: 1 }; assert.ok(V.validarFicha(c).erros.nome); });
test('matrícula obrigatória sem a marcação', () => { const c = base(); c.semMatricula = false; assert.ok(V.validarFicha(c).erros.matricula); });
test('convite', () => {
  const c = V.gerarCodigo(); assert.ok(V.codigoValido(c));
  assert.strictEqual(V.normalizarCodigo(V.formatarCodigo(c).toLowerCase()), c);
  assert.ok(!V.codigoValido('ABC'));
});
test('busca', () => { assert.strictEqual(V.normBusca('  João  PEDRO '), 'joao pedro'); assert.deepStrictEqual(V.palavras('Ana de Souza'), ['ana', 'de', 'souza']); });
test('regra da senha', () => {
  assert.ok(V.regraSenha('Ab1cde'));                 /* menos de 8 caracteres */
  assert.ok(V.regraSenha('somenteletrasaqui'));      /* sem número nem maiúscula */
  assert.ok(V.regraSenha('SOMENTEMAIUSCULA1'));      /* sem minúscula */
  assert.ok(V.regraSenha('senhaminuscula1'));        /* sem maiúscula */
  assert.ok(V.regraSenha('SenhaSemNumero'));         /* sem número */
  assert.ok(V.regraSenha('1234567890123'));
  assert.ok(V.regraSenha('Abc12345678901', '12345678901'));   /* contém o CPF */
  assert.strictEqual(V.regraSenha('Abcdef12'), '');           /* exatamente 8 */
  assert.strictEqual(V.regraSenha('Ação2026x'), '');          /* acentos valem como letra */
  assert.strictEqual(V.regraSenha('SenhaForte2026'), '');
});

test('validarFicha em modo edição: só o núcleo é obrigatório e a matrícula vazia vira a do CPF', () => {
  const { validarFicha } = require('../api/_lib/validar');
  const base = { nome: 'Maria da Silva', cpf: '529.982.247-25', email: 'm@x.com', unidade: 'hgrs', vinculo: 'CLT' };
  const ok = validarFicha(base, { edicao: true });
  assert.deepStrictEqual(ok.erros, {}); assert.strictEqual(ok.ficha.matricula, '52998'); assert.strictEqual(ok.ficha.matriculaDerivadaDoCpf, true);
  assert.ok(validarFicha(Object.assign({}, base, { email: '' }), { edicao: true }).erros.email);
  assert.ok(validarFicha(Object.assign({}, base, { telefone: '123' }), { edicao: true }).erros.telefone);
  assert.ok(validarFicha(base).erros.dataNascimento, 'sem edição continua exigindo tudo');
});
