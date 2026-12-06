// Q-031: ponte de nomes e guarda pós-motor (sacolas-q031/ponte-nomes-academia.mjs). Catálogo SINTÉTICO com os nomes e
// classificações reais da Academia (lidos no caixa em 06/12), sem o motor. node qa/q031-ponte.test.mjs
import {nomeParaAcademia,guardaQ031,MOTIVO_LATAS,MOTIVO_GARRAFA} from '../sacolas-q031/ponte-nomes-academia.mjs';
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const P=(nome,family,subfamily)=>({nome,family,subfamily});
const CAT=[P('Coca Cola Zero Lata 350ml','bebida','refrigerante'),P('Sprite 350ml','bebida','refrigerante'),P('Combinado Kids','combinado','kids'),
 P('Kizakura karakuchi seco 720ml','bebida','sake'),P('Saque Yauemon Junmai Karakuti 300ml','bebida','sake'),P('Leyda Pinot Noir','bebida','vinho'),
 P('Hakushika aluminum can - 180 ml','bebida','sake'),P('Gengibre','acompanhamento','pote'),P('Heineken','bebida','cerveja')];
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const M=new Map(CAT.map(p=>[norm(p.nome),p])),prod=n=>M.get(norm(n))??null;
const L=(...xs)=>xs.map(([n,q])=>({produto:prod(n),quantidade:q}));
// Ponte
t('nome que já casa fica igual',nomeParaAcademia('Combinado Kids',prod)==='Combinado Kids');
t('Coca Zero do iFood vai para a Coca Zero Lata da Academia',nomeParaAcademia('COCA COLA ZERO 350ML - UN',prod)==='Coca Cola Zero Lata 350ml');
t('Coca Zero com espaço duplo e minúsculas também',nomeParaAcademia('coca cola  zero 350ml - un',prod)==='Coca Cola Zero Lata 350ml');
t('Sprite NÃO atravessa (o motor não a conta como lata: atravessar piora a previsão)',nomeParaAcademia('SPRITE 350ML - UN',prod)==='SPRITE 350ML - UN');
t('comida com " - UN" atravessa',nomeParaAcademia('GENGIBRE - UN',prod)==='Gengibre');
t('nome parecido sem casar exato fica igual (sem aproximação)',nomeParaAcademia('COCA COLA 350ML - UN',prod)==='COCA COLA 350ML - UN'&&nomeParaAcademia('COMBINADO KIDS ESPECIAL',prod)==='COMBINADO KIDS ESPECIAL');
t('ponte explícita nunca leva bebida a um nome que o motor não conta como lata',nomeParaAcademia('SPRITE LATA 350ML',prod,{'SPRITE LATA 350ML':'Sprite 350ml'})==='SPRITE LATA 350ML');
t('nome que já casa não é reescrito nem pela ponte explícita',nomeParaAcademia('Combinado Kids',prod,{'COMBINADO KIDS':'Gengibre'})==='Combinado Kids');
t('entrada inválida volta igual',nomeParaAcademia(null,prod)===null&&nomeParaAcademia('x',null)==='x');
// Guarda
t('6 latas e o motor viu: vale',guardaQ031(L(['Coca Cola Zero Lata 350ml',6],['Combinado Kids',1]),[MOTIVO_LATAS])===null);
t('6 latas e o motor NÃO viu: a conferir',guardaQ031(L(['Sprite 350ml',6],['Combinado Kids',1]),[])==='q031_latas_nao_vistas_pelo_motor');
t('3 Coca + 3 Sprite sem motivo: a conferir',guardaQ031(L(['Coca Cola Zero Lata 350ml',3],['Sprite 350ml',3]),[])==='q031_latas_nao_vistas_pelo_motor');
t('5 latas: vale (abaixo do limite)',guardaQ031(L(['Sprite 350ml',5],['Combinado Kids',1]),[])===null);
t('6 cervejas sem volume contam como possíveis latas',guardaQ031(L(['Heineken',6]),[])==='q031_latas_nao_vistas_pelo_motor');
t('saquê 720 + comida sem motivo: a conferir',guardaQ031(L(['Kizakura karakuchi seco 720ml',1],['Combinado Kids',1]),[])==='q031_garrafa_nao_vista_pelo_motor');
t('saquê 720 + comida e o motor viu: vale',guardaQ031(L(['Kizakura karakuchi seco 720ml',1],['Combinado Kids',1]),[MOTIVO_GARRAFA])===null);
t('saquê 720 sozinho: vale (a regra é "junto de outros itens")',guardaQ031(L(['Kizakura karakuchi seco 720ml',2]),[])===null);
t('saquê 300 ml + comida: vale (garrafa pequena)',guardaQ031(L(['Saque Yauemon Junmai Karakuti 300ml',1],['Combinado Kids',1]),[])===null);
t('vinho sem volume no nome + comida: a conferir (garrafa de vinho presumida grande)',guardaQ031(L(['Leyda Pinot Noir',1],['Combinado Kids',1]),[])==='q031_garrafa_nao_vista_pelo_motor');
t('saquê em lata de 180 ml conta como lata, não como garrafa',guardaQ031(L(['Hakushika aluminum can - 180 ml',6],['Combinado Kids',1]),[])==='q031_latas_nao_vistas_pelo_motor'&&guardaQ031(L(['Hakushika aluminum can - 180 ml',1],['Combinado Kids',1]),[])===null);
t('pedido sem bebida: vale',guardaQ031(L(['Combinado Kids',3]),[])===null);
t('entrada inválida: nunca vale em silêncio',guardaQ031(null,[])==='q031_entrada_invalida'&&guardaQ031([],null)==='q031_entrada_invalida');
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
