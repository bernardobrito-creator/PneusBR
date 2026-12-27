// Teste (21/12/2026): Lançar rápido (colar as mensagens do grupo, conferir e lançar) e o "onde caiu"
// (Brenda, Bernardo, caixa físico, José) no Registrar e no Caixa. Mensagens do grupo de 18 e 19/12; dados fictícios.
// Uso: ./testes/preparar-site.sh <rascunho> && node testes/rapido.js <rascunho>
// (<rascunho>/libs/node_modules precisa de xlsx e jsbarcode, como nos outros roteiros)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const SP = process.argv[2];
const dia = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toLocaleDateString('sv'); };
const HOJE = dia(0), ONTEM = dia(-1);
const sv = (id, nome, preco, cod) => ['servicos/' + id, { path: 'servicos/' + id, colecao: 'servicos', doc_id: id, data: { nome, preco, cod, ativo: true } }];
const migr = Object.fromEntries([
  ['config/geral', { path: 'config/geral', colecao: 'config', doc_id: 'geral', data: { loja: 'PneusBR', markup: 1.43, markupModo: 'planilha', arredondar: 'centavo', margem: 30, markupCat: {}, variaveis: [], taxaDebito: 2, taxaCredito: 4, fechamento: { fixoBloco: 300, fixoLoja: 250, fixoJoao: 80 } } }],
  sv('s1', 'Alinhamento P', 80, 'S05'), sv('s2', 'Balanceamento (2)', 50, 'S03'), sv('s3', 'Alinhamento e balanceamento', 150, 'S06'), sv('s4', 'Troca de óleo', 40, 'S07')
]);
const ok = (c, m, out) => { if (!c) out.falhas.push(m); };
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8791', '--bind', '127.0.0.1'], { cwd: path.join(SP, 'site'), stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch(); const out = { errors: [], falhas: [], c: {} };
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.route(/fonts\./, r => r.abort());
  await ctx.route(/supabase-js@/, r => r.fulfill({ path: path.join(SP, 'teste/mock-supabase.js'), contentType: 'application/javascript' }));
  await ctx.route(/xlsx@/, r => r.fulfill({ path: path.join(SP, 'libs/node_modules/xlsx/dist/xlsx.full.min.js'), contentType: 'application/javascript' }));
  await ctx.route(/jsbarcode@/, r => r.fulfill({ path: path.join(SP, 'libs/node_modules/jsbarcode/dist/JsBarcode.all.min.js'), contentType: 'application/javascript' }));
  await ctx.addInitScript(m => { if (!localStorage.getItem('mock-sb-db')) localStorage.setItem('mock-sb-db', JSON.stringify({ docs: m, membros: {}, users: {} })); window.__pbrTeste = api => { window.__api = api; }; }, migr);
  const A = await ctx.newPage();
  A.on('pageerror', e => out.errors.push(e.message)); A.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|planilha/i.test(m.text())) out.errors.push(m.text()); });
  await A.goto('http://127.0.0.1:8791/'); await A.waitForTimeout(600);
  await A.fill('#lc-nome', 'Bernardo'); await A.fill('#lc-email', 'loja@pneusbr.com'); await A.fill('#lc-senha', 'senha-forte-1'); await A.fill('#lc-senha2', 'senha-forte-1');
  await A.click('#f-criar button[type=submit]'); await A.waitForTimeout(3000);
  await A.evaluate(() => { location.hash = '#registrar'; }); await A.waitForFunction(() => window.__api && window.__api.S.servicos.size >= 4, null, { timeout: 30000 }).catch(() => { }); await A.waitForTimeout(800);
  const itens = () => A.evaluate(() => { const l = []; for (const L of window.__api.S.ledgers.values()) for (const x of L.itens || []) l.push({ d: L.data, k: x.k, nome: x.nome, sid: x.sid || null, total: x.total, caixa: x.caixa, pg: x.pg, parc: x.parc || null, quem: x.quem || null, conta: x.conta || null, cu: x.cu ?? null, origem: x.origem || null }); return l; });

  // 0) vistoria 27/12: abre no Registrar, botão Lançar no topo, telas sem uso fora do menu
  out.c.vist = await A.evaluate(() => ({ hash: location.hash, lancar: !!document.querySelector('#topo-lancar') && !document.querySelector('#topo-lancar').closest('[hidden]'), prod: document.querySelector('.rail a[data-tab="produtos"]').hidden, caixa: !document.querySelector('.rail a[data-tab="caixa"]').hidden }));
  ok(out.c.vist.hash === '#registrar' && out.c.vist.lancar && out.c.vist.prod && out.c.vist.caixa, 'abre no Registrar, com Lançar no topo, Caixa no menu e Produtos escondido', out);
  // 1) leitor das mensagens reais do grupo
  out.c.ler = await A.evaluate(() => window.__api.lerRapido([
    'Alinha 80 cred fabio',
    'Alinhamento e balanceamento 150 Pix Brenda',
    'Alinha 80 deb, mao de obra fabio',
    'Alinha 80 pix Bernardo',
    'Alinha dinh 70',
    'Troca de dois pneus + 2 balanceamentos. Cred 100 / Fabio',
    'pastilha 350 c220 cred lucas',
    '4 pneus 195/65R15 1660 custo 1137,45 parc 3x',
    'alinh 70 din na brenda',
    '[18/12/2026 09:12] Bernardo: oleo 40 pix bernardo',
    'sangria 50 din'
  ].join('\n')).map(r => ({ tipo: r.tipo, sid: r.sid, nome: r.nome, valor: r.valor, custo: r.custo, pg: r.pg, parc: r.parc, lugar: r.lugar, quem: r.quem })));
  const L = out.c.ler;
  ok(L.length === 11, '11 linhas lidas', out);
  ok(L[10].tipo === 'desp' && L[10].valor === 50 && L[10].pg === 'dinheiro', 'sangria vira saída de dinheiro', out);
  ok(L[0].sid === 's1' && L[0].valor === 80 && L[0].pg === 'credito' && L[0].quem === 'fabio', 'alinha 80 cred fabio', out);
  ok(L[1].sid === 's3' && L[1].valor === 150 && L[1].pg === 'pix' && L[1].lugar === 'brenda' && !L[1].quem, 'Pix Brenda é onde caiu, não quem fez', out);
  ok(L[2].pg === 'debito' && L[2].quem === 'fabio' && L[2].valor === 80, 'deb com vírgula e mão de obra', out);
  ok(L[3].lugar === 'bernardo' && !L[3].quem, 'pix Bernardo é onde caiu', out);
  ok(L[4].pg === 'dinheiro' && L[4].valor === 70 && L[4].sid === 's1', 'alinha dinh 70', out);
  ok(L[5].valor === 100 && L[5].pg === 'credito' && L[5].quem === 'fabio' && !L[5].sid && /dois pneus/i.test(L[5].nome) && /2 balanceamentos/.test(L[5].nome), 'troca de dois pneus: valor 100, sem serviço errado', out);
  ok(L[6].tipo === 'peca' && L[6].custo === 220 && L[6].valor === 350 && L[6].quem === 'lucas', 'peça com custo', out);
  ok(L[7].tipo === 'peca' && L[7].valor === 1660 && L[7].custo === 1137.45 && L[7].pg === 'parcelado' && L[7].parc === 3, 'pneus parcelado 3x com custo', out);
  ok(L[8].lugar === 'brenda' && L[8].pg === 'dinheiro', 'din na brenda', out);
  ok(L[9].sid === 's4' && L[9].valor === 40 && L[9].lugar === 'bernardo', 'linha exportada do WhatsApp sem data no valor', out);

  // 2) tela: colar, conferir, corrigir e lançar em ontem
  await A.click('[data-acao="rap-abrir"]'); await A.waitForTimeout(300);
  await A.fill('#rap-txt', 'Alinha 80 cred fabio\nAlinhamento e balanceamento 150 Pix Brenda\npastilha 350 c220 cred lucas\nAlinha dinh 70\nbateria 400 pix');
  await A.fill('#rap-data', ONTEM);
  await A.click('[data-acao="rap-ler"]'); await A.waitForTimeout(200);
  out.c.tela = await A.evaluate(() => ({ n: document.querySelectorAll('.rap-l').length, erro: document.querySelectorAll('.rap-l.erro').length, btn: document.querySelector('[data-acao="rap-lancar"]')?.textContent }));
  ok(out.c.tela.n === 5 && out.c.tela.erro === 1 && /Lançar 4/.test(out.c.tela.btn || ''), 'conferência: 5 linhas, a bateria sem tipo em vermelho', out);
  await A.screenshot({ path: path.join(SP, 'teste/rap1.png') });
  await A.selectOption('.rap-l:nth-of-type(5) [data-rap-f="tipo"]', 'peca'); await A.waitForTimeout(150);
  await A.selectOption('.rap-l:nth-of-type(4) [data-rap-f="lugar"]', 'jose'); await A.waitForTimeout(150);
  out.c.tela2 = await A.evaluate(() => document.querySelector('[data-acao="rap-lancar"]')?.textContent);
  ok(/Lançar 5/.test(out.c.tela2 || ''), 'depois de escolher Peça, as 5 entram', out);
  await A.click('[data-acao="rap-lancar"]'); await A.waitForTimeout(150);
  await A.click('[data-acao="rap-lancar"]'); await A.waitForTimeout(600);
  const its = (await itens()).filter(x => x.origem === 'rapido');
  out.c.its = its;
  ok(its.length === 5 && its.every(x => x.d === ONTEM), '5 lançamentos no dia de ontem', out);
  const by = n => its.find(x => (x.nome || '').toLowerCase().includes(n));
  ok(by('alinhamento p') && by('alinhamento p').conta === 'brenda-cred' && by('alinhamento p').caixa === 76.8, 'crédito cai na Brenda e desconta a taxa', out);
  ok(its.find(x => x.total === 70)?.conta === 'jose-din', 'dinheiro trocado para José', out);
  ok(by('pastilha')?.k === 'mov' && by('pastilha').cu === 220 && by('pastilha').quem === 'lucas', 'pastilha como venda de peça com custo', out);
  ok(by('bateria')?.conta === 'bernardo-pix', 'pix de quem está logado (Bernardo)', out);
  out.c.sobra = await A.evaluate(() => document.querySelector('#rap-txt').value);
  ok(out.c.sobra === '', 'caixa de texto vazia depois de lançar', out);

  // 2b) histórico do dia: o que já foi lançado aparece na hora, com desfazer
  out.c.feitos = await A.evaluate(() => ({ tit: document.querySelector('#rap-feitos .rap-tit')?.textContent, n: document.querySelectorAll('#rap-feitos li').length }));
  ok(out.c.feitos.n === 5 && /Já lançado em/.test(out.c.feitos.tit || '') && /1\.050,00/.test(out.c.feitos.tit || ''), 'histórico do dia com os 5 lançamentos', out);
  await A.click('#rap-feitos li:last-child [data-acao="desfazer"]'); await A.waitForTimeout(100);
  await A.click('#rap-feitos li:last-child [data-acao="desfazer"]'); await A.waitForTimeout(500);
  out.c.feitos2 = await A.evaluate(() => ({ tit: document.querySelector('#rap-feitos .rap-tit')?.textContent, est: document.querySelectorAll('#rap-feitos li.est').length }));
  ok(out.c.feitos2.est === 1 && /\(4 ·/.test(out.c.feitos2.tit || ''), 'desfazer risca a linha e tira do total', out);
  // mensagem repetida: a mesma linha do grupo não entra duas vezes
  await A.fill('#rap-txt', 'pastilha 350 c220 cred lucas'); await A.click('[data-acao="rap-ler"]'); await A.waitForTimeout(200);
  out.c.dup = await A.evaluate(() => ({ erro: document.querySelectorAll('.rap-l.erro').length, msg: document.querySelector('.rap-msg')?.textContent, forcar: !!document.querySelector('[data-acao="rap-forcar"]'), ult: document.querySelector('#rap-feitos li.ult .msg')?.textContent }));
  ok(out.c.dup.erro === 1 && /já lançada às/.test(out.c.dup.msg || '') && out.c.dup.forcar, 'mensagem já lançada fica em vermelho', out);
  ok(/Alinha dinh 70/.test(out.c.dup.ult || ''), 'último lançado em destaque com a mensagem do grupo', out);
  // linhas que ficaram sem lançar guardam o dia delas
  await A.fill('#rap-txt', 'bateria 400 pix'); await A.click('[data-acao="rap-ler"]'); await A.waitForTimeout(200);
  await A.reload(); await A.waitForTimeout(2500); await A.evaluate(() => { location.hash = '#registrar'; }); await A.waitForTimeout(800);
  await A.click('[data-acao="rap-abrir"]'); await A.waitForTimeout(300);
  out.c.antigo = await A.evaluate(() => ({ aviso: !!document.querySelector('#rap-antigo'), dia: document.querySelector('#rap-data')?.value, txt: document.querySelector('#rap-txt')?.value }));
  ok(out.c.antigo.aviso && out.c.antigo.txt === 'bateria 400 pix', 'linha sem lançar continua, com aviso do dia', out);
  await A.fill('#rap-txt', ''); await A.dispatchEvent('#rap-txt', 'input');

  // 3) Registrar: chips de onde caiu
  await A.click('.pn-h [data-acao="fechar-drawer"]'); await A.waitForTimeout(200);
  await A.keyboard.press('F4'); await A.waitForTimeout(150);
  await A.click('[data-pg="dinheiro"]'); await A.waitForTimeout(150);
  out.c.chip = await A.evaluate(() => document.querySelector('#lugares [aria-pressed="true"]')?.textContent);
  ok(out.c.chip === 'Caixa físico', 'dinheiro marca Caixa físico', out);
  await A.click('#lugares [data-lugar="brenda"]'); await A.waitForTimeout(150);
  await A.click('#quem-chips [data-quem="claudio"]'); await A.waitForTimeout(150);
  await A.click('[data-acao="reg-serv"][data-id="s1"]'); await A.waitForTimeout(500);
  const ult = (await itens()).filter(x => x.d === HOJE && x.k === 'serv').pop();
  ok(ult && ult.conta === 'brenda-din', 'serviço no Registrar grava o lugar escolhido', out);

  // 4) Caixa: quadro por lugar
  await A.evaluate(() => { location.hash = '#caixa'; }); await A.waitForTimeout(400);
  if (await A.evaluate(() => !document.querySelector('[data-view="trava"]').hidden)) { await A.fill('#trava-senha', 'trepniayks'); await A.press('#trava-senha', 'Enter'); await A.waitForTimeout(500); }
  await A.selectOption('#c-per', { index: 2 }).catch(() => { }); await A.waitForTimeout(300);
  out.c.lugar = await A.evaluate(() => [...document.querySelectorAll('#c-lugar tbody tr')].map(tr => tr.innerText.replace(/\s+/g, ' ')));
  ok(out.c.lugar.length >= 4 && /Brenda/.test(out.c.lugar[0]), 'Caixa mostra o quadro por lugar', out);
  await A.screenshot({ path: path.join(SP, 'teste/rap2-caixa.png'), fullPage: true });

  // 4b) Balanço: fechamento da semana
  await A.evaluate(() => { location.hash = '#balanco'; }); await A.waitForTimeout(500);
  out.c.fech = await A.evaluate(() => document.querySelector('#b-fech')?.innerText.replace(/\s+/g, ' ') || '');
  ok(/Bloco do Cláudio/.test(out.c.fech) && /Lucro de peças/.test(out.c.fech) && /João metade da loja.*R\$ 80,00/.test(out.c.fech) && /onde caiu/i.test(out.c.fech), 'Balanço mostra o fechamento da semana', out);
  await A.screenshot({ path: path.join(SP, 'teste/rap4-fech.png'), fullPage: true });

  // 5) celular 390px sem rolagem lateral, nos dois temas
  await A.setViewportSize({ width: 390, height: 844 });
  await A.evaluate(() => { location.hash = '#registrar'; }); await A.waitForTimeout(300);
  await A.click('[data-acao="rap-abrir"]'); await A.waitForTimeout(200);
  await A.fill('#rap-txt', 'Troca de dois pneus + 2 balanceamentos. Cred 100 / Fabio\nbateria 400 pix'); await A.click('[data-acao="rap-ler"]'); await A.waitForTimeout(200);
  for (const tema of ['claro', 'noturno']) {
    await A.evaluate(t => document.documentElement.setAttribute('data-tema', t), tema); await A.waitForTimeout(150);
    out.c['larg-' + tema] = await A.evaluate(() => { const p = document.querySelector('#drawer-pn'); return { doc: document.documentElement.scrollWidth, pn: p.scrollWidth - p.clientWidth }; });
    ok(out.c['larg-' + tema].doc <= 390 && out.c['larg-' + tema].pn <= 1, 'sem rolagem lateral no celular (' + tema + ')', out);
    await A.screenshot({ path: path.join(SP, `teste/rap3-celular-${tema}.png`) });
  }
  await A.click('.pn-h [data-acao="fechar-drawer"]'); await A.evaluate(() => { location.hash = '#balanco'; }); await A.waitForTimeout(500);
  out.c.fechCel = await A.evaluate(() => document.documentElement.scrollWidth);
  ok(out.c.fechCel <= 390, 'fechamento sem rolagem lateral no celular', out);
  await A.screenshot({ path: path.join(SP, 'teste/rap5-fech-celular.png'), fullPage: true });
  ok(!out.errors.length, 'sem erros no console', out);
  console.log(JSON.stringify(out, null, 1));
  await b.close(); srv.kill();
  process.exit(out.falhas.length ? 1 : 0);
})();
