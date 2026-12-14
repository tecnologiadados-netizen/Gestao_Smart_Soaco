import { Workbook } from "exceljs";
import { rotuloStatusRegistro } from "@qualidade/lib/registros/constants";
import { formatarData } from "@qualidade/lib/utils/dates";
import {
  getRegistroCodigoDocumento,
  getRegistroResponsavelNome,
  type Registro,
} from "@qualidade/types/registro";
import { notasFiscaisDistintas, type RncItemProduto } from "@qualidade/types/rnc";

type UsuarioMinimo = {
  id: string;
  nome: string;
};

type ColunaConfig = {
  header: string;
  width: number;
  isDate?: boolean;
  isInteger?: boolean;
  wrapText?: boolean;
};

const DATE_FMT = "dd/mm/yyyy";

function isoToExcelDate(iso: string | null | undefined): Date | string {
  const s = (iso ?? "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split("-").map(Number);
    if (y && m && d) return new Date(y, m - 1, d);
  }
  return s;
}

function colLetter(index0: number): string {
  let n = index0 + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function nomeArquivo(prefixo: "rnc" | "rcc"): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `registros-${prefixo}-${stamp}.xlsx`;
}

function unicos(valores: Array<string | null | undefined>, sep = "; "): string {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const raw of valores) {
    const v = (raw ?? "").trim();
    if (!v || vistos.has(v)) continue;
    vistos.add(v);
    lista.push(v);
  }
  return lista.join(sep);
}

function simNaoVazio(valor: string | undefined): string {
  if (valor === "sim") return "Sim";
  if (valor === "nao") return "Não";
  return (valor ?? "").trim();
}

function statusAcaoLabel(status: string): string {
  switch (status) {
    case "concluida":
      return "Concluída";
    case "cancelada":
      return "Cancelada";
    case "reprogramada":
      return "Reprogramada";
    default:
      return status;
  }
}

function textoOuFallbackItens(
  principal: string | undefined,
  itens: RncItemProduto[] | undefined,
  extrator: (item: RncItemProduto) => string
): string {
  const p = (principal ?? "").trim();
  if (p) return p;
  if (!itens?.length) return "";
  return unicos(itens.map(extrator));
}

function responsavelDoRegistro(registro: Registro, users: UsuarioMinimo[]): string {
  return (
    getRegistroResponsavelNome(registro).trim() ||
    users.find((u) => u.id === registro.responsavelId)?.nome?.trim() ||
    ""
  );
}

const RNC_COLUNAS: ColunaConfig[] = [
  { header: "Código do documento", width: 18 },
  { header: "Status", width: 16 },
  { header: "Data da ocorrência", width: 16, isDate: true },
  { header: "Data de fechamento", width: 16, isDate: true },
  { header: "Prazo de execução", width: 16, isDate: true },
  { header: "Tipo de ação", width: 18 },
  { header: "Tipo de ocorrência", width: 22 },
  { header: "Setor da ocorrência", width: 22 },
  { header: "Setor de detecção", width: 22 },
  { header: "Responsável", width: 22 },
  { header: "Usuário de criação", width: 22 },
  { header: "Tem pedido de venda", width: 16 },
  { header: "Pedido(s) de venda", width: 18 },
  { header: "Cliente(s)", width: 28 },
  { header: "Nota fiscal", width: 18 },
  { header: "Código do produto", width: 18 },
  { header: "Produto", width: 32, wrapText: true },
  { header: "Grupo do produto", width: 22 },
  { header: "Tipo do produto", width: 20 },
  { header: "Quantidade", width: 14 },
  { header: "Lote / Série", width: 18 },
  { header: "Nº Ordem de Produção", width: 18 },
  { header: "Descrição da ocorrência", width: 40, wrapText: true },
  { header: "Ação imediata", width: 24, wrapText: true },
  { header: "Descrição da ação imediata", width: 36, wrapText: true },
  { header: "Responsável ação imediata", width: 24 },
  { header: "Análise do problema", width: 36, wrapText: true },
  { header: "Resolução da não conformidade", width: 36, wrapText: true },
  { header: "Plano de ação (5 Porquês)", width: 16 },
  { header: "1º Porquê", width: 30, wrapText: true },
  { header: "2º Porquê", width: 30, wrapText: true },
  { header: "3º Porquê", width: 30, wrapText: true },
  { header: "4º Porquê", width: 30, wrapText: true },
  { header: "5º Porquê", width: 30, wrapText: true },
  { header: "Causa", width: 32, wrapText: true },
  { header: "Ações apartadas", width: 42, wrapText: true },
  { header: "Análise eficaz", width: 18 },
  { header: "Qtd. anexos", width: 12, isInteger: true },
];

