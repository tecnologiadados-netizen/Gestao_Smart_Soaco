import type { Request, Response } from 'express';
import {
  getDashboard,
  getFilters,
  getProducaoAlcancadoMes,
} from '../services/painelProducao/painelProducaoDashboardService.js';
import {
  advanceNextMonth,
  listTargets,
  setConsiderarPenalizacoesSetor,
  upsertTarget,
} from '../services/painelProducao/painelProducaoTargetsService.js';
import {
  APURACAO_DETALHE_TIPOS,
  getApuracaoDetalhe,
  getApuracaoMetas,
  type ApuracaoDetalheTipo,
} from '../services/painelProducao/painelProducaoApuracaoService.js';
import { clearPainelProducaoCaches } from '../services/painelProducao/painelProducaoCache.js';
import { clearApuracaoItensMesCache } from '../services/painelProducao/painelProducaoApuracaoService.js';
import {
  listarFaixasDesconto,
  salvarFaixasDesconto,
  type FaixaDescontoInput,
} from '../services/painelProducao/painelProducaoFaixasService.js';
import {
  consultarFaturamento,
  consultarFaturamentoDia,
  consultarFaturamentoLinhas,
  parsePeriodo,
} from '../data/painelFaturamentoRepository.js';
import {
  RESPONSAVEL_AREAS,
  listarColaboradoresAtivosOrganico,
  listarResponsaveisVigentes,
  obterFotoColaborador,
  salvarResponsaveis,
  type ResponsavelArea,
} from '../services/painelProducao/painelProducaoResponsaveisService.js';

function parseMesAnoBody(mesAno: string): Date {
  const parts = mesAno.split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
}

