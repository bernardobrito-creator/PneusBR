// Teste (27/12/2026): aba Ordem de serviço: cadastro, mensagem do WhatsApp, fila por mecânico, folha A4 de uma página,
// "Pronto" no histórico do cliente e cliente que volta. Dados fictícios.
// Uso: ./testes/preparar-site.sh <rascunho> && node testes/ordens.js <rascunho>
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const SP = process.argv[2];
const sv = (id, nome, preco, cod) => ['servicos/' + id, { path: 'servicos/' + id, colecao: 'servicos', doc_id: id, data: { nome, preco, cod, ativo: true } }];
const migr = Object.fromEntries([
  ['config/geral', { path: 'config/geral', colecao: 'config', doc_id: 'geral', data: { loja: 'PneusBR', markup: 1.43, markupModo: 'planilha', arredondar: 'centavo', margem: 30, markupCat: {}, variaveis: [] } }],
  sv('s1', 'Alinhamento P', 80, 'S05'), sv('s4', 'Troca de óleo (mão de obra)', 40, 'S07')
]);
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '8793', '--bind', '127.0.0.1'], { cwd: path.join(SP, 'site'), stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch(); const out = { errors: [], falhas: [], c: {} }; const ok = (c, m) => { if (!c) out.falhas.push(m); };
  try {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
    await ctx.route(/supabase-js@/, r => r.fulfill({ path: path.join(SP, 'teste/mock-supabase.js'), contentType: 'application/javascript' }));
    await ctx.route(/xlsx@/, r => r.fulfill({ path: path.join(SP, 'libs/node_modules/xlsx/dist/xlsx.full.min.js'), contentType: 'application/javascript' }));
    await ctx.addInitScript(m => { if (!localStorage.getItem('mock-sb-db')) localStorage.setItem('mock-sb-db', JSON.stringify({ docs: m, membros: {}, users: {} })); window.__pbrTeste = api => { window.__api = api; }; window.__prints = 0; window.print = () => { window.__prints++; }; }, migr);
    const A = await ctx.newPage();
    A.on('pageerror', e => out.errors.push(e.message)); A.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|planilha/i.test(m.text())) out.errors.push(m.text()); });
    await A.goto('http://127.0.0.1:8793/'); await A.waitForTimeout(600);
    await A.fill('#lc-nome', 'Bernardo'); await A.fill('#lc-email', 'loja@pneusbr.com'); await A.fill('#lc-senha', 'senha-forte-1'); await A.fill('#lc-senha2', 'senha-forte-1');
    await A.click('#f-criar button[type=submit]'); await A.waitForTimeout(3000);
    await A.evaluate(() => { location.hash = '#ordens'; }); await A.waitForFunction(() => window.__api && window.__api.S.carregado.ordens && window.__api.S.servicos.size, null, { timeout: 30000 }); await A.waitForTimeout(400);
    const col = c => A.evaluate(k => Object.values(JSON.parse(localStorage.getItem('mock-sb-db')).docs).filter(d => d.colecao === k).map(d => ({ id: d.doc_id, ...d.data })), c);
    const val = id => A.inputValue('#' + id), erro = () => A.textContent('#os-erro'), foto = n => A.screenshot({ path: path.join(SP, 'teste/' + n + '.png'), fullPage: true });
    const salvar = async imp => { await A.click(`#os-form [data-acao="os-salvar"]${imp ? '[data-imp]' : ':not([data-imp])'}`); await A.waitForTimeout(500); };
    const pdf = async n => { const f = path.join(SP, 'teste/' + n + '.pdf'); await A.pdf({ path: f, preferCSSPageSize: true, printBackground: false }); return (fs.readFileSync(f, 'latin1').match(/\/Type\s*\/Page\b/g) || []).length; };
    await foto('os1-vazia');

    // 1) obrigatórios e primeira ordem
    await salvar(); ok(/nome/i.test(await erro()), 'pede nome');
    await A.fill('#os-nome', 'João Silva'); await A.fill('#os-placa', 'abc-1d23'); await salvar(); ok(/telefone/i.test(await erro()), 'pede telefone');
    await A.fill('#os-tel', '33 99999-8888'); await A.fill('#os-veic', 'Gol 1.6'); await A.fill('#os-ano', '2015'); await A.fill('#os-km', '85.000'); await A.fill('#os-doc', '529.982.247-25');
    await salvar(); ok(/serviço/i.test(await erro()), 'pede serviço');
    await A.click('[data-acao="os-rap"][data-n="Troca de óleo"]'); await A.click('[data-acao="os-rap"][data-n="Alinhamento"]');
    await A.fill('#os-serv', 'Troca do pivô'); await A.press('#os-serv', 'Enter');
    await salvar(); ok(/mecânico/i.test(await erro()), 'pede mecânico');
    await A.click('[data-acao="os-resp"][data-v="lucas"]'); await A.click('[data-acao="os-ajuda"][data-v="fabio"]');
    ok(await A.evaluate(() => !document.querySelector('[data-acao="os-resp"][data-v="brenda"]')), 'só quem trabalha na oficina');
    await foto('os2-preenchida'); await salvar(true);
    let O = await col('ordens'); ok(O.length === 1 && O[0].num === 1 && O[0].placa === 'ABC1D23' && O[0].resp === 'lucas' && O[0].ajuda[0] === 'fabio' && O[0].servicos.length === 3 && O[0].status === 'fila', 'ordem gravada');
    ok((await col('clientes'))[0]?.doc === '52998224725', 'CPF no cadastro da nota fiscal');
    ok(await A.evaluate(() => window.__prints) === 1, 'abriu a impressão');
    const papel = await A.evaluate(() => document.querySelector('#os-papel').textContent);
    ok(/Nº 0001/.test(papel) && /João Silva/.test(papel) && /ABC1D23/.test(papel) && /Lucas/.test(papel), 'folha com os dados'); ok(!/529|982|247/.test(papel), 'folha sem CPF'); ok(!/ajud|Vinícius/i.test(papel), 'folha sem quem ajudou'); ok(!/diagnóstico do mecânico/i.test(papel), 'folha sem diagnóstico do mecânico');
    out.c.pag1 = await pdf('os-folha'); ok(out.c.pag1 === 1, 'uma página');
    await A.click('[data-acao="os-branco"]'); out.c.pagBranco = await pdf('os-branco'); ok(out.c.pagBranco === 1, 'folha em branco em uma página');

    // 2) cliente aparece em Clientes ainda na oficina
    await A.evaluate(() => { location.hash = '#retornos'; }); await A.waitForTimeout(400);
    ok(/João Silva[\s\S]*Na oficina/.test(await A.innerText('#cl-tab')), 'cliente cadastrado na chegada');
    ok(await A.evaluate(() => !document.documentElement.classList.contains('imprime-os')), 'outras telas imprimem normal');
    await A.click('#cl-tab tbody tr'); await A.waitForTimeout(200); ok(/0001/.test(await A.innerText('#cl-ords')), 'ordem no cadastro do cliente'); await foto('os3-cliente');
    await A.click('#drawer [data-acao="fechar-drawer"]'); await A.evaluate(() => { location.hash = '#ordens'; }); await A.waitForTimeout(300);

    // 3) mensagem do WhatsApp
    const ler = t => A.evaluate(x => window.__api.osLerMsg(x), t);
    const M = await ler('*Nome:* Maria Souza\n*Telefone:* (33) 98888-7777\n*Placa:* HGF-4321\n*Modelo e ano:* Fiat Uno Way 2012\n*Km:* 120 mil\n*Serviço ou problema:* troca de óleo, barulho na frente');
    out.c.msg = M; ok(M.nome === 'Maria Souza' && M.placa === 'HGF4321' && M.veiculo === 'Fiat Uno Way' && M.ano === '2012' && M.km === '120.000' && M.servicos[0] === 'Troca de óleo' && M.relato === 'barulho na frente', 'lê a ficha');
    const M2 = await ler('1. Nome completo:\nPedro Lima\n2. Telefone: 33 97777-6666\n3. Placa: abc1d23\n4. Carro: Corsa\n5. Ano: 2008\n6. Problema:\nnão pega de manhã\ne está falhando');
    out.c.msg2 = M2; ok(M2.nome === 'Pedro Lima' && M2.ano === '2008' && M2.placa === 'ABC1D23' && /não pega/.test(M2.relato) && /falhando/.test(M2.relato), 'resposta na linha de baixo');
    await A.click('#os-colar-bt'); await A.fill('#os-msg', 'Nome: Maria Souza\nTelefone: (33) 98888-7777\nPlaca: HGF-4321\nModelo e ano: Fiat Uno Way 2012\nKm: 120 mil\nServiço ou problema: revisão, barulho na frente'); await A.waitForTimeout(150);
    ok(await val('os-nome') === 'Maria Souza' && await val('os-veic') === 'Fiat Uno Way' && await val('os-relato') === 'barulho na frente', 'ficha preenche o formulário'); await foto('os4-whats');
    await A.fill('#os-relato', 'barulho na frente '.repeat(33)); for (let i = 0; i < 12; i++) { await A.fill('#os-serv', 'Serviço extra número ' + i); await A.press('#os-serv', 'Enter'); }
    await A.click('[data-acao="os-resp"][data-v="lucas"]'); await salvar(true); out.c.pagCheia = await pdf('os-cheia'); ok(out.c.pagCheia === 1, 'folha cheia continua em uma página');
    out.c.fonteCheia = await A.evaluate(() => document.querySelector('#os-papel').style.fontSize);
    out.c.sobra = await A.evaluate(() => { const e = document.querySelector('#os-papel'); e.classList.add('medir'); const r = e.scrollHeight - e.clientHeight; e.classList.remove('medir'); return r; }); ok(out.c.sobra <= 1, 'nada cortado na folha cheia');

    // 4) fila: ordem, passar na frente, trocar de mecânico
    const fila = () => A.evaluate(() => [...document.querySelectorAll('.os-mec')].map(m => m.querySelector('h3').textContent + ':' + [...m.querySelectorAll('.lk')].map(x => x.textContent.split(' ')[0]).join(',')));
    ok((await fila())[0] === 'Lucas:João,Maria', 'sequência de chegada'); await foto('os5-fila');
    await A.click('[data-acao="os-frente"]'); await A.waitForTimeout(200); ok((await fila())[0] === 'Lucas:Maria,João', 'passar na frente');
    const jid = (await col('ordens')).find(o => o.num === 1).id;
    await A.selectOption(`[data-osresp="${jid}"]`, 'claudio'); await A.waitForTimeout(400); out.c.fila = await fila(); ok(out.c.fila.includes('Cláudio:João') && out.c.fila.includes('Lucas:Maria'), 'troca de mecânico');

    // 5) pronto → histórico e retorno; desfazer
    await A.click(`[data-acao="os-pronto"][data-id="${jid}"]`); await A.waitForTimeout(400);
    let R = await col('retornos'); out.c.ret = R.map(r => `${r.servico}|${r.meses}|${r.status}|${r.quem}`).sort();
    ok(R.length === 3 && R.some(r => r.servico === 'Troca de óleo' && r.meses === 6) && R.some(r => r.servico === 'Troca do pivô' && r.status === 'feito') && R.every(r => r.quem === 'claudio'), 'serviços e retorno no histórico');
    await A.click(`[data-acao="os-reabrir"][data-id="${jid}"]`); await A.waitForTimeout(400); ok((await col('retornos')).length === 0, 'voltar para a fila desfaz o histórico');
    await A.click(`[data-acao="os-pronto"][data-id="${jid}"]`); await A.waitForTimeout(400); ok((await col('retornos')).length === 3, 'pronto de novo');

    // 6) cliente volta: nome ou placa completa o resto
    await A.fill('#os-nome', 'João Silva'); ok(await val('os-tel') === '(33) 99999-8888' && await val('os-placa') === 'ABC1D23' && await val('os-veic') === 'Gol 1.6' && await val('os-km') === '', 'nome completa, km fica vazio');
    await A.fill('#os-nome', 'João Silvano'); ok(await val('os-tel') === '' && await val('os-placa') === '', 'nome diferente limpa o que foi preenchido');
    await A.click('[data-acao="os-limpar"]'); await A.fill('#os-placa', 'abc1d23'); ok(await val('os-nome') === 'João Silva' && await val('os-doc') === '529.982.247-25', 'placa completa');
    await A.click('[data-acao="os-limpar"]'); await A.fill('#os-nome', 'João Silva'); await A.fill('#os-placa', 'XYZ9A88'); ok(await val('os-tel') === '(33) 99999-8888' && await val('os-veic') === '', 'carro novo mantém o telefone');
    await A.fill('#os-veic', 'Hilux'); await A.fill('#os-relato', 'luz do motor acesa'); await A.click('[data-acao="os-resp"][data-v="claudio"]'); await salvar();
    O = await col('ordens'); ok(O.some(o => o.num === 3 && o.servicos[0].nome === 'Diagnóstico'), 'só relato vira diagnóstico');
    await A.fill('#os-nome', 'João Silva'); await A.waitForTimeout(100); ok(await A.locator('[data-acao="os-cand"]').count() === 2, 'dois carros: pergunta qual'); await foto('os6-dois-carros');
    await A.locator('[data-acao="os-cand"]', { hasText: 'Hilux' }).click(); ok(await val('os-placa') === 'XYZ9A88' && await val('os-veic') === 'Hilux', 'escolheu o carro');

    // 6b) pontuação sozinha, tecla por tecla
    await A.click('[data-acao="os-limpar"]');
    const tecla = async (id, t) => { await A.fill('#' + id, ''); await A.locator('#' + id).pressSequentially(t); return val(id); };
    const T = out.c.masc = [await tecla('os-doc', '52998224725'), await tecla('os-doc', '11222333000181'), await tecla('os-tel', '33999998888'), await tecla('os-tel', '3335221234'), await tecla('os-placa', 'hgf4321'), await tecla('os-placa', 'qwe1a23'), await tecla('os-ano', '20157'), await tecla('os-km', '120500')];
    ok(JSON.stringify(T) === JSON.stringify(['529.982.247-25', '11.222.333/0001-81', '(33) 99999-8888', '(33) 3522-1234', 'HGF-4321', 'qwe1a23', '2015', '120.500']), 'pontuação automática');
    await tecla('os-tel', '999998888'); await A.press('#os-tel', 'Tab'); ok(await val('os-tel') === '(33) 99999-8888', 'sem DDD ganha o 33');
    await tecla('os-doc', '52998224725'); await A.evaluate(() => document.querySelector('#os-doc').setSelectionRange(5, 5)); await A.press('#os-doc', 'Backspace'); await A.keyboard.type('9'); ok(await val('os-doc') === '529.982.247-25', 'corrige no meio sem pular o cursor');
    for (let i = 0; i < 14; i++) await A.press('#os-doc', 'End').then(() => A.press('#os-doc', 'Backspace')); ok(await val('os-doc') === '', 'apaga até o fim');
    await A.click('[data-acao="os-limpar"]'); await A.click('#os-colar-bt'); await A.fill('#os-msg', 'Nome: Ana\nTelefone: +55 33 98888-1111\nCPF: 52998224725\nPlaca: hgf4321\nModelo e ano: Palio 2012/2013\nKm: 98500');
    out.c.colou = [await val('os-tel'), await val('os-doc'), await val('os-placa'), await val('os-veic'), await val('os-ano'), await val('os-km')];
    ok(JSON.stringify(out.c.colou) === JSON.stringify(['(33) 98888-1111', '529.982.247-25', 'HGF-4321', 'Palio', '2013', '98.500']), 'mensagem colada sai formatada');
    await A.click('[data-acao="os-limpar"]'); await A.locator('#os-placa').pressSequentially('hgf4321'); ok(await val('os-nome') === 'Maria Souza', 'placa antiga com traço acha o cliente'); await foto('os9-mascaras'); await A.click('[data-acao="os-limpar"]');

    // 7) editar e cancelar
    await A.click('.os-card .lk'); await A.waitForTimeout(200); ok(/Ordem nº/.test(await A.textContent('#os-titulo')), 'abre para editar');
    await A.fill('#os-prazo', 'hoje 17h'); await salvar(); O = await col('ordens'); ok(O.length === 3 && O.some(o => o.prazo === 'hoje 17h'), 'edita sem duplicar');
    await A.click('.os-card .lk'); await A.click('#os-cancelar'); await A.click('#os-cancelar'); await A.waitForTimeout(300); ok((await col('ordens')).filter(o => o.status === 'cancelada').length === 1, 'cancela');

    // 8) celular e tema noturno
    await A.setViewportSize({ width: 390, height: 800 }); await A.evaluate(() => document.documentElement.setAttribute('data-tema', 'escuro')); await A.waitForTimeout(300);
    out.c.rolagem = await A.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(out.c.rolagem <= 0, 'sem rolagem lateral no celular'); await foto('os7-celular');
    out.c.pagEscuro = await pdf('os-escuro'); ok(out.c.pagEscuro === 1, 'uma página a partir do celular no tema noturno');
    await A.evaluate(() => { location.hash = '#inicio'; }); await A.waitForTimeout(800); await A.screenshot({ path: path.join(SP, 'teste/os8-inicio.png') });
  } catch (e) { out.falhas.push('PAROU: ' + e.message.slice(0, 400)); }
  console.log(JSON.stringify(out, null, 1)); await b.close(); srv.kill(); process.exit(out.falhas.length || out.errors.length ? 1 : 0);
})();