const RCC_COLUNAS: ColunaConfig[] = [
  { header: "Código do documento", width: 18 },
  { header: "Status", width: 16 },
  { header: "Data do registro", width: 16, isDate: true },
  { header: "Data de fechamento", width: 16, isDate: true },
  { header: "RCC finalizada", width: 14 },
  { header: "Cancelada", width: 12 },
  { header: "Justificativa de cancelamento", width: 32, wrapText: true },
  { header: "Origem da reclamação", width: 28 },
  { header: "Responsável / Criador", width: 22 },
  { header: "Vendedor", width: 22 },
  { header: "Cliente / Consumidor", width: 28 },
  { header: "Contato", width: 20 },
  { header: "Telefone", width: 18 },
  { header: "Estado", width: 10 },
  { header: "Cidade", width: 20 },
  { header: "Bairro", width: 20 },
  { header: "Endereço", width: 30, wrapText: true },
  { header: "Ponto de referência", width: 24, wrapText: true },
  { header: "Cliente do revendedor", width: 16 },
  { header: "Nome do revendedor", width: 24 },
  { header: "Cidade do revendedor", width: 20 },
  { header: "Estado do revendedor", width: 14 },
  { header: "Tem pedido de venda", width: 16 },
  { header: "Nº Pedido (interno/externo)", width: 20 },
  { header: "Nº Nota Fiscal", width: 18 },
  { header: "Data de emissão da NF", width: 16, isDate: true },
  { header: "Código do produto", width: 18 },
  { header: "Produto", width: 32, wrapText: true },
  { header: "Grupo do produto", width: 22 },
  { header: "Quantidade", width: 14 },
  { header: "Possui nº de série", width: 16 },
  { header: "Nº Série / Lote do produto", width: 22 },
  { header: "Produto nossa fabricação", width: 18 },
  { header: "Produto dentro da garantia", width: 18 },
  { header: "Descrição da reclamação", width: 40, wrapText: true },
  { header: "Reclamação (catálogo)", width: 30, wrapText: true },
  { header: "Responsável análise", width: 22 },
  { header: "Reclamação aceita", width: 16 },
  { header: "Análise de causa (Qualidade)", width: 36, wrapText: true },
  { header: "Causa do problema", width: 30, wrapText: true },
  { header: "Comentário", width: 32, wrapText: true },
  { header: "Solução (reclamações)", width: 32, wrapText: true },
  { header: "Responsável assistência", width: 22 },
  { header: "Abrir ordem de serviço", width: 16 },
  { header: "Funcionário solicitado", width: 22 },
  { header: "Nº Ordem de Produção", width: 18 },
  { header: "Data da assistência", width: 16, isDate: true },
  { header: "Serviço realizado", width: 36, wrapText: true },
  { header: "Serviço realizado (tipo 1)", width: 24 },
  { header: "Serviço realizado (tipo 2)", width: 24 },
  { header: "Hora saída empresa", width: 16 },
  { header: "Hora chegada cliente", width: 16 },
  { header: "Hora saída cliente", width: 16 },
  { header: "Hora chegada empresa", width: 16 },
  { header: "Nº Série do compressor", width: 20 },
  { header: "Data conclusão do serviço", width: 16, isDate: true },
  { header: "Problema solucionado", width: 18 },
  { header: "Qtd. anexos", width: 12, isInteger: true },
];