export async function getPainelProducaoFilters(_req: Request, res: Response) {
  try {
    const data = await getFilters();
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoDashboard(req: Request, res: Response) {
  const setor = String(req.query.setor ?? '').trim();
  const mes = String(req.query.mes ?? '').trim();
  if (!setor || !/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Parâmetros setor e mes (YYYY-MM) são obrigatórios.' });
    return;
  }
  try {
    const data = await getDashboard(setor, mes);
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoApuracao(req: Request, res: Response) {
  const mes = String(req.query.mes ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Parâmetro mes (YYYY-MM) é obrigatório.' });
    return;
  }
  const refresh =
    req.query.refresh === '1' ||
    req.query.refresh === 'true' ||
    String(req.query.refresh ?? '').toLowerCase() === 'sim';
  try {
    // Após correção de setor no ERP, limpa mapa de setor + produção em cache
    // para a apuração refletir o atributo atual do produto.
    if (refresh) {
      clearPainelProducaoCaches();
      clearApuracaoItensMesCache();
    }
    const data = await getApuracaoMetas(mes);
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoApuracaoDetalhe(req: Request, res: Response) {
  const mes = String(req.query.mes ?? '').trim();
  const tipo = String(req.query.tipo ?? '').trim() as ApuracaoDetalheTipo;
  const setor = String(req.query.setor ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Parâmetro mes (YYYY-MM) é obrigatório.' });
    return;
  }
  if (!(APURACAO_DETALHE_TIPOS as readonly string[]).includes(tipo)) {
    res.status(400).json({
      error: `Parâmetro tipo inválido. Use: ${APURACAO_DETALHE_TIPOS.join(', ')}.`,
    });
    return;
  }
  if (!setor) {
    res.status(400).json({ error: 'Parâmetro setor é obrigatório.' });
    return;
  }
  try {
    const data = await getApuracaoDetalhe(mes, tipo, setor);
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoTargets(req: Request, res: Response) {
  const setor = req.query.setor ? String(req.query.setor) : undefined;
  const mes = req.query.mes ? String(req.query.mes) : undefined;
  try {
    const data = await listTargets(setor, mes);
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoAlcancado(req: Request, res: Response) {
  const mes = String(req.query.mes ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Parâmetro mes (YYYY-MM) é obrigatório.' });
    return;
  }
  try {
    const data = await getProducaoAlcancadoMes(mes);
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

function numeroOpcional(valor: unknown): number | null {
  if (valor == null || valor === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

export async function postPainelProducaoTarget(req: Request, res: Response) {
  const { setor, mes_ano, target, sem_meta } = req.body ?? {};
  if (!setor || !mes_ano) {
    res.status(400).json({ error: 'setor e mes_ano são obrigatórios.' });
    return;
  }
  try {
    const mesDate = parseMesAnoBody(String(mes_ano));
    const result = await upsertTarget(
      String(setor),
      mesDate,
      Number(target ?? 0),
      Boolean(sem_meta),
      {
        meta_bronze: numeroOpcional(req.body?.meta_bronze),
        meta_prata: numeroOpcional(req.body?.meta_prata),
        meta_aco: numeroOpcional(req.body?.meta_aco),
        valor_bronze: numeroOpcional(req.body?.valor_bronze),
        valor_prata: numeroOpcional(req.body?.valor_prata),
        valor_aco: numeroOpcional(req.body?.valor_aco),
      },
    );
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function postPainelProducaoMes(req: Request, res: Response) {
  try {
    const result = await advanceNextMonth();
    const filters = await getFilters();
    res.json({ ...result, meses: filters.meses });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.includes('já está cadastrado') ? 409 : 500;
    res.status(status).json({ error: msg });
  }
}

export async function putPainelProducaoSetorPenalizacao(req: Request, res: Response) {
  const mes = String(req.body?.mes ?? '').trim();
  const setor = String(req.body?.setor ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Campo mes (YYYY-MM) é obrigatório.' });
    return;
  }
  if (!setor) {
    res.status(400).json({ error: 'Campo setor é obrigatório.' });
    return;
  }
  if (typeof req.body?.considerar_penalizacoes !== 'boolean') {
    res.status(400).json({ error: 'Campo considerar_penalizacoes (boolean) é obrigatório.' });
    return;
  }
  try {
    const result = await setConsiderarPenalizacoesSetor(
      mes,
      setor,
      req.body.considerar_penalizacoes,
    );
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoOrganicoColaboradores(_req: Request, res: Response) {
  try {
    res.json({ colaboradores: await listarColaboradoresAtivosOrganico() });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoOrganicoFoto(req: Request, res: Response) {
  const organicoId = String(req.params.organicoId ?? '').trim();
  if (!organicoId) {
    res.status(400).json({ error: 'Colaborador não informado.' });
    return;
  }
  try {
    const foto = await obterFotoColaborador(organicoId);
    if (!foto) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', foto.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(foto.bytes);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoResponsaveis(req: Request, res: Response) {
  const mes = String(req.query.mes ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Parâmetro mes (YYYY-MM) é obrigatório.' });
    return;
  }
  try {
    const vigentes = await listarResponsaveisVigentes(mes);
    const itens = [...vigentes.entries()].map(([chave, valor]) => {
      const [area, ...resto] = chave.split('::');
      return { area, setor: resto.join('::'), ...valor };
    });
    res.json(itens);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function putPainelProducaoResponsaveis(req: Request, res: Response) {
  const mes = String(req.body?.mes ?? '').trim();
  const area = String(req.body?.area ?? '').trim() as ResponsavelArea;
  const setor = String(req.body?.setor ?? '').trim();
  const ids = req.body?.organico_ids;
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Campo mes (YYYY-MM) é obrigatório.' });
    return;
  }
  if (!RESPONSAVEL_AREAS.includes(area)) {
    res.status(400).json({ error: 'Campo area deve ser "montagem" ou "producao".' });
    return;
  }
  if (!setor) {
    res.status(400).json({ error: 'Campo setor é obrigatório.' });
    return;
  }
  if (!Array.isArray(ids)) {
    res.status(400).json({ error: 'Campo organico_ids deve ser uma lista.' });
    return;
  }
  try {
    const result = await salvarResponsaveis({
      mes,
      area,
      setor,
      organicoIds: ids.map((id: unknown) => String(id ?? '')),
      usuario: req.user?.login ?? null,
    });
    res.json({ area, setor, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

export async function getPainelProducaoFaixasDesconto(req: Request, res: Response) {
  const mes = String(req.query.mes ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Parâmetro mes (YYYY-MM) é obrigatório.' });
    return;
  }
  try {
    res.json(await listarFaixasDesconto(mes));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function putPainelProducaoFaixasDesconto(req: Request, res: Response) {
  const mes = String(req.body?.mes ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Campo mes (YYYY-MM) é obrigatório.' });
    return;
  }
  if (!Array.isArray(req.body?.faixas)) {
    res.status(400).json({ error: 'Campo faixas deve ser uma lista.' });
    return;
  }

  const faixas: FaixaDescontoInput[] = req.body.faixas.map((faixa: Record<string, unknown>) => ({
    media_min: Number(faixa?.media_min),
    media_max:
      faixa?.media_max == null || faixa.media_max === '' ? null : Number(faixa.media_max),
    percentual_desconto: Number(faixa?.percentual_desconto),
  }));

  try {
    res.json(await salvarFaixasDesconto(mes, faixas));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

export async function getPainelFaturamento(req: Request, res: Response) {
  const ini = String(req.query.ini ?? '').trim();
  const fim = String(req.query.fim ?? '').trim();
  if (!parsePeriodo(ini, fim)) {
    res.status(400).json({ error: 'Informe ini e fim (AAAA-MM-DD), com o início até o fim.' });
    return;
  }
  try {
    res.json(await consultarFaturamento(ini, fim));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelFaturamentoLinhas(req: Request, res: Response) {
  const ini = String(req.query.ini ?? '').trim();
  const fim = String(req.query.fim ?? '').trim();
  if (!parsePeriodo(ini, fim)) {
    res.status(400).json({ error: 'Informe ini e fim (AAAA-MM-DD), com o início até o fim.' });
    return;
  }
  try {
    const linhas = await consultarFaturamentoLinhas(ini, fim);
    res.json({ ini, fim, linhas });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

import {
  atualizarApresentacaoCanva,
  concluirOAuthCanva,
  gerarUrlAutorizacaoCanva,
  getCanvaConfig,
  getCanvaStatus,
  removerTokenCanva,
} from '../services/painelProducao/canvaApresentacaoService.js';

export async function getPainelFaturamentoDia(req: Request, res: Response) {
  const dia = String(req.query.dia ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
    res.status(400).json({ error: 'Parâmetro dia (AAAA-MM-DD) é obrigatório.' });
    return;
  }
  try {
    const documentos = await consultarFaturamentoDia(dia);
    res.json({ dia, documentos });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
}

export async function getPainelProducaoCanvaStatus(_req: Request, res: Response) {
  res.json(getCanvaStatus());
}

export async function getPainelProducaoCanvaAuthUrl(_req: Request, res: Response) {
  try {
    const url = gerarUrlAutorizacaoCanva();
    res.json({ url });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

export async function getPainelProducaoCanvaCallback(req: Request, res: Response) {
  const cfg = getCanvaConfig();
  const code = String(req.query.code ?? '').trim();
  const state = String(req.query.state ?? '').trim();
  const errorParam = String(req.query.error ?? '').trim();

  if (errorParam) {
    const destino = `${cfg.frontendReturnUrl}?canva=error&msg=${encodeURIComponent(errorParam)}`;
    res.redirect(destino);
    return;
  }

  if (!code || !state) {
    const destino = `${cfg.frontendReturnUrl}?canva=error&msg=${encodeURIComponent('Parâmetros OAuth ausentes.')}`;
    res.redirect(destino);
    return;
  }

  try {
    await concluirOAuthCanva(code, state);
    res.redirect(`${cfg.frontendReturnUrl}?canva=connected`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.redirect(`${cfg.frontendReturnUrl}?canva=error&msg=${encodeURIComponent(msg)}`);
  }
}

export async function postPainelProducaoCanvaAtualizar(req: Request, res: Response) {
  const body = (req.body ?? {}) as {
    mes?: unknown;
    metaFaturamentoMes?: unknown;
    metaFaturamentoProximoMes?: unknown;
  };
  const mes = String(body.mes ?? '').trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    res.status(400).json({ error: 'Parâmetro mes (AAAA-MM) é obrigatório.' });
    return;
  }
  const metaFaturamentoMes = Number(body.metaFaturamentoMes);
  const metaFaturamentoProximoMes = Number(body.metaFaturamentoProximoMes);
  try {
    const resultado = await atualizarApresentacaoCanva({
      mes,
      metaFaturamentoMes:
        Number.isFinite(metaFaturamentoMes) && metaFaturamentoMes > 0 ? metaFaturamentoMes : undefined,
      metaFaturamentoProximoMes:
        Number.isFinite(metaFaturamentoProximoMes) && metaFaturamentoProximoMes > 0
          ? metaFaturamentoProximoMes
          : undefined,
    });
    res.json(resultado);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

export async function postPainelProducaoCanvaDesconectar(_req: Request, res: Response) {
  removerTokenCanva();
  res.json({ ok: true });
}
