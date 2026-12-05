'use strict';
/* Constantes compartilhadas pelas rotas e pelos scripts. Mantenha em sincronia com o front (auth.js / cadastro.html / ti.js). */

const FERRAMENTAS = [['filtro', 'Filtro'], ['indicador', 'Indicadores'], ['pdf_excel', 'PDF / Excel'], ['altas-pendentes', 'Altas pendentes'], ['acessos', 'Sistemas e acessos']];
const PERFIS = ['usuario', 'ti'];
const STATUS = ['pendente', 'ativo', 'recusado', 'desativado'];
const PRESET = { usuario: ['filtro', 'indicador', 'acessos'], ti: FERRAMENTAS.map(f => f[0]) };
const CAMPO_CONTADOR = { pendente: 'pendentes', ativo: 'ativos', recusado: 'recusados', desativado: 'desativados' };

const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
const VINCULOS = ['Estatutário','REDA','CLT','Cargo comissionado','Cedido','Terceirizado','Cooperado','Residente','Estagiário','Voluntário'];
const ESTADOS_CIVIS = ['Solteiro(a)','Casado(a)','União estável','Separado(a)','Divorciado(a)','Viúvo(a)'];
const GRAUS = ['Fundamental incompleto','Fundamental completo','Médio incompleto','Médio completo','Técnico','Superior incompleto','Superior completo','Pós-graduação','Mestrado','Doutorado'];

const UNIDADES = [
 {
  "id": "hgrs",
  "nome": "Hospital Geral Roberto Santos – HGRS"
 },
 {
  "id": "hge",
  "nome": "Hospital Geral do Estado – HGE"
 },
 {
  "id": "hgesf",
  "nome": "Hospital Geral Ernesto Simões Filho – HGESF"
 },
 {
  "id": "cican",
  "nome": "Centro Estadual de Oncologia da Bahia – CICAN"
 },
 {
  "id": "hgc",
  "nome": "Hospital Geral de Camaçari – HGC"
 },
 {
  "id": "ue-mae-hilda",
  "nome": "Unidade de Emergência do Curuzu (Mãe Hilda)"
 },
 {
  "id": "ue-cajazeiras",
  "nome": "Unidade de Emergência de Cajazeiras VIII (Prof. Hosannah)"
 },
 {
  "id": "ue-piraja",
  "nome": "Unidade de Emergência de Pirajá (Gercino Coelho)"
 },
 {
  "id": "hpjm",
  "nome": "Hospital Psiquiátrico Juliano Moreira – HPJM"
 },
 {
  "id": "heml",
  "nome": "Hospital Especializado Mário Leal – HEML"
 },
 {
  "id": "mtb",
  "nome": "Maternidade Tsylla Balbino - MTB"
 },
 {
  "id": "mas",
  "nome": "Maternidade Albert Sabin – MAS"
 },
 {
  "id": "cepred",
  "nome": "Centro de Prevenção e Reabilitação do Portador de Deficiência – CEPRED"
 },
 {
  "id": "creasi",
  "nome": "Centro de Referência Estadual de Atenção a Saúde do Idoso – CREASI"
 },
 {
  "id": "cedeba",
  "nome": "Centro Estadual Especializado em Diagnóstico, Assistência e Pesquisa – CEDEBA"
 },
 {
  "id": "cesat",
  "nome": "Centro de Estudos de Saúde do Trabalhador – CESAT"
 },
 {
  "id": "heom",
  "nome": "Hospital Especializado Octavio Mangabeira – HEOM"
 },
 {
  "id": "hgmf",
  "nome": "Hospital Geral Menandro de Faria – HGMF"
 },
 {
  "id": "cedap",
  "nome": "Centro Estadual Especializado em Diagnóstico, Assistência e Pesquisa – CEDAP"
 },
 {
  "id": "iperba",
  "nome": "Instituto de Perinatologia da Bahia – IPERBA"
 },
 {
  "id": "ciave",
  "nome": "Centro de Informações Antiveneno – CIAVE"
 },
 {
  "id": "mjbc",
  "nome": "Maternidade João Batista Caribé – MJBC"
 }
];

module.exports = { FERRAMENTAS, PERFIS, STATUS, PRESET, CAMPO_CONTADOR, UFS, VINCULOS, ESTADOS_CIVIS, GRAUS, UNIDADES };
