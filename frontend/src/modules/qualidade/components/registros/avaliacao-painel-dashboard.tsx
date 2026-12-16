import { useMemo, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AvaliacaoDetalheDialog } from "@qualidade/components/avaliacao-fornecedor/avaliacao-detalhe-dialog";
import { Badge } from "@qualidade/components/ui/badge";
import { Button } from "@qualidade/components/ui/button";
import { Dialog, DialogContent } from "@qualidade/components/ui/dialog";
import { FormModalHeader } from "@qualidade/components/ui/form-modal";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@qualidade/components/ui/table";
import {
  montarPainelAvaliacao,
  type AvaliacaoLinhaPainel,
  type PontoContagemAvaliacao,
  type PontoMediaAvaliacao,
} from "@qualidade/lib/avaliacao-fornecedor/avaliacao-painel-modelo";
import { formatarData } from "@qualidade/lib/utils/dates";
import { cn } from "@qualidade/lib/utils";
import type { AvaliacaoFornecedor } from "@qualidade/types/avaliacao-fornecedor";

const COR_AZUL = "#4c6ef5";
const COR_OURO = "#ffae00";
const COR_VERDE = "#2ecc71";
const COR_ROXO = "#7950f2";
const COR_EIXO = "#94a3b8";
const COR_GRADE = "rgba(148,163,184,0.18)";

const tooltipStyle = {
  background: "#1a2332",
  border: "1px solid rgba(255,174,0,0.55)",
  borderRadius: 8,
  color: "#f3f6fa",
  boxShadow: "0 12px 30px rgba(0,0,0,0.28)",
};

const CLASSE_DATA =
  "h-8 rounded-lg border border-border bg-background px-2 text-sm text-foreground [color-scheme:light] dark:[color-scheme:dark]";

type ListaAberta = {
  titulo: string;
  indicador: string;
  linhas: AvaliacaoLinhaPainel[];
  coluna?: string;
  detalhe?: (linha: AvaliacaoLinhaPainel) => string;
};

function inteiro(valor: number): string {
  return valor.toLocaleString("pt-BR");
}

function formatarMedia(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function lerPonto<T extends object>(entrada: unknown): T | null {
  if (!entrada || typeof entrada !== "object") return null;
  const bruto = entrada as T & { payload?: T };
  if (bruto.payload && typeof bruto.payload === "object") return bruto.payload;
  return entrada as T;
}

function rotuloAprovado(aprovado: boolean | null): string {
  if (aprovado === true) return "Sim";
  if (aprovado === false) return "Não";
  return "—";
}

function TooltipContagem({
  active,
  payload,
  label,
  unidade,
}: {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: { nome?: string; chave?: string } }>;
  label?: string;
  unidade: string;
}) {
  if (!active || !payload?.length) return null;
  const ponto = payload[0]?.payload;
  const titulo = ponto?.nome && ponto.nome !== label ? ponto.nome : label;
  const valor = Number(payload[0]?.value ?? 0);
  return (
    <div style={tooltipStyle} className="px-3 py-2 text-xs">
      <p className="font-semibold text-[#ffae00]">{titulo}</p>
      <p className="mt-1">
        {valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} {unidade}
      </p>
    </div>
  );
}

