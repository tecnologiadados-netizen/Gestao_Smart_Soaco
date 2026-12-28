import { queryNomus, isNomusEnabled } from '../config/nomusDb.js';
import type { TimeComercial } from '../utils/timeComercial.js';

const ATRIBUTO_EQUIPE_COMERCIAL = 623;

export type TimeComercialPdOk = {
  ok: true;
  time: Exclude<TimeComercial, 'nao'>;
  vendedorNome: string;
  equipeNomus: string;
};

export type TimeComercialPdErro = {
  ok: false;
  error: string;
};

export type TimeComercialPdResult = TimeComercialPdOk | TimeComercialPdErro;

function normalizarTexto(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function timeComercialPorEquipeNomus(equipe: string | null | undefined): Exclude<TimeComercial, 'nao'> | null {
  const key = normalizarTexto(equipe);
  if (!key) return null;
  if (key === 'SO MOVEIS') return 'lojas';
  if (
    key === 'SO ACO - TELEVENDAS' ||
    key === 'SO ACO - PROJETOS' ||
    key === 'SO ACO - REPRESENTANTES'
  ) {
    return 'so_aco';
  }
  return null;
}

function variantesNumeroPd(orderNumber: string): string[] {
  const raw = String(orderNumber ?? '').trim();
  const digits = raw.replace(/\D+/g, '');
  return [...new Set([raw, digits ? `PD ${digits}` : '', digits].filter(Boolean))];
}

export async function resolverTimeComercialDoPd(orderNumber: string): Promise<TimeComercialPdResult> {
  const pd = String(orderNumber ?? '').trim();
  if (!pd) {
    return { ok: false, error: 'Informe o pedido para identificar o time comercial do vendedor.' };
  }
  if (!isNomusEnabled()) {
    return { ok: false, error: 'ERP (Nomus) não configurado. Não foi possível ler a equipe comercial do vendedor.' };
  }

  const variantes = variantesNumeroPd(pd);
  const placeholders = variantes.map(() => '?').join(', ');
  try {
    const [rows] = await queryNomus<
      Array<{
        nome: string | null;
        idVr: number | null;
        vendedor: string | null;
        equipe: string | null;
      }>
    >(
      `
      SELECT
        pd.nome AS nome,
        COALESCE(pd.idVendedor, pd.idRepresentante) AS idVr,
        vr.nome AS vendedor,
        alo.opcao AS equipe
      FROM pedido pd
      LEFT JOIN pessoa vr ON vr.id = COALESCE(pd.idVendedor, pd.idRepresentante)
      LEFT JOIN atributopessoavalor apv ON apv.idPessoa = vr.id AND apv.idAtributo = ?
      LEFT JOIN atributolistaopcao alo ON alo.id = apv.idListaOpcao
      WHERE pd.idEmpresa = 1 AND pd.nome IN (${placeholders})
      ORDER BY pd.id DESC
      LIMIT 1
      `,
      [ATRIBUTO_EQUIPE_COMERCIAL, ...variantes]
    );
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row) {
      return { ok: false, error: `Pedido ${pd} não foi encontrado no Nomus.` };
    }
    const vendedorNome = String(row.vendedor ?? '').trim();
    if (!row.idVr || !vendedorNome) {
      return {
        ok: false,
        error: `O pedido ${pd} não tem vendedor/representante no Nomus. Corrija o cadastro antes de criar o card.`,
      };
    }
    const equipeNomus = String(row.equipe ?? '').trim();
    if (!equipeNomus) {
      return {
        ok: false,
        error: `O vendedor/representante ${vendedorNome} está sem Equipe comercial no Nomus. Preencha esse atributo antes de criar o card.`,
      };
    }
    const time = timeComercialPorEquipeNomus(equipeNomus);
    if (!time) {
      return {
        ok: false,
        error: `A Equipe comercial "${equipeNomus}" do vendedor/representante ${vendedorNome} não corresponde a Só Aço nem a Lojas.`,
      };
    }
    return { ok: true, time, vendedorNome, equipeNomus };
  } catch (e) {
    console.error('[SycroOrder] resolverTimeComercialDoPd', e);
    return { ok: false, error: 'Não foi possível consultar a equipe comercial do vendedor no Nomus.' };
  }
}