function montarLinhaRnc(registro: Registro, users: UsuarioMinimo[]): unknown[] {
  const d = registro.rnc;
  const itens = d?.itensProduto ?? [];
  const porques = d?.porques ?? [];
  const acoesTexto = (d?.acoesApartadas ?? [])
    .filter((a) => a.acao.trim() || a.responsavel.trim() || a.prazoExecucao.trim() || a.status)
    .map((a, idx) => {
      const partes = [
        a.acao.trim(),
        a.responsavel.trim() ? `Resp.: ${a.responsavel.trim()}` : "",
        a.prazoExecucao.trim() ? `Prazo: ${formatarData(a.prazoExecucao)}` : "",
        a.status ? `Status: ${statusAcaoLabel(a.status)}` : "",
      ].filter(Boolean);
      return `${idx + 1}. ${partes.join(" | ")}`;
    })
    .join("\n");

  const nf = (d?.notaFiscal ?? "").trim() || notasFiscaisDistintas(itens);

  return [
    getRegistroCodigoDocumento(registro),
    rotuloStatusRegistro(registro),
    isoToExcelDate(d?.dataOcorrencia ?? registro.createdAt),
    isoToExcelDate(d?.dataFechamento),
    isoToExcelDate(d?.prazoExecucao),
    d?.tipoAcao?.trim() ?? "",
    d?.tipoOcorrencia?.trim() ?? "",
    d?.setorOcorrencia?.trim() ?? "",
    d?.setorDeteccao?.trim() ?? "",
    responsavelDoRegistro(registro, users),
    d?.usuarioCriacao?.trim() ?? "",
    simNaoVazio(d?.temPedidoVenda),
    unicos(itens.map((i) => i.pedidoNumero)),
    unicos(itens.map((i) => i.clienteNome)),
    nf,
    textoOuFallbackItens(d?.codigoProduto, itens, (i) => i.codigoProduto),
    textoOuFallbackItens(d?.produto, itens, (i) => i.produto),
    textoOuFallbackItens(d?.grupoProduto, itens, (i) => i.grupoProduto),
    textoOuFallbackItens(d?.tipoProduto, itens, (i) => i.tipoProduto),
    textoOuFallbackItens(d?.quantidade, itens, (i) => i.quantidade),
    d?.loteSerie?.trim() ?? "",
    d?.numeroOrdemProducao?.trim() ?? "",
    d?.descricaoOcorrencia?.trim() ?? "",
    d?.acaoImediata?.trim() ?? "",
    d?.descricaoAcaoImediata?.trim() ?? "",
    d?.responsavelAcaoImediata?.trim() ?? "",
    d?.analiseProblema?.trim() ?? "",
    d?.resolucaoNaoConformidade?.trim() ?? "",
    d?.registrarPlanoAcao ? "Sim" : "Não",
    porques[0]?.trim() ?? "",
    porques[1]?.trim() ?? "",
    porques[2]?.trim() ?? "",
    porques[3]?.trim() ?? "",
    porques[4]?.trim() ?? "",
    d?.causa?.trim() ?? "",
    acoesTexto,
    d?.analiseEficaz?.trim() ?? "",
    d?.anexos?.length ?? 0,
  ];
}

