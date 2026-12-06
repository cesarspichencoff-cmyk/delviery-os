import {esc} from "../components/ui.js";
const inteiro=n=>Number.isSafeInteger(n)&&n>=0;
const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
// Fixture names only. Real classification requires current Academia SKU and approved component recipe.
const familias=new Map([["hot roll","Hot Roll"],["hot roll tata","Hot Roll"],["hot roll com shimeji","Hot Roll"],["hot roll salmao","Hot Roll"],["uramaki ebiten","Ebiten"],["uramaki ebiten especial","Ebiten"],["temaki ebiten","Ebiten"],["uramaki de salmao skin","Skin"],["uramaki skin","Skin"],["temaki skin","Skin"]]);
const grupos=["Hot Roll","Ebiten","Skin","Shiso"];
export function cozinhaLeitura(o,pedidoAtual,{demonstracao=false}={}){
 const r={estado:"indisponivel",familias:grupos.map(nome=>({nome,delivery:null,salao:null,total:null,produtos:[],quantidadeFisica:null,proximaHora:null})),outros:[],pendentes:null};
 if(!demonstracao||o?.disponivel!==true||o.leitura_velha!==false||o.conferencia_ativa!==true||!Array.isArray(o.previa_por_praca?.grupos))return r;
 // Only sample data is enabled in this lab; never infer real salon visibility or physical components.
 r.estado="simulacao_parcial";r.pendentes=0;
 const map=new Map(), outros=new Map();
 for(const g of o.previa_por_praca.grupos){
  if(!["enrolados_quentes","cozinha_quentes"].includes(g.praca)||!Array.isArray(g.itens))continue;
  for(const i of g.itens){
   if(i.etapa!=="em preparo")continue;
   if(!inteiro(i.quantidade)||i.quantidade===0||!/^[a-f0-9]{64}$/.test(i.chave_gestor??"")||pedidoAtual(o,i.chave_gestor)?.etapa!=="em preparo"){r.pendentes++;continue}
   const fam=g.praca==="enrolados_quentes"?familias.get(norm(i.produto)):null;
   if(fam){const k=fam+"|"+norm(i.produto),v=map.get(k)??{familia:fam,produto:i.produto,unidades:0};v.unidades+=i.quantidade;map.set(k,v)}
   else if(g.praca==="cozinha_quentes"){const k=i.chave_gestor, p=pedidoAtual(o,k),v=outros.get(k)??{codigo:p.codigo,sequencia:p.teknisa?.sequencia??null,itens:[],chave:k};v.itens.push({produto:i.produto,quantidade:i.quantidade,observacoes:Array.isArray(i.observacoes)?i.observacoes:[],conferir:i.conferir_observacao===true});outros.set(k,v)}
   else r.pendentes++;
  }
 }
 for(const f of r.familias){f.produtos=[...map.values()].filter(x=>x.familia===f.nome);if(f.produtos.length)f.delivery=f.produtos.reduce((a,b)=>a+b.unidades,0)}
 r.outros=[...outros.values()];return r
}
export function telaCozinhaV112(o,pedidoAtual,opts={}){
 const m=cozinhaLeitura(o,pedidoAtual,opts),n=v=>v===null?"—":String(v);
 return '<main class="kds-sushi" data-cozinha-v112="'+esc(m.estado)+'"><h2>Cozinha · frituras</h2><p>Demanda comercial observada na leitura fictícia; salão em tempo real não conectado. Quantidades não são peças nem lotes.</p><div class="kds-sushi__corpo"><section class="kds-sushi__cards">'+m.familias.map(f=>'<article class="turno-pergunta"><h3>'+esc(f.nome)+'</h3><p><strong>'+esc(n(f.delivery))+'</strong> delivery · <strong>'+esc(n(f.salao))+'</strong> salão · <strong>'+esc(n(f.total))+'</strong> total</p><p>Em preparo físico — · Disponível — · Próxima hora —</p><p>Conferir disponibilidade; sem sugestão de fritura sem receita, cobertura e medição.</p>'+(f.produtos.length?'<details><summary>Produtos associados</summary><ul>'+f.produtos.map(x=>'<li>'+esc(x.unidades+" × "+x.produto)+'</li>').join("")+'</ul></details>':"")+'</article>').join("")+'</section><aside class="kds-sushi__demanda"><h2>Demais pratos · cozinha quente</h2><p>Fila observada parcial, sem declarar ordem de urgência nesta prévia.</p>'+m.outros.map(p=>'<article><strong>'+esc("Teknisa "+(p.sequencia??"a conferir")+" · iFood #"+p.codigo)+'</strong><ul>'+p.itens.map(i=>'<li>'+esc(i.quantidade+" × "+i.produto)+(i.conferir||i.observacoes.length?'<small> · Conferir observação na comanda</small>':"")+'</li>').join("")+'</ul></article>').join("")+'</aside></div><p>Sem cobertura de salão ou saldo físico, não existe total confiável. Nenhuma ação automática.</p></main>'
}

