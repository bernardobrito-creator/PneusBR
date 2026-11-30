const { chromium } = require('playwright'); const fs=require('fs'); const path=require('path'); const {spawn}=require('child_process');
const SP=process.argv[2]; const x=fs.readFileSync(path.join(SP,'teste/p.b64'),'utf8');
const D=(p,d)=>({path:p,colecao:p.split('/')[0],doc_id:p.split('/')[1],data:d});
const m={'config/geral':D('config/geral',{loja:'PneusBR',markupModo:'planilha',arredondar:'centavo',markupCat:{},variaveis:[]}),
 'clientes/52998224725':D('clientes/52998224725',{doc:'52998224725',nome:'JOSE TESTE',email:'j@t.com',tel:'33999990000',placas:['ABC1D23'],atualizadoEm:1}),
 'clientes/retornos':D('clientes/retornos',{}) };
(async()=>{const srv=spawn('python3',['-m','http.server','8811','--bind','127.0.0.1'],{cwd:path.join(SP,'site'),stdio:'ignore'});await new Promise(r=>setTimeout(r,900));
const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1360,height:900}});const err=[];
await ctx.route(/fonts\./,r=>r.abort());
await ctx.route(/supabase-js@/,r=>r.fulfill({path:path.join(SP,'teste/mock-supabase.js'),contentType:'application/javascript'}));
await ctx.route(/xlsx@/,r=>r.fulfill({path:path.join(SP,'libs/node_modules/xlsx/dist/xlsx.full.min.js'),contentType:'application/javascript'}));
await ctx.route(/jsbarcode@/,r=>r.fulfill({path:path.join(SP,'libs/node_modules/jsbarcode/dist/JsBarcode.all.min.js'),contentType:'application/javascript'}));
await ctx.addInitScript(([x,mm])=>{window.__xlsxB64=x;if(!localStorage.getItem('mock-sb-db'))localStorage.setItem('mock-sb-db',JSON.stringify({docs:mm,membros:{},users:{}}));window.__pbrTeste=a=>{window.__api=a;};},[x,m]);
const A=await ctx.newPage();A.on('pageerror',e=>err.push(e.message));
await A.goto('http://127.0.0.1:8811/');await A.waitForTimeout(800);
await A.fill('#lc-nome','Bernardo');await A.fill('#lc-email','l@p.com');await A.fill('#lc-senha','senha-forte-1');await A.fill('#lc-senha2','senha-forte-1');
await A.click('#f-criar button[type=submit]');await A.waitForTimeout(3500);
await A.evaluate(()=>{location.hash='#nfse'});await A.waitForTimeout(900);
await A.evaluate(()=>window.__api.S.retornos.set('r1',{nome:'MARIA RET',tel:'33988887777',veiculo:'Gol',placa:'XYZ-9876',feito:'2026-10-01'}));
const r={};
await A.fill('#nf-placa','abc1d23');await A.waitForTimeout(500);
r.a=await A.evaluate(()=>({doc:document.querySelector('#nf-doc').value,nome:document.querySelector('#nf-nome').value,em:document.querySelector('#nf-email').value,tel:document.querySelector('#nf-tel').value,st:document.querySelector('#nf-placa-st').textContent,desc:document.querySelector('#nf-desc').value}));
await A.fill('#nf-doc','');await A.fill('#nf-nome','');await A.fill('#nf-email','');await A.fill('#nf-tel','');
await A.fill('#nf-placa','XYZ9876');await A.waitForTimeout(400);
r.b=await A.evaluate(()=>({doc:document.querySelector('#nf-doc').value,nome:document.querySelector('#nf-nome').value,tel:document.querySelector('#nf-tel').value,st:document.querySelector('#nf-placa-st').textContent}));
await A.fill('#nf-placa','QQQ1111');await A.waitForTimeout(300);r.c=await A.evaluate(()=>document.querySelector('#nf-placa-st').textContent);
await A.setViewportSize({width:390,height:844});await A.waitForTimeout(300);r.rol=await A.evaluate(()=>document.documentElement.scrollWidth);
await A.screenshot({path:path.join(SP,'nf.png')});
console.log(JSON.stringify({r,err},null,1));await b.close();srv.kill();})();
