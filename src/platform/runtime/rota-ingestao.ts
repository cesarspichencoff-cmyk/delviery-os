/**
 * A rota de ingestão, separada do servidor HTTP.
 *
 * Recebe cabeçalhos e corpo, devolve status e corpo. Não conhece `IncomingMessage`,
 * não escreve em socket, não lê relógio próprio. É o que permite testar a cadeia
 * inteira — autenticação, contrato, transação — sem subir servidor nem
 * sincronizar processos por texto, que já custou caro nesta base.
 *
 * O `critical.ts` fica com o que é dele: ler o corpo do socket e escrever a
 * resposta. A decisão mora aqui.
 */

import { autenticarDispositivo, corpoDeRecusa } from "../auth/device-auth";
import type { RegistroDeDispositivos } from "../ingest/device-ingest";
import { traduzirLoteGps, montarRecibo, type LoteGpsAndroid, type PontoAndroid } from "../ingest/device-ingest";
import { ingerir, type EscritorTransacional } from "../ingest/ingest-service";
import { limparSegredos } from "../auth/device-token";
import { withdrawalId } from "../../entregas/consent/location-withdrawal";
import type { SqlClient } from "../persistence/sql-client";
import type { SourceMode } from "../contracts/event-catalog";

export const ROTA_INGESTAO = "/api/gps/batch";

export interface DepsDaRota {
  segredo: string;
  registro: RegistroDeDispositivos;
  escritor: EscritorTransacional;
  agora: () => Date;
  /** Modo dos fatos que esta instância aceita. Nunca tem padrão implícito. */
  source_mode: SourceMode;
  raiz?: string;
  /** Real runtime supplies the canonical PostgreSQL authority. */
  locationAuthoritySql?: SqlClient;
  /**
   * Segredos da concessão de captura por unidade (X1). Vazio = nenhum ponto entra:
   * sem concessão não se sabe de quem é a viagem.
   */
  segredos_de_concessao: ReadonlyMap<string, string>;
}

export interface RespostaDaRota {
  status: number;
  corpo: Record<string, unknown>;
}

/**
 * Classificação da resposta.
 *
 * O aparelho decide o que fazer com a fila local a partir disto, então cada
 * caso precisa ser distinguível. Um `400` genérico faria o cliente escolher
 * entre reenviar para sempre ou apagar o que nunca chegou.
 */
export type ClasseDeResposta =
  | "aceito"
  | "nao_autenticado"
  | "nao_autorizado"
  | "contrato_invalido"
  | "nao_roteavel"
  | "duplicado"
  | "falha_transitoria"
  | "falha_de_persistencia"
  | "consentimento_retirado";

function responder(status: number, classe: ClasseDeResposta, corpo: Record<string, unknown>): RespostaDaRota {
  return { status, corpo: { classe, ...corpo } };
}

/**
 * Trata um lote de GPS vindo do aparelho.
 *
 * A ordem é a mesma do desenho e não é negociável: quem é você, você ainda
 * pode falar, o que você mandou faz sentido, tem para onde ir, e só então
 * gravar. Responder antes do commit seria a única falha capaz de fazer o
 * aparelho apagar um ponto que nunca chegou.
 */
