// Teste offline do nó "Formatar para WhatsApp".
// Roda o código EXATO do nó (lido do JSON do workflow), fora do n8n.
// Uso (na raiz do repo):  node testes/formatar-whatsapp.test.js
const fs = require('fs');
const path = require('path');

const wf = JSON.parse(fs.readFileSync(
  path.join(__dirname, '..', 'n8n', 'workflows', 'agente-terra-firme-v1.json'), 'utf8'));
const no = wf.nodes.find(n => n.name === 'Formatar para WhatsApp');
const js = no.parameters.jsCode;
const formatar = (output, extra = {}) =>
  new Function('$json', js)({ output, ...extra }).json;

const casos = [
  ['F1', 'negrito com ** vira *',
    'Essa casa tem **3 quartos** e **2 vagas**.',
    'Essa casa tem *3 quartos* e *2 vagas*.'],
  ['F2', 'negrito certo (*) não muda',
    'Temos a *FAKE-0001* em Bragança.',
    'Temos a *FAKE-0001* em Bragança.'],
  ['F3', 'texto sem formatação não muda',
    'No momento não temos esse perfil. Quer ajustar a busca?',
    'No momento não temos esse perfil. Quer ajustar a busca?'],
  ['F4', 'títulos com # no início da linha perdem o #',
    '# Opções\n## Casa em Bragança\nTexto normal',
    'Opções\nCasa em Bragança\nTexto normal'],
  ['F5', 'link (com # e com ** em volta) fica certo',
    'Veja: **https://imobiliaria.selucia.workers.dev/imoveis/FAKE-0001**\nMapa: https://site.com/pagina#mapa',
    'Veja: *https://imobiliaria.selucia.workers.dev/imoveis/FAKE-0001*\nMapa: https://site.com/pagina#mapa'],
  ['F6', '# no meio da frase e "#1" não são título',
    'Imóvel #1 da lista e a hashtag #TerraFirme',
    'Imóvel #1 da lista e a hashtag #TerraFirme'],
  ['F7', 'lista com "* " e ** dentro (caso real do teste da v2)',
    '* **FAKE-0001** – Casa de 3 quartos\n* R$ 185.000',
    '* *FAKE-0001* – Casa de 3 quartos\n* R$ 185.000'],
  ['F8', '** sem fechamento não é tocado (não junta linhas)',
    'Preço: **R$ 185.000\nBairro: **Centro**',
    'Preço: **R$ 185.000\nBairro: *Centro*'],
  ['F9', 'emoji e quebras de linha preservados',
    'Oi! Sou a Clara 😊\n\nQuer **comprar** ou alugar?',
    'Oi! Sou a Clara 😊\n\nQuer *comprar* ou alugar?'],
];

let falhas = 0;
const linhas = casos.map(([caso, descricao, entrada, esperado]) => {
  const obtido = formatar(entrada).output;
  const ok = obtido === esperado;
  if (!ok) { falhas++; console.log(`  ${caso} obtido:  ${JSON.stringify(obtido)}\n  ${caso} esperado: ${JSON.stringify(esperado)}`); }
  return { caso, descricao, resultado: ok ? 'PASSOU' : 'FALHOU' };
});
console.table(linhas);

// Os outros campos (tools, modelo, erro) passam intactos para o registro.
const r = formatar('**x**', { tools: ['buscar_imoveis'], modelo: 'm', erro: null });
const preserva = JSON.stringify(r.tools) === '["buscar_imoveis"]' && r.modelo === 'm' && r.erro === null;
console.log(`${preserva ? 'PASSOU' : 'FALHOU'}: tools, modelo e erro passam intactos`);
if (!preserva) falhas++;

// O nó fica ENTRE a resposta da IA e o registro (o que vai para interacoes já é formatado).
const c = wf.connections;
const ligado = c['Resposta da IA'].main[0].map(x => x.node).join() === 'Formatar para WhatsApp' &&
  c['Formatar para WhatsApp'].main[0].map(x => x.node).join() === 'Registrar interação';
console.log(`${ligado ? 'PASSOU' : 'FALHOU'}: Resposta da IA → Formatar para WhatsApp → Registrar interação`);
if (!ligado) falhas++;

process.exit(falhas ? 1 : 0);
