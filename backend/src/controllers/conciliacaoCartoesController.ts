import type { Request, Response } from 'express';
import { listarTitulosCartaoShop9Abertos } from '../data/conciliacaoCartoesRepository.js';
import { lerArquivoCielo } from '../data/conciliacaoCartoesCieloParser.js';
import {
  cruzarCartoesCielo,
  titulosSemArquivo,
  type CieloSemTitulo,
  type TituloCruzado,
} from '../data/conciliacaoCartoesCruzamento.js';
import { conferirTaxaTitulo } from '../data/conciliacaoCartoesTaxa.js';
import {
  lerTaxasCartao,
  salvarTaxasCartao,
  type TaxasCartao,
} from '../data/conciliacaoCartoesTaxasRepository.js';

function aplicarTaxas(titulos: TituloCruzado[], taxas: TaxasCartao): TituloCruzado[] {
  return titulos.map((t) => {
    const conf = conferirTaxaTitulo({
      tipoCartao: t.tipoCartao,
      administradora: t.administradora,
      parcelaDescricao: t.parcelaDescricao,
      valorBruto: t.valor,
      valorTaxaShop9: t.valorTaxa,
      taxas,
      cieloTaxaPct: t.cieloTaxaPct,
      cieloValorTaxa: t.cieloValorTaxa,
      cieloValorBruto: t.cieloValor,
      cieloValorLiquido: t.cieloValorLiquido,
    });
    return { ...t, ...conf };
  });
}

function resumoDe(
  titulos: TituloCruzado[],
  cieloSemTitulo: number,
  valorCieloSemTitulo: number,
  taxas: TaxasCartao,
) {
  const soma = (sit: TituloCruzado['situacao']) =>
    titulos.filter((t) => t.situacao === sit).reduce((s, t) => s + t.valor, 0);
  const qtd = (sit: TituloCruzado['situacao']) => titulos.filter((t) => t.situacao === sit).length;
  return {
    titulos: titulos.length,
    valorTitulos: titulos.reduce((s, t) => s + t.valor, 0),
    conciliados: qtd('conciliado'),
    valorConciliado: soma('conciliado'),
    divergentes: qtd('divergente'),
    valorDivergente: soma('divergente'),
    soShop9: qtd('so_shop9'),
    valorSoShop9: soma('so_shop9'),
    soCielo: cieloSemTitulo,
    valorSoCielo: valorCieloSemTitulo,
    credito: titulos.filter((t) => t.tipoCartao === 'C').length,
    debito: titulos.filter((t) => t.tipoCartao === 'D').length,
    taxaOk: titulos.filter((t) => t.situacaoTaxa === 'ok').length,
    taxaDivergente: titulos.filter((t) => t.situacaoTaxa === 'divergente').length,
    taxas,
  };
}

function payloadBase(
  titulos: TituloCruzado[],
  extra: {
    cieloSemTitulo: CieloSemTitulo[];
    arquivo: { nome: string; formato: string; linhas: number } | null;
    avisos: string[];
  },
) {
  const taxas = lerTaxasCartao();
  const comTaxa = aplicarTaxas(titulos, taxas);
  const valorSoCielo = extra.cieloSemTitulo.reduce((s, c) => s + (c.valorBruto ?? 0), 0);
  return {
    titulos: comTaxa,
    cieloSemTitulo: extra.cieloSemTitulo,
    arquivo: extra.arquivo,
    avisos: extra.avisos,
    taxas,
    resumo: resumoDe(comTaxa, extra.cieloSemTitulo.length, valorSoCielo, taxas),
  };
}

/** GET /api/financeiro/conciliacao-cartoes */
export async function getConciliacaoCartoes(_req: Request, res: Response): Promise<void> {
  const { titulos, erro } = await listarTitulosCartaoShop9Abertos();
  if (erro && titulos.length === 0) {
    res.status(503).json({ error: erro });
    return;
  }
  res.json(
    payloadBase(titulosSemArquivo(titulos), {
      cieloSemTitulo: [],
      arquivo: null,
      avisos: erro ? [erro] : [],
    }),
  );
}

/** GET /api/financeiro/conciliacao-cartoes/taxas */
export function getConciliacaoCartoesTaxas(_req: Request, res: Response): void {
  res.json(lerTaxasCartao());
}

/** PUT /api/financeiro/conciliacao-cartoes/taxas */
export function putConciliacaoCartoesTaxas(req: Request, res: Response): void {
  try {
    res.json(salvarTaxasCartao(req.body));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(400).json({ error: msg });
  }
}

/** POST /api/financeiro/conciliacao-cartoes/cruzar — multipart arquivo */
export async function postConciliacaoCartoesCruzar(req: Request, res: Response): Promise<void> {
  const file = req.file;
  if (!file?.buffer?.length) {
    res.status(400).json({ error: 'Envie o arquivo de importação da Cielo.' });
    return;
  }
  const { titulos, erro } = await listarTitulosCartaoShop9Abertos();
  if (erro && titulos.length === 0) {
    res.status(503).json({ error: erro });
    return;
  }

  let lido;
  try {
    lido = lerArquivoCielo(file.buffer, file.originalname || 'cielo');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(400).json({ error: `Não foi possível ler o arquivo: ${msg}` });
    return;
  }
  if (lido.linhas.length === 0) {
    res.status(400).json({
      error: lido.avisos[0] || 'O arquivo não trouxe linhas com NSU ou autorização.',
      avisos: lido.avisos,
    });
    return;
  }

  const cruzado = cruzarCartoesCielo(titulos, lido.linhas);
  res.json(
    payloadBase(cruzado.titulos, {
      cieloSemTitulo: cruzado.cieloSemTitulo,
      arquivo: {
        nome: file.originalname,
        formato: lido.formato,
        linhas: lido.linhas.length,
      },
      avisos: [...(erro ? [erro] : []), ...lido.avisos],
    }),
  );
}