export async function tratarLoteGps(
  headers: Record<string, string | undefined>,
  corpoBruto: unknown,
  deps: DepsDaRota,
): Promise<RespostaDaRota> {
  const agora = deps.agora();

  const auth = await autenticarDispositivo({
    authorization: headers.authorization ?? headers.Authorization,
    segredo: deps.segredo,
    registro: deps.registro,
    agora,
  });

  if (!auth.ok) {
    const corpo = corpoDeRecusa(auth);
    return responder(
      auth.status,
      auth.status === 401 ? "nao_autenticado" : "nao_autorizado",
      corpo as unknown as Record<string, unknown>,
    );
  }

  // Consultar ANTES de validar concessões: grant nulo após retirada não é recusa individual.
  const readHold = async ():Promise<RespostaDaRota|null> => {
    if(!deps.locationAuthoritySql || deps.source_mode!=="real")return null;
    const {unit_id,actor_id,device_id}=auth.dispositivo;
    if(!actor_id)return null;
    try {
      const rows=await deps.locationAuthoritySql.query("SELECT withdrawal_id,withdrawn_at FROM identity.location_capture_authority WHERE unit_id=$1 AND rider_id=$2",[unit_id,actor_id]);
      if(rows.length>1)throw Error("ambiguous authority");
      const row=rows[0];
      if(!row||(row.withdrawal_id===null&&row.withdrawn_at===null))return null;
      const id=withdrawalId(unit_id,actor_id),at=row.withdrawn_at instanceof Date ? row.withdrawn_at : new Date(String(row.withdrawn_at));
      if(row.withdrawal_id!==id||!Number.isFinite(at.getTime()))throw Error("invalid authority");
      return responder(409,"consentimento_retirado",{ok:false,instrucao:"reter_gps",retentavel:false,preservar_dados_locais:true,device_id,receipt:{ok:true,capture:false,unit_id,rider_id:actor_id,withdrawal_id:id,recorded_at:at.toISOString()}});
    }catch{return responder(503,"falha_de_persistencia",{retentavel:true,preservar_dados_locais:true,detalhe:"location_authority_unknown"})}
  };
  const knownHold=await readHold();if(knownHold)return knownHold;

  // Sem segredo de concessão configurado, a plataforma não tem como saber se a
  // viagem é deste motoboy. Fechado: nada é gravado, e o aparelho guarda tudo.
  if (deps.segredos_de_concessao.size === 0) {
    return responder(503, "falha_transitoria", {
      motivo: "concessao_de_viagem_nao_configurada",
      retentavel: true,
      preservar_dados_locais: true,
    });
  }

  // Traduz o formato que o Android já fala. Mudar o Kotlin significaria
  // reinstalar em cada aparelho em campo; o servidor é a peça barata.
  const corpo = (corpoBruto ?? {}) as LoteGpsAndroid;
  const lote = await traduzirLoteGps({
    corpo,
    device_id_autenticado: auth.claims.device_id,
    registro: deps.registro,
    recebido_em: agora,
    source_mode: deps.source_mode,
    segredos_de_concessao: deps.segredos_de_concessao,
  });

  if (!lote.ok) {
    return responder(400, "contrato_invalido", {
      motivo: lote.recusa,
      detalhe: lote.detalhe ? limparSegredos(lote.detalhe) : undefined,
      preservar_dados_locais: true,
    });
  }

  const r = await ingerir(lote.fatos, {
    escritor: deps.escritor,
    recebido_em: agora,
    raiz: deps.raiz,
  });

  if (!r.aceito) {
    if(r.erro?.code==="gps_consent_withdrawn"){const hold=await readHold();if(hold)return hold;}
    // NADA foi gravado. `retentavel` é o campo que impede o aparelho de
    // apagar a fila local de um ponto que nunca chegou.
    return responder(503, "falha_de_persistencia", {
      retentavel: true,
      preservar_dados_locais: true,
      detalhe: r.erro ? limparSegredos(r.erro.detail) : "falha ao persistir",
    });
  }

  const recibo = montarRecibo({
    resultado: { ...lote, rejeitados: [...lote.rejeitados, ...r.recusados.map((x) => ({ idempotency_key: x.idempotency_key, motivo: x.motivo }))] },
    gravados: r.gravados,
    recebido_em: agora,
    pontos: corpo.points as PontoAndroid[],
  });

  // Duplicata é sucesso: o fato já está gravado e o aparelho pode limpar a
  // fila local. Devolvê-la como erro faria ele reenviar para sempre.
  const classe: ClasseDeResposta =
    r.gravados === 0 && r.duplicados > 0 ? "duplicado" : "aceito";

  return responder(200, classe, {
    ...(recibo as unknown as Record<string, unknown>),
    duplicados: r.duplicados,
    nao_roteaveis: r.recusados.filter((x) => x.motivo === "nao_roteavel").length,
  });
}
