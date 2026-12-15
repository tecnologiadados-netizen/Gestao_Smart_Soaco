import { queryNomus } from '../config/nomusDb.js';
import {
  escolherLinhasDoRoteiro,
  montarCriterio,
  type CriterioInspecaoPlano,
  type LinhaPlanoInspecao,
} from './recebimentoInspecaoPlano.js';

type PlanoRow = {
  idProduto: number;
  idRoteiro: number;
  idRoteiroPadrao: number | null;
  idCaracteristica: number;
  nome: string;
  tipoEspecificacao: number;
  idTipo: number;
  valorDesejado: string | null;
  tolerancia: unknown;
  toleranciaInferior: unknown;
  toleranciaSuperior: unknown;
  faixaPropria: number | null;
  valorMinimo: unknown;
  valorMaximo: unknown;
  unidade: string | null;
  obrigatoria: number | null;
  qtdeAmostras: number | null;
};

function placeholders(qtde: number): string {
  return Array.from({ length: qtde }, () => '?').join(', ');
}

export async function carregarPlanosInspecao(
  idsProduto: number[]
): Promise<Map<number, CriterioInspecaoPlano[]>> {
  const ids = [...new Set(idsProduto.filter((id) => Number.isInteger(id) && id > 0))];
  const planos = new Map<number, CriterioInspecaoPlano[]>();
  if (ids.length === 0) return planos;

  const [rows] = await queryNomus<PlanoRow[]>(
    `SELECT r.idProduto AS idProduto,
            r.id AS idRoteiro,
            p.idRoteiroProdutoPadrao AS idRoteiroPadrao,
            cip.id AS idCaracteristica,
            t.nome AS nome,
            cip.tipoEspecificacao AS tipoEspecificacao,
            cip.idTipoCaracteristicaInspecao AS idTipo,
            cip.valorDesejadoEspecificado AS valorDesejado,
            cip.tolerancia AS tolerancia,
            cip.toleranciaInferior AS toleranciaInferior,
            cip.toleranciaSuperior AS toleranciaSuperior,
            cip.especificarToleranciaSuperiorInferior AS faixaPropria,
            cip.valorMinimo AS valorMinimo,
            cip.valorMaximo AS valorMaximo,
            um.nome AS unidade,
            cip.inspecaoObrigatoria AS obrigatoria,
            cip.qtdeAmostras AS qtdeAmostras
     FROM caracteristicainspecaoproduto cip
     INNER JOIN operacaoroteiroproduto op ON op.id = cip.idOperacaoRoteiroProduto
     INNER JOIN roteiroproduto r ON r.id = op.idRoteiroProduto
     INNER JOIN produto p ON p.id = r.idProduto
     INNER JOIN tipocaracteristicainspecao t ON t.id = cip.idTipoCaracteristicaInspecao
     LEFT JOIN unidademedida um ON um.id = cip.idUnidadeMedida
     WHERE cip.ativo = 1
       AND r.idProduto IN (${placeholders(ids.length)})
     ORDER BY r.idProduto, cip.sequenciaInspecao, cip.id`,
    ids
  );

  const porProduto = new Map<number, LinhaPlanoInspecao[]>();
  const tipos = new Set<number>();
  for (const row of rows) {
    const idProduto = Number(row.idProduto);
    const linha: LinhaPlanoInspecao = {
      idProduto,
      idRoteiro: Number(row.idRoteiro),
      idRoteiroPadrao: row.idRoteiroPadrao == null ? null : Number(row.idRoteiroPadrao),
      idCaracteristica: Number(row.idCaracteristica),
      nome: String(row.nome ?? ''),
      tipoEspecificacao: Number(row.tipoEspecificacao),
      valorDesejado: row.valorDesejado,
      tolerancia: row.tolerancia,
      toleranciaInferior: row.toleranciaInferior,
      toleranciaSuperior: row.toleranciaSuperior,
      faixaPropria: Number(row.faixaPropria) === 1,
      valorMinimo: row.valorMinimo,
      valorMaximo: row.valorMaximo,
      unidade: row.unidade,
      obrigatoria: Number(row.obrigatoria) === 1,
      qtdeAmostras: row.qtdeAmostras == null ? null : Number(row.qtdeAmostras),
    };
    const lista = porProduto.get(idProduto) ?? [];
    lista.push(linha);
    porProduto.set(idProduto, lista);
    tipos.add(Number(row.idTipo));
  }

  const opcoesPorTipo = new Map<number, string[]>();
  const idsTipo = [...tipos].filter((id) => Number.isInteger(id) && id > 0);
  if (idsTipo.length > 0) {
    const [opcoes] = await queryNomus<Array<{ idTipo: number; nome: string }>>(
      `SELECT idTipoCaracteristicaInspecao AS idTipo, nome
       FROM opcaotipocaracteristicainspecao
       WHERE ativa = 1
         AND idTipoCaracteristicaInspecao IN (${placeholders(idsTipo.length)})
       ORDER BY nome`,
      idsTipo
    );
    for (const opcao of opcoes) {
      const idTipo = Number(opcao.idTipo);
      const lista = opcoesPorTipo.get(idTipo) ?? [];
      const nome = String(opcao.nome ?? '').trim();
      if (nome) lista.push(nome);
      opcoesPorTipo.set(idTipo, lista);
    }
  }

  const tipoPorCaracteristica = new Map<number, number>();
  for (const row of rows) {
    tipoPorCaracteristica.set(Number(row.idCaracteristica), Number(row.idTipo));
  }

  for (const [idProduto, linhas] of porProduto) {
    const escolhidas = escolherLinhasDoRoteiro(linhas);
    const vistas = new Set<number>();
    const criterios: CriterioInspecaoPlano[] = [];
    for (const linha of escolhidas) {
      if (vistas.has(linha.idCaracteristica)) continue;
      vistas.add(linha.idCaracteristica);
      const idTipo = tipoPorCaracteristica.get(linha.idCaracteristica) ?? 0;
      criterios.push(montarCriterio(linha, opcoesPorTipo.get(idTipo) ?? []));
    }
    planos.set(idProduto, criterios);
  }
  return planos;
}