function CartaoIndicador({
  titulo,
  valor,
  detalhe,
  cor,
  onClick,
}: {
  titulo: string;
  valor: string;
  detalhe: string;
  cor: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex min-h-[108px] w-full overflow-hidden rounded-xl border border-border bg-card px-4 py-3 text-left shadow-sm transition hover:border-[#ffae00]/50"
    >
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {titulo}
        </span>
        <span className="mt-1 block text-3xl font-semibold tabular-nums tracking-tight">{valor}</span>
        <span className="mt-1 block text-xs text-muted-foreground">{detalhe}</span>
        <span className="mt-1 block text-[11px] font-medium text-[#e09a00]">
          Clique para ver as avaliações
        </span>
      </span>
      <span
        aria-hidden
        className="absolute top-[14%] right-0 bottom-[14%] w-2.5"
        style={{ background: cor, clipPath: "polygon(0 10%, 100% 0, 100% 100%, 0 90%)" }}
      />
    </button>
  );
}

function BlocoGrafico({
  titulo,
  detalhe,
  children,
  nota,
}: {
  titulo: string;
  detalhe: string;
  children: ReactNode;
  nota?: string;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <h2 className="text-sm font-semibold">{titulo}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{detalhe}</p>
      <div className="mt-3">{children}</div>
      {nota ? <p className="mt-2 text-[11px] text-muted-foreground">{nota}</p> : null}
    </section>
  );
}

function VazioGrafico({ texto = "Nenhuma avaliação neste recorte." }: { texto?: string }) {
  return <p className="py-16 text-center text-sm text-muted-foreground">{texto}</p>;
}

function eixoMesProps(quantidade: number) {
  const inclinado = quantidade > 8;
  return {
    interval: 0 as const,
    angle: inclinado ? -35 : 0,
    textAnchor: (inclinado ? "end" : "middle") as "end" | "middle",
    height: inclinado ? 54 : 28,
    tick: { fontSize: 11, fill: COR_EIXO },
    axisLine: false as const,
    tickLine: false as const,
  };
}

function GraficoColunas({
  pontos,
  cor,
  dataKey,
  unidade,
  decimais,
  dominio,
  onAbrir,
}: {
  pontos: Array<{ chave: string; rotulo: string; total?: number; media?: number }>;
  cor: string;
  dataKey: "total" | "media";
  unidade: string;
  decimais: boolean;
  dominio?: [number, number];
  onAbrir: (chave: string) => void;
}) {
  if (pontos.length === 0) return <VazioGrafico />;
  const eixo = eixoMesProps(pontos.length);
  return (
    <div className="overflow-x-auto">
      <div style={{ width: Math.max(pontos.length * 56, 0), minWidth: "100%", height: 288 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={pontos} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={COR_GRADE} />
            <XAxis dataKey="rotulo" {...eixo} />
            <YAxis
              allowDecimals={decimais}
              domain={dominio}
              tick={{ fontSize: 11, fill: COR_EIXO }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip
              cursor={{ fill: "rgba(255,174,0,0.12)" }}
              content={<TooltipContagem unidade={unidade} />}
            />
            <Bar
              dataKey={dataKey}
              fill={cor}
              radius={[6, 6, 0, 0]}
              maxBarSize={42}
              cursor="pointer"
              onClick={(barra) => {
                const ponto = lerPonto<{ chave?: string; total?: number; media?: number }>(barra);
                if (!ponto || ponto.chave == null) return;
                const valor = dataKey === "media" ? ponto.media : ponto.total;
                if (valor == null || (dataKey === "total" && valor <= 0)) return;
                onAbrir(ponto.chave);
              }}
            >
              <LabelList
                dataKey={dataKey}
                position="top"
                formatter={(valor) =>
                  dataKey === "media"
                    ? formatarMedia(Number(valor ?? 0))
                    : Number(valor ?? 0) > 0
                      ? Number(valor).toLocaleString("pt-BR")
                      : ""
                }
                style={{ fill: COR_EIXO, fontSize: 11, fontWeight: 700 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function GraficoBarras({
  pontos,
  cor,
  dataKey,
  unidade,
  dominio,
  onAbrir,
}: {
  pontos: Array<PontoContagemAvaliacao | PontoMediaAvaliacao>;
  cor: string;
  dataKey: "total" | "media";
  unidade: string;
  dominio?: [number, number];
  onAbrir: (chave: string) => void;
}) {
  if (pontos.length === 0) return <VazioGrafico />;
  const altura = Math.max(220, pontos.length * 32 + 24);
  return (
    <div className="max-h-[28rem] overflow-y-auto">
      <div style={{ height: altura }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={pontos} layout="vertical" margin={{ top: 4, right: 48, left: 8, bottom: 0 }}>
            <CartesianGrid horizontal={false} stroke={COR_GRADE} />
            <XAxis
              type="number"
              allowDecimals={dataKey === "media"}
              domain={dominio}
              tick={{ fontSize: 11, fill: COR_EIXO }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="rotulo"
              width={190}
              tick={{ fontSize: 11, fill: COR_EIXO }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(255,174,0,0.12)" }}
              content={<TooltipContagem unidade={unidade} />}
            />
            <Bar
              dataKey={dataKey}
              fill={cor}
              radius={[0, 6, 6, 0]}
              maxBarSize={22}
              cursor="pointer"
              onClick={(barra) => {
                const bruto = lerPonto<{ chave?: string }>(barra);
                const ponto = pontos.find((item) => item.chave === bruto?.chave);
                if (!ponto) return;
                const valor = dataKey === "media" ? (ponto as PontoMediaAvaliacao).media : (ponto as PontoContagemAvaliacao).total;
                if (valor == null || (dataKey === "total" && valor <= 0)) return;
                onAbrir(ponto.chave);
              }}
            >
              <LabelList
                dataKey={dataKey}
                position="right"
                formatter={(valor) =>
                  dataKey === "media"
                    ? formatarMedia(Number(valor ?? 0))
                    : Number(valor ?? 0) > 0
                      ? Number(valor).toLocaleString("pt-BR")
                      : ""
                }
                style={{ fill: COR_EIXO, fontSize: 11, fontWeight: 700 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ListaAvaliacaoDialog({
  lista,
  onClose,
  onAbrir,
}: {
  lista: ListaAberta | null;
  onClose: () => void;
  onAbrir: (avaliacao: AvaliacaoFornecedor) => void;
}) {
  const linhas = lista?.linhas ?? [];
  return (
    <Dialog open={lista !== null} onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[min(90vh,100dvh)] w-full max-w-6xl flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl"
      >
        <FormModalHeader
          titulo={lista?.titulo ?? "Avaliações"}
          descricao={
            lista ? `${lista.indicador}. Clique na linha para abrir a avaliação.` : undefined
          }
          onClose={onClose}
        />
        <div className="min-h-0 flex-1 overflow-auto">
          <Table bare>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Fornecedor</TableHead>
                <TableHead>Documento</TableHead>
                <TableHead>Aprovado</TableHead>
                <TableHead>Média</TableHead>
                {lista?.coluna ? <TableHead>{lista.coluna}</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((linha) => (
                <TableRow
                  key={linha.id}
                  className="cursor-pointer"
                  onClick={() => onAbrir(linha.avaliacao)}
                >
                  <TableCell className="font-medium text-primary">{linha.codigo}</TableCell>
                  <TableCell>{linha.dataIso ? formatarData(linha.dataIso) : "—"}</TableCell>
                  <TableCell className="max-w-[220px] truncate">{linha.fornecedor}</TableCell>
                  <TableCell>{linha.documento}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        linha.aprovado === false
                          ? "destructive"
                          : linha.aprovado === true
                            ? "default"
                            : "secondary"
                      }
                    >
                      {rotuloAprovado(linha.aprovado)}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{formatarMedia(linha.media)}</TableCell>
                  {lista?.coluna ? (
                    <TableCell>{lista.detalhe ? lista.detalhe(linha) : "—"}</TableCell>
                  ) : null}
                </TableRow>
              ))}
              {linhas.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={lista?.coluna ? 7 : 6} className="py-10 text-center text-muted-foreground">
                    Nenhuma avaliação neste recorte.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
            {linhas.length > 0 && lista ? (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={lista.coluna ? 7 : 6}>{lista.indicador}</TableCell>
                </TableRow>
              </TableFooter>
            ) : null}
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AvaliacaoPainelDashboard({
  avaliacoes,
}: {
  avaliacoes: AvaliacaoFornecedor[];
}) {
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [lista, setLista] = useState<ListaAberta | null>(null);
  const [aberta, setAberta] = useState<AvaliacaoFornecedor | null>(null);
  const modelo = useMemo(
    () => montarPainelAvaliacao(avaliacoes, { inicio, fim }),
    [avaliacoes, fim, inicio]
  );

  function abrir(
    titulo: string,
    linhas: AvaliacaoLinhaPainel[],
    indicador?: string,
    coluna?: string,
    detalhe?: (linha: AvaliacaoLinhaPainel) => string
  ) {
    setLista({
      titulo,
      indicador: indicador ?? `${inteiro(linhas.length)} avaliação(ões)`,
      linhas,
      coluna,
      detalhe,
    });
  }

  function anoDoAtalho(ano: string): boolean {
    return modelo.inicio === `${ano}-01-01` && modelo.fim === `${ano}-12-31`;
  }

  const somaMeses = modelo.porMes.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaFornecedores = modelo.porFornecedor.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaNotas = modelo.porNota.reduce((soma, ponto) => soma + ponto.total, 0);
  const semDefinicao = modelo.total - modelo.aprovados.length - modelo.reprovados.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {inteiro(modelo.total)} avaliações no período. Aprovados e reprovados repartem esse total.
          {semDefinicao > 0 ? ` ${inteiro(semDefinicao)} ainda sem definição de aprovação.` : ""}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
            Início
            <input
              type="date"
              value={inicio}
              max={fim || undefined}
              onChange={(event) => setInicio(event.target.value)}
              className={CLASSE_DATA}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
            Fim
            <input
              type="date"
              value={fim}
              min={inicio || undefined}
              onChange={(event) => setFim(event.target.value)}
              className={CLASSE_DATA}
            />
          </label>
          {inicio || fim ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => {
                setInicio("");
                setFim("");
              }}
            >
              Limpar filtros
            </Button>
          ) : null}
          <div className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Atalhos de período">
            <button
              type="button"
              onClick={() => {
                setInicio("");
                setFim("");
              }}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium",
                !modelo.inicio && !modelo.fim
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Todo o período
            </button>
            {modelo.anos.map((ano) => (
              <button
                key={ano}
                type="button"
                onClick={() => {
                  setInicio(`${ano}-01-01`);
                  setFim(`${ano}-12-31`);
                }}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium",
                  anoDoAtalho(ano)
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {ano}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <CartaoIndicador
          titulo="Avaliações realizadas"
          valor={inteiro(modelo.total)}
          detalhe="Total cadastrado no período"
          cor={COR_AZUL}
          onClick={() => abrir("Avaliações realizadas", modelo.linhas)}
        />
        <CartaoIndicador
          titulo="Fornecedores aprovados"
          valor={inteiro(modelo.aprovados.length)}
          detalhe="Avaliações com aprovação"
          cor={COR_VERDE}
          onClick={() => abrir("Fornecedores aprovados", modelo.aprovados)}
        />
        <CartaoIndicador
          titulo="Fornecedores reprovados"
          valor={inteiro(modelo.reprovados.length)}
          detalhe="Avaliações sem aprovação"
          cor={COR_OURO}
          onClick={() => abrir("Fornecedores reprovados", modelo.reprovados)}
        />
        <CartaoIndicador
          titulo="Nota média"
          valor={formatarMedia(modelo.mediaGeral)}
          detalhe="Média das notas do período"
          cor={COR_ROXO}
          onClick={() =>
            abrir(
              "Nota média",
              modelo.linhas,
              `média ${formatarMedia(modelo.mediaGeral)} em ${inteiro(modelo.linhas.length)} avaliações`
            )
          }
        />
      </div>

      <BlocoGrafico
        titulo="Avaliações ao longo do tempo"
        detalhe="Colunas pelo mês da data da avaliação. Clique na coluna para ver as avaliações."
        nota={
          somaMeses === modelo.total
            ? `Soma das colunas: ${inteiro(somaMeses)}. Fecha com o total de avaliações realizadas.`
            : `Soma das colunas: ${inteiro(somaMeses)}. O total é ${inteiro(modelo.total)}.`
        }
      >
        <GraficoColunas
          pontos={modelo.porMes}
          cor={COR_AZUL}
          dataKey="total"
          unidade="avaliações"
          decimais={false}
          onAbrir={(chave) => {
            const ponto = modelo.porMes.find((item) => item.chave === chave);
            if (!ponto) return;
            abrir(`Avaliações em ${ponto.rotulo}`, ponto.linhas);
          }}
        />
      </BlocoGrafico>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <BlocoGrafico
          titulo="Nota média por mês"
          detalhe="Média das notas no mês da avaliação. Clique na coluna para ver as avaliações."
          nota="A média do rodapé da lista é a mesma da coluna."
        >
          <GraficoColunas
            pontos={modelo.mediaPorMes}
            cor={COR_OURO}
            dataKey="media"
            unidade="de média"
            decimais
            dominio={[0, 5]}
            onAbrir={(chave) => {
              const ponto = modelo.mediaPorMes.find((item) => item.chave === chave);
              if (!ponto) return;
              abrir(
                `Nota média em ${ponto.rotulo}`,
                ponto.linhas,
                `média ${formatarMedia(ponto.media)} em ${inteiro(ponto.linhas.length)} avaliações`
              );
            }}
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Nota média por critério"
          detalhe="Média de cada critério avaliado. Clique na barra para ver as avaliações que receberam aquela nota."
          nota="Entra só a avaliação que tem nota naquele critério. Compromisso aparece quando veio do histórico."
        >
          <GraficoBarras
            pontos={modelo.porCriterio}
            cor={COR_ROXO}
            dataKey="media"
            unidade="de média"
            dominio={[0, 5]}
            onAbrir={(chave) => {
              const ponto = modelo.porCriterio.find((item) => item.chave === chave);
              if (!ponto) return;
              abrir(
                ponto.nome,
                ponto.linhas,
                `média ${formatarMedia(ponto.media)} em ${inteiro(ponto.linhas.length)} avaliações`,
                "Nota",
                (linha) => formatarMedia(linha.notas[ponto.chave] ?? 0)
              );
            }}
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Avaliações por fornecedor"
          detalhe="Ranking pela quantidade de avaliações. Clique na barra para ver as avaliações."
          nota={`Soma das barras: ${inteiro(somaFornecedores)}. ${
            somaFornecedores === modelo.total
              ? "Fecha com o total do período."
              : `O período tem ${inteiro(modelo.total)} avaliações.`
          }`}
        >
          <GraficoBarras
            pontos={modelo.porFornecedor}
            cor={COR_AZUL}
            dataKey="total"
            unidade="avaliações"
            onAbrir={(chave) => {
              const ponto = modelo.porFornecedor.find((item) => item.chave === chave);
              if (!ponto) return;
              abrir(`Fornecedor · ${ponto.chave}`, ponto.linhas);
            }}
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Distribuição das notas"
          detalhe="Quantas avaliações ficaram em cada média. Clique na barra para ver as avaliações."
          nota={`Soma das barras: ${inteiro(somaNotas)}. ${
            somaNotas === modelo.total
              ? "Fecha com o total do período."
              : `O período tem ${inteiro(modelo.total)} avaliações.`
          }`}
        >
          <GraficoBarras
            pontos={modelo.porNota}
            cor={COR_OURO}
            dataKey="total"
            unidade="avaliações"
            onAbrir={(chave) => {
              const ponto = modelo.porNota.find((item) => item.chave === chave);
              if (!ponto) return;
              abrir(`Nota ${ponto.rotulo}`, ponto.linhas);
            }}
          />
        </BlocoGrafico>
      </div>

      <ListaAvaliacaoDialog
        lista={lista}
        onClose={() => setLista(null)}
        onAbrir={setAberta}
      />
      <AvaliacaoDetalheDialog
        avaliacao={aberta}
        open={aberta !== null}
        onOpenChange={(aberto) => {
          if (!aberto) setAberta(null);
        }}
      />
    </div>
  );
}
