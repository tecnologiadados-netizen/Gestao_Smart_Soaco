/**
 * Guarda o contexto do chamado. Concluído ou cancelado não é consultado de novo.
 * Em andamento vale por 10 minutos.
 */

import { prisma } from '../config/prisma.js';
import {
  consultarContextoOtimiza,
  trilhaDoChamadoParaNota,
  type ContextoChamadoOtimiza,
  type TrilhaChamadoOtimiza,
} from './otimizaContexto.js';

const FRESCURA_ANDAMENTO_MS = 10 * 60 * 1000;

export type PedidoTrilhaOtimiza = {
  numero: number;
  status: 'in_progress' | 'completed' | 'cancelled' | null;
  numeroNota: string;
  numeroDocumento: string | null;
};

function chaveTrilha(numero: number, numeroNota: string, numeroDocumento: string | null): string {
  return `${numero}|${numeroNota}|${numeroDocumento ?? ''}`;
}

function lerContexto(payloadJson: string): ContextoChamadoOtimiza | null {
  try {
    const valor = JSON.parse(payloadJson) as ContextoChamadoOtimiza;
    if (!valor || typeof valor.numero !== 'number') return null;
    return valor;
  } catch {
    return null;
  }
}

function deveBuscar(
  cache: { status: string | null; consultadoEm: Date } | undefined,
  status: PedidoTrilhaOtimiza['status']
): boolean {
  if (!cache) return true;
  if (cache.status === 'completed' || cache.status === 'cancelled') return false;
  if (status === 'completed' || status === 'cancelled') return true;
  return Date.now() - cache.consultadoEm.getTime() > FRESCURA_ANDAMENTO_MS;
}

export async function carregarTrilhasOtimiza(
  pedidos: PedidoTrilhaOtimiza[]
): Promise<Map<string, TrilhaChamadoOtimiza | null>> {
  const saida = new Map<string, TrilhaChamadoOtimiza | null>();
  const numeros = [...new Set(pedidos.map((pedido) => pedido.numero).filter((numero) => numero > 0))];
  if (numeros.length === 0) return saida;

  const statusPorNumero = new Map<number, PedidoTrilhaOtimiza['status']>();
  for (const pedido of pedidos) {
    const atual = statusPorNumero.get(pedido.numero);
    if (atual == null || pedido.status === 'in_progress') statusPorNumero.set(pedido.numero, pedido.status);
  }

  const caches = await prisma.otimizaChamadoContexto.findMany({
    where: { numero: { in: numeros } },
  });
  const porNumero = new Map(caches.map((cache) => [cache.numero, cache] as const));
  const buscar = numeros.filter((numero) => deveBuscar(porNumero.get(numero), statusPorNumero.get(numero) ?? null));

  if (buscar.length > 0) {
    try {
      const frescos = await consultarContextoOtimiza(buscar);
      const agora = new Date();
      await Promise.all(
        [...frescos.entries()].map(([numero, contexto]) =>
          prisma.otimizaChamadoContexto.upsert({
            where: { numero },
            create: {
              numero,
              status: contexto.status,
              payloadJson: JSON.stringify(contexto),
              consultadoEm: agora,
            },
            update: {
              status: contexto.status,
              payloadJson: JSON.stringify(contexto),
              consultadoEm: agora,
            },
          })
        )
      );
      for (const [numero, contexto] of frescos) {
        porNumero.set(numero, {
          numero,
          status: contexto.status,
          payloadJson: JSON.stringify(contexto),
          consultadoEm: agora,
        });
      }
    } catch (err) {
      console.error(
        '[otimiza] contexto indisponível',
        err instanceof Error ? err.message : 'erro'
      );
    }
  }

  for (const pedido of pedidos) {
    const contexto = lerContexto(porNumero.get(pedido.numero)?.payloadJson ?? '');
    saida.set(
      chaveTrilha(pedido.numero, pedido.numeroNota, pedido.numeroDocumento),
      trilhaDoChamadoParaNota(contexto, {
        numero: pedido.numeroNota,
        numeroDocumento: pedido.numeroDocumento,
      })
    );
  }
  return saida;
}

export function chaveTrilhaOtimiza(numero: number, numeroNota: string, numeroDocumento: string | null): string {
  return chaveTrilha(numero, numeroNota, numeroDocumento);
}