function montarLinhaRcc(registro: Registro, users: UsuarioMinimo[]): unknown[] {
  const d = registro.rcc;
  const itens = d?.itensProduto ?? [];
  const linhasRec = d?.linhasReclamacao ?? [];
  const linhasSrv = d?.linhasServico ?? [];

  const nf = (d?.numeroNf ?? "").trim() || notasFiscaisDistintas(itens);
  const pedido =
    (d?.numeroPedidoInternoExterno ?? "").trim() ||
    unicos(itens.map((i) => i.pedidoNumero));
  const dataEmissaoNf =
    (d?.dataEmissaoNf ?? "").trim() || unicos(itens.map((i) => i.dataEmissaoNf));

  const descricaoRec =
    (d?.descricaoReclamacao ?? "").trim() ||
    linhasRec
      .map((l) => l.texto.trim())
      .filter(Boolean)
      .join("\n");
  const catalogoRec =
    unicos(linhasRec.map((l) => l.lista)) ||
    unicos([d?.reclamacao1, d?.reclamacao2]);
  const solucoesRec = linhasRec
    .map((l) => l.solucao.trim())
    .filter(Boolean)
    .join("\n");
  const servicoTexto =
    (d?.servicoRealizado ?? "").trim() ||
    linhasSrv
      .map((l) => l.texto.trim())
      .filter(Boolean)
      .join("\n");

  return [
    getRegistroCodigoDocumento(registro),
    rotuloStatusRegistro(registro),
    isoToExcelDate(d?.dataRegistroReclamacao ?? registro.createdAt),
    isoToExcelDate(d?.dataFechamento),
    d?.rccFinalizada?.trim() ?? "",
    d?.cancelada ? "Sim" : "Não",
    d?.justificativaCancelamento?.trim() ?? "",
    d?.feedbackClienteEnviado?.trim() ?? "",
    responsavelDoRegistro(registro, users),
    d?.vendedor?.trim() ?? "",
    d?.nomeClienteConsumidor?.trim() ?? "",
    d?.contato?.trim() ?? "",
    d?.telefone?.trim() ?? "",
    d?.estado?.trim() ?? "",
    d?.cidade?.trim() ?? "",
    d?.bairro?.trim() ?? "",
    d?.endereco?.trim() ?? "",
    d?.pontoReferencia?.trim() ?? "",
    d?.clienteDoRevendedor ? "Sim" : "Não",
    d?.nomeRevendedor?.trim() ?? "",
    d?.cidadeRevendedor?.trim() ?? "",
    d?.estadoRevendedor?.trim() ?? "",
    simNaoVazio(d?.temPedidoVenda),
    pedido,
    nf,
    isoToExcelDate(dataEmissaoNf),
    textoOuFallbackItens(d?.codigoProduto, itens, (i) => i.codigoProduto),
    textoOuFallbackItens(d?.produto, itens, (i) => i.produto),
    textoOuFallbackItens(d?.grupoProduto, itens, (i) => i.grupoProduto),
    textoOuFallbackItens(d?.quantidade, itens, (i) => i.quantidade),
    d?.possuiNumeroSerie?.trim() ?? "",
    d?.numeroSerieLoteProduto?.trim() ?? "",
    d?.produtoNossaFabricacao?.trim() ?? "",
    d?.produtoDentroGarantia?.trim() ?? "",
    descricaoRec,
    catalogoRec,
    d?.responsavelAnaliseReclamacao?.trim() ?? "",
    d?.reclamacaoAceita?.trim() ?? "",
    d?.analiseCausaQualidade?.trim() ?? "",
    d?.causaProblema?.trim() ?? "",
    d?.comentario?.trim() ?? "",
    solucoesRec,
    d?.responsavelAssistencia?.trim() ?? "",
    d?.abrirOrdemServico?.trim() ?? "",
    d?.funcionarioSolicitado?.trim() ?? "",
    d?.numeroOrdemProducao?.trim() ?? "",
    isoToExcelDate(d?.dataAssistencia),
    servicoTexto,
    d?.servicoRealizado1?.trim() ?? "",
    d?.servicoRealizado2?.trim() ?? "",
    d?.horaSaidaEmpresa?.trim() ?? "",
    d?.horaChegadaCliente?.trim() ?? "",
    d?.horaSaidaCliente?.trim() ?? "",
    d?.horaChegadaEmpresa?.trim() ?? "",
    d?.numeroSerieCompressor?.trim() ?? "",
    isoToExcelDate(d?.dataConclusaoServico),
    d?.problemaSolucionado?.trim() ?? "",
    d?.anexos?.length ?? 0,
  ];
}

/**
 * Exporta os registros filtrados (RNC ou RCC) como tabela Excel formatada,
 * com cada informação preenchida em sua respectiva coluna.
 */
export async function downloadRegistrosXlsx(params: {
  tipo: "rnc" | "rcc";
  registros: Registro[];
  users: UsuarioMinimo[];
}): Promise<void> {
  const { tipo, registros, users } = params;
  if (registros.length === 0) {
    throw new Error("Não há registros na tabela para exportar.");
  }

  const colunas = tipo === "rnc" ? RNC_COLUNAS : RCC_COLUNAS;
  const rows = registros.map((r) =>
    tipo === "rnc" ? montarLinhaRnc(r, users) : montarLinhaRcc(r, users)
  );

  const wb = new Workbook();
  const sheetName = tipo === "rnc" ? "Registros RNC" : "Registros RCC";
  const tableName = tipo === "rnc" ? "TabelaRegistrosRnc" : "TabelaRegistrosRcc";

  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const lastRow = rows.length + 1;
  const ref = `A1:${colLetter(colunas.length - 1)}${lastRow}`;

  ws.addTable({
    name: tableName,
    ref,
    headerRow: true,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: colunas.map((c) => ({ name: c.header, filterButton: true })),
    rows,
  });

  colunas.forEach((col, idx) => {
    const colNum = idx + 1;
    ws.getColumn(colNum).width = col.width;
  });

  for (let r = 2; r <= lastRow; r++) {
    colunas.forEach((col, idx) => {
      const cell = ws.getCell(r, idx + 1);
      cell.alignment = {
        vertical: "top",
        wrapText: Boolean(col.wrapText),
      };
      if (col.isDate && cell.value instanceof Date) {
        cell.numFmt = DATE_FMT;
      } else if (col.isInteger && typeof cell.value === "number") {
        cell.numFmt = "0";
      }
    });
  }

  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo(tipo);
  a.click();
  URL.revokeObjectURL(url);
}