export function fechamentoSalaoV112(d) {
 const h=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
 if(!d||d.state!=="OBSERVADO_NAO_HOMOLOGADO"||!["tata-itaim-aprendizado-v105","tata-itaim-aprendizado-v106"].includes(d.schema)||typeof d.day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d.day)||!Number.isFinite(Date.parse(d.day))||new Date(d.day).toISOString().slice(0,10)!==d.day||!h(d.source_hash)||!h(d.closing_hash))return null;
 const s=d.salao,c=d.consumo,keys=["total","registros_vendas","almoco","jantar","fora","quarentena"];
 if(!s||!keys.every(k=>inteiro(s[k]))||s.total!==s.almoco+s.jantar+s.fora+s.quarentena)return null;
 const con=c&&h(c.sha256)&&c.registros===s.registros_vendas&&inteiro(c.pessoas_registradas_validas)&&inteiro(c.itens_comparaveis)&&c.itens_comparaveis<=s.total&&inteiro(c.registros_sobrepostos)&&inteiro(c.pessoas_em_registros_sobrepostos)?{pessoas:c.pessoas_registradas_validas,itens:c.itens_comparaveis,sobrepostos:c.pessoas_em_registros_sobrepostos}:null;
 return {dia:d.day,salao:Object.fromEntries(keys.map(k=>[k,s[k]])),consumo:con};
}
export function telaSalaoV112(d){
 const x=fechamentoSalaoV112(d);
 const obs=x?'<h4>Fechamento observado · '+esc(x.dia)+'</h4><p>Não homologado · histórico, não é movimento ao vivo.</p><dl><dt>Itens registrados</dt><dd>'+esc(x.salao.total)+'</dd><dt>Almoço</dt><dd>'+esc(x.salao.almoco)+'</dd><dt>Jantar</dt><dd>'+esc(x.salao.jantar)+'</dd><dt>Fora das janelas</dt><dd>'+esc(x.salao.fora)+'</dd><dt>Em quarentena</dt><dd>'+esc(x.salao.quarentena)+'</dd></dl>'+(x.consumo?'<p>'+esc(x.consumo.pessoas)+' pessoas registradas · '+esc(x.consumo.itens)+' itens comparáveis · '+esc(x.consumo.sobrepostos)+' pessoas em registros sobrepostos.</p>':'<p>Consumo não disponível.</p>'):'<p>Fechamento ainda não conectado nesta candidata. Último dia: indisponível. Pessoas: indisponível.</p>';
 return '<section data-salao-v112><h3>Salão · acompanhamento</h3>'+obs+'<p>Previsão aprovada: indisponível nesta leitura.</p><p>Comandas de salão em tempo real não comprovadas. Não estimar movimento atual com base no fechamento anterior.</p><p>Reservas não equivalem a presença. Consumo por pessoa pertence ao turno de abertura.</p></section>';
}
