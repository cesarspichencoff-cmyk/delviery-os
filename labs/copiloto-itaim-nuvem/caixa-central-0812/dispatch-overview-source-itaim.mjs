
import fs from 'node:fs';
import {dispatchOverview} from './dispatch-overview-itaim.mjs';

// Q-042 (08/12): a hora prevista de volta vem da própria Central do caixa (/api/central/mapa), no máximo uma leitura por
// minuto e só com viagem própria aberta. Da resposta sai só a hora e a base de cada viagem (dispatch-overview-itaim.mjs);
// posição, trilha, endereço e cliente ficam no caixa. Com o GPS de viagem ligado, a Central registra a leitura de rota na
// auditoria em nome da conta usada: para não pôr leitura de máquina na auditoria de pessoas, a ponte deixa de ler a
// Central quando ela responde gps_active, e o resumo volta ao formato antigo.
// D131 (08/12): cada janela da ponte é um processo novo, então a memória de gps_active não sobrevive e a primeira leitura
// de cada janela já entraria na auditoria. Antes da Central a ponte lê a saúde da 5195, que não passa pela auditoria, e
// só segue com o GPS de viagem comprovadamente desligado (gps_production === false); saúde fora do ar também não segue.
// D132 (Q-044, autorizada pelo César): com a conta própria da ponte na 5195 (`ponte-nuvem`, papel operador_expedicao, no
// fim de users; conta-ponte-5195.cjs), a ponte lê a Central com ELA, com o GPS de viagem ligado ou não: a auditoria de rota
// registra a leitura em nome da máquina. Sem essa conta, nada muda (o comportamento da D131 acima). O resumo das viagens
// segue lido com o operador humano de antes; da Central sai só a hora prevista de volta e a base.
const PONTE = 'ponte-nuvem';
const central = {at: 0, body: null, gps: false};
async function gpsOff() {
  try {
    const response = await fetch('http://127.0.0.1:5195/api/health', {redirect:'error', signal:AbortSignal.timeout(1500)});
    if (!response.ok) return false;
    const health = await response.json();
    return health?.gps_production === false;
  } catch { return false; }
}
async function readCentral(token, capturedAt, open, machine) {
  if (!open || (!machine && central.gps)) return null;
  if (capturedAt - central.at < 60000) return central.body;
  central.at = capturedAt; central.body = null;
  if (!machine && !(await gpsOff())) { central.gps = true; return null; }
  try {
    const response = await fetch('http://127.0.0.1:5195/api/central/mapa', {
      headers:{Authorization:'Bearer '+token}, redirect:'error', signal:AbortSignal.timeout(2200),
    });
    if (!response.ok) return null;
    const body = await response.json();
    if (!machine && body?.gps_active === true) { central.gps = true; return null; }
    central.body = body; return body;
  } catch { return null; }
}

export async function readDispatchOverview(capturedAt) {
  try {
    const config = JSON.parse(fs.readFileSync('C:/Users/Tata/DeliveryOS-Ensaio/itaim-dispatch-service-20261204/console-operacional.json','utf8'));
    if (config.unit_id !== 'ITAIM' || config.bind !== '127.0.0.1' || config.port !== 5195 || config.source_mode !== 'real') return null;
    const operator = config.users.find(user => user.role === 'operador_expedicao' && user.actor_id !== PONTE);
    if (!operator?.token) return null;
    const machine = config.users.find(user => user.actor_id === PONTE && user.role === 'operador_expedicao'
      && typeof user.token === 'string' && user.token.length >= 32) ?? null;
    const response = await fetch('http://127.0.0.1:5195/api/snapshot', {
      headers:{Authorization:'Bearer '+operator.token}, redirect:'error', signal:AbortSignal.timeout(2200),
    });
    if (!response.ok) return null;
    const snapshot = await response.json();
    const open = Array.isArray(snapshot?.trips) && snapshot.trips.some(trip => trip.state !== 'encerrada');
    return dispatchOverview(snapshot, capturedAt, await readCentral(machine ? machine.token : operator.token, capturedAt, open, Boolean(machine)));
  } catch { return null; }
}
