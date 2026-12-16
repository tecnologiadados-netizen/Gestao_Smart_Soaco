import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import { rotuloStatusRegistro } from "@qualidade/lib/registros/constants";
import {
  montarPainelRcc,
  rankingTextos,
  type ItemListaRcc,
  type PontoTextoRcc,
  type RccLinhaPainel,
} from "@qualidade/lib/registros/rcc-painel-modelo";
import { formatarData } from "@qualidade/lib/utils/dates";
import { cn } from "@qualidade/lib/utils";
import type { Registro } from "@qualidade/types/registro";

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
  itens: ItemListaRcc[];
  coluna: string;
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

function rotuloBarra(valor: unknown): string {
  const n = Number(valor ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "";
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function lerPonto<T extends object>(entrada: unknown): T | null {
  if (!entrada || typeof entrada !== "object") return null;
  const bruto = entrada as T & { payload?: T };
  if (bruto.payload && typeof bruto.payload === "object") return bruto.payload;
  return entrada as T;
}

function juntar(valores: string[]): string {
  return valores.length > 0 ? valores.join("; ") : "—";
}

function TooltipContagem({
  active,
  payload,
  label,
  unidade,
}: {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: { nome?: string; chave?: string; linhas?: unknown[] } }>;
  label?: string;
  unidade: string;
}) {
  if (!active || !payload?.length) return null;
  const ponto = payload[0]?.payload;
  const chave = ponto?.nome || ponto?.chave || "";
  const titulo =
    chave && !/^\d{4}-\d{2}$/.test(chave) && chave.length > String(label ?? "").length
      ? chave
      : label;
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
  valor: number;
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
        <span className="mt-1 block text-3xl font-semibold tabular-nums tracking-tight">
          {inteiro(valor)}
        </span>
        <span className="mt-1 block text-xs text-muted-foreground">{detalhe}</span>
        <span className="mt-1 block text-[11px] font-medium text-[#e09a00]">
          Clique para ver as RCC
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
  extra,
}: {
  titulo: string;
  detalhe: string;
  children: ReactNode;
  nota?: string;
  extra?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{titulo}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{detalhe}</p>
        </div>
        {extra}
      </div>
      <div className="mt-3">{children}</div>
      {nota ? <p className="mt-2 text-[11px] text-muted-foreground">{nota}</p> : null}
    </section>
  );
}

function VazioGrafico({ texto = "Nenhuma RCC neste recorte." }: { texto?: string }) {
  return <p className="py-16 text-center text-sm text-muted-foreground">{texto}</p>;
}

function FiltroGrupo({
  valor,
  grupos,
  onChange,
}: {
  valor: string;
  grupos: string[];
  onChange: (grupo: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
      Grupo de produto
      <select
        value={valor}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 max-w-56 rounded-lg border border-border bg-background px-2 text-sm text-foreground"
      >
        <option value="">Todos</option>
        {grupos.map((grupo) => (
          <option key={grupo} value={grupo}>
            {grupo}
          </option>
        ))}
      </select>
    </label>
  );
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
  vazio,
  onAbrir,
}: {
  pontos: Array<{ chave: string; rotulo: string; total?: number; media?: number }>;
  cor: string;
  dataKey: "total" | "media";
  unidade: string;
  decimais: boolean;
  vazio?: string;
  onAbrir: (chave: string) => void;
}) {
  if (pontos.length === 0) return <VazioGrafico texto={vazio} />;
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
                  dataKey === "media" ? formatarMedia(Number(valor ?? 0)) : rotuloBarra(valor)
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

function GraficoRanking({
  pontos,
  cor,
  unidade,
  onAbrir,
}: {
  pontos: PontoTextoRcc[];
  cor: string;
  unidade: string;
  onAbrir: (ponto: PontoTextoRcc) => void;
}) {
  if (pontos.length === 0) return <VazioGrafico />;
  const altura = Math.max(220, pontos.length * 32 + 24);
  return (
    <div className="max-h-[28rem] overflow-y-auto">
    <div style={{ height: altura }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={pontos} layout="vertical" margin={{ top: 4, right: 36, left: 8, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke={COR_GRADE} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fontSize: 11, fill: COR_EIXO }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="rotulo"
            width={176}
            tick={{ fontSize: 11, fill: COR_EIXO }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,174,0,0.12)" }}
            content={<TooltipContagem unidade={unidade} />}
          />
          <Bar
            dataKey="total"
            fill={cor}
            radius={[0, 6, 6, 0]}
            maxBarSize={22}
            cursor="pointer"
            onClick={(barra) => {
              const bruto = lerPonto<{ nome?: string; rotulo?: string }>(barra);
              const ponto =
                pontos.find((item) => bruto?.nome && item.nome === bruto.nome) ??
                pontos.find((item) => bruto?.rotulo && item.rotulo === bruto.rotulo);
              if (!ponto || ponto.total <= 0) return;
              onAbrir(ponto);
            }}
          >
            <LabelList
              dataKey="total"
              position="right"
              formatter={(valor) => rotuloBarra(valor)}
              style={{ fill: COR_EIXO, fontSize: 11, fontWeight: 700 }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
    </div>
  );
}

function ListaRccDialog({
  lista,
  onClose,
  onAbrirRegistro,
}: {
  lista: ListaAberta | null;
  onClose: () => void;
  onAbrirRegistro: (id: string) => void;
}) {
  const itens = lista?.itens ?? [];
  return (
    <Dialog open={lista !== null} onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[min(90vh,100dvh)] w-full max-w-6xl flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl"
      >
        <FormModalHeader
          titulo={lista?.titulo ?? "RCC"}
          descricao={
            lista ? `${lista.indicador}. Clique na linha para abrir a RCC.` : undefined
          }
          onClose={onClose}
        />
        <div className="min-h-0 flex-1 overflow-auto">
          <Table bare>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Cidade</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Grupo</TableHead>
                {lista?.coluna ? <TableHead>{lista.coluna}</TableHead> : null}
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {itens.map((item, indice) => (
                <TableRow
                  key={`${item.linha.id}-${indice}`}
                  className="cursor-pointer"
                  onClick={() => onAbrirRegistro(item.linha.id)}
                >
                  <TableCell className="font-medium text-primary">{item.linha.codigo}</TableCell>
                  <TableCell>
                    {item.linha.dataIso ? formatarData(item.linha.dataIso) : "—"}
                  </TableCell>
                  <TableCell className="max-w-[140px] truncate">{item.linha.cidade}</TableCell>
                  <TableCell className="max-w-[180px] truncate">{item.linha.cliente}</TableCell>
                  <TableCell className="max-w-[160px] truncate">{item.linha.grupo}</TableCell>
                  {lista?.coluna ? (
                    <TableCell className="max-w-[220px] truncate">{item.detalhe || "—"}</TableCell>
                  ) : null}
                  <TableCell>
                    <Badge variant={item.linha.status === "encerrado" ? "secondary" : "default"}>
                      {rotuloStatusRegistro({
                        tipo: "rcc",
                        status: item.linha.status,
                        rcc: { cancelada: item.linha.cancelada },
                      })}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
              {itens.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={lista?.coluna ? 7 : 6} className="py-10 text-center text-muted-foreground">
                    Nenhuma RCC neste recorte.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
            {itens.length > 0 ? (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={lista?.coluna ? 7 : 6}>{lista?.indicador}</TableCell>
                </TableRow>
              </TableFooter>
            ) : null}
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function itensDaLinha(linhas: RccLinhaPainel[], detalhe: (linha: RccLinhaPainel) => string): ItemListaRcc[] {
  return linhas.map((linha) => ({ linha, detalhe: detalhe(linha) }));
}

export function RccPainelDashboard({
  registros,
  onAbrirRegistro,
}: {
  registros: Registro[];
  onAbrirRegistro: (id: string) => void;
}) {
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [grupoProblema, setGrupoProblema] = useState("");
  const [grupoServico, setGrupoServico] = useState("");
  const [lista, setLista] = useState<ListaAberta | null>(null);
  const modelo = useMemo(
    () => montarPainelRcc(registros, { inicio, fim }),
    [fim, inicio, registros]
  );
  const problemas = useMemo(
    () => rankingTextos(modelo.linhas, (linha) => linha.problemas, grupoProblema),
    [grupoProblema, modelo.linhas]
  );
  const servicos = useMemo(
    () => rankingTextos(modelo.linhas, (linha) => linha.servicos, grupoServico),
    [grupoServico, modelo.linhas]
  );
  const causas = useMemo(
    () => rankingTextos(modelo.linhas, (linha) => linha.causas),
    [modelo.linhas]
  );

  useEffect(() => {
    if (grupoProblema && !modelo.grupos.includes(grupoProblema)) setGrupoProblema("");
    if (grupoServico && !modelo.grupos.includes(grupoServico)) setGrupoServico("");
  }, [grupoProblema, grupoServico, modelo.grupos]);

  function abrirItens(
    titulo: string,
    itens: ItemListaRcc[],
    coluna: string,
    indicador?: string
  ) {
    setLista({
      titulo,
      indicador: indicador ?? `${inteiro(itens.length)} registro(s)`,
      itens,
      coluna,
    });
  }

  function abrirLinhas(titulo: string, linhas: RccLinhaPainel[], coluna: string, detalhe: (linha: RccLinhaPainel) => string) {
    abrirItens(titulo, itensDaLinha(linhas, detalhe), coluna);
  }

  function anoDoAtalho(ano: string): boolean {
    return modelo.inicio === `${ano}-01-01` && modelo.fim === `${ano}-12-31`;
  }

  const somaMeses = modelo.porMes.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaCidades = modelo.porCidade.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaGrupos = modelo.porGrupo.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaProblemas = problemas.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaServicos = servicos.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaCausas = causas.reduce((soma, ponto) => soma + ponto.total, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {inteiro(modelo.total)} reclamações cadastradas no período. Em andamento e fechadas
          repartem esse total.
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <CartaoIndicador
          titulo="Reclamações abertas"
          valor={modelo.total}
          detalhe="Total cadastrado no período"
          cor={COR_AZUL}
          onClick={() =>
            abrirLinhas(
              "Reclamações abertas",
              modelo.linhas,
              "Problema",
              (linha) => juntar(linha.problemas)
            )
          }
        />
        <CartaoIndicador
          titulo="Reclamações em andamento"
          valor={modelo.emAndamento.length}
          detalhe="Ainda não fechadas"
          cor={COR_OURO}
          onClick={() =>
            abrirLinhas(
              "Reclamações em andamento",
              modelo.emAndamento,
              "Problema",
              (linha) => juntar(linha.problemas)
            )
          }
        />
        <CartaoIndicador
          titulo="Reclamações fechadas"
          valor={modelo.fechadas.length}
          detalhe={
            modelo.fechadas.some((linha) => linha.cancelada)
              ? "Fechadas, incluindo as canceladas"
              : "Fechadas"
          }
          cor={COR_VERDE}
          onClick={() =>
            abrirLinhas(
              "Reclamações fechadas",
              modelo.fechadas,
              "Problema",
              (linha) => juntar(linha.problemas)
            )
          }
        />
      </div>

      <BlocoGrafico
        titulo="Reclamações ao longo do tempo"
        detalhe="Colunas pelo mês do registro da reclamação. Clique na coluna para ver as RCC."
        nota={
          somaMeses === modelo.total
            ? `Soma das colunas: ${inteiro(somaMeses)}. Fecha com o total de reclamações abertas.`
            : `Soma das colunas: ${inteiro(somaMeses)}. O total é ${inteiro(modelo.total)}.`
        }
      >
        <GraficoColunas
          pontos={modelo.porMes}
          cor={COR_AZUL}
          dataKey="total"
          unidade="RCC"
          decimais={false}
          onAbrir={(chave) => {
            const ponto = modelo.porMes.find((item) => item.chave === chave);
            if (!ponto) return;
            abrirLinhas(`Reclamações em ${ponto.rotulo}`, ponto.linhas, "Cidade", (linha) => linha.cidade);
          }}
        />
      </BlocoGrafico>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <BlocoGrafico
          titulo="Reclamações por cidade"
          detalhe="Ranking pela cidade do cliente. Clique na barra para ver as RCC."
          nota={`Soma das barras: ${inteiro(somaCidades)}. ${
            somaCidades === modelo.total
              ? "Fecha com o total do período."
              : `O período tem ${inteiro(modelo.total)} RCC.`
          }`}
        >
          <GraficoRanking
            pontos={modelo.porCidade}
            cor={COR_AZUL}
            unidade="RCC"
            onAbrir={(ponto) =>
              abrirItens(`Cidade · ${ponto.nome}`, ponto.itens, "Cidade")
            }
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Tempo médio de atendimento por mês"
          detalhe="Média de dias entre o registro e o fechamento, no mês em que a RCC fechou. Clique na coluna para ver as RCC."
          nota="Entram só as RCC finalizadas, com as duas datas. As canceladas ficam de fora."
        >
          <GraficoColunas
            pontos={modelo.mediaPorMes}
            cor={COR_OURO}
            dataKey="media"
            unidade="dias"
            decimais
            vazio="Nenhuma RCC finalizada com as duas datas neste recorte."
            onAbrir={(chave) => {
              const ponto = modelo.mediaPorMes.find((item) => item.chave === chave);
              if (!ponto) return;
              abrirItens(
                `Atendimento em ${ponto.rotulo}`,
                ponto.linhas.map((linha) => ({
                  linha,
                  detalhe:
                    linha.dias === null
                      ? "—"
                      : `${inteiro(linha.dias)} ${linha.dias === 1 ? "dia" : "dias"}`,
                })),
                "Dias",
                `média ${formatarMedia(ponto.media)} dias em ${inteiro(ponto.linhas.length)} RCC`
              );
            }}
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Assistências por grupo de produto"
          detalhe="Cada serviço realizado conta uma assistência. Clique na barra para ver a lista."
          nota={`Soma das barras: ${inteiro(somaGrupos)} assistências.`}
        >
          <GraficoRanking
            pontos={modelo.porGrupo}
            cor={COR_OURO}
            unidade="assistências"
            onAbrir={(ponto) =>
              abrirItens(`Assistências · ${ponto.nome}`, ponto.itens, "Serviço")
            }
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Causas das assistências"
          detalhe="Ranking das causas informadas na análise. Clique na barra para ver as RCC."
          nota={`Soma das barras: ${inteiro(somaCausas)} causas.`}
        >
          <GraficoRanking
            pontos={causas}
            cor={COR_VERDE}
            unidade="RCC"
            onAbrir={(ponto) => abrirItens(`Causa · ${ponto.nome}`, ponto.itens, "Causa")}
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Principais problemas"
          detalhe="Ranking da categoria da reclamação. O filtro de grupo vale só para este gráfico."
          nota={`Soma das barras: ${inteiro(somaProblemas)} problemas${
            grupoProblema ? ` em ${grupoProblema}` : ""
          }.`}
          extra={
            <FiltroGrupo valor={grupoProblema} grupos={modelo.grupos} onChange={setGrupoProblema} />
          }
        >
          <GraficoRanking
            pontos={problemas}
            cor={COR_ROXO}
            unidade="reclamações"
            onAbrir={(ponto) => abrirItens(`Problema · ${ponto.nome}`, ponto.itens, "Problema")}
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Principais serviços realizados"
          detalhe="Ranking do serviço da assistência. O filtro de grupo vale só para este gráfico."
          nota={`Soma das barras: ${inteiro(somaServicos)} serviços${
            grupoServico ? ` em ${grupoServico}` : ""
          }.`}
          extra={
            <FiltroGrupo valor={grupoServico} grupos={modelo.grupos} onChange={setGrupoServico} />
          }
        >
          <GraficoRanking
            pontos={servicos}
            cor={COR_AZUL}
            unidade="serviços"
            onAbrir={(ponto) => abrirItens(`Serviço · ${ponto.nome}`, ponto.itens, "Serviço")}
          />
        </BlocoGrafico>
      </div>

      <ListaRccDialog
        lista={lista}
        onClose={() => setLista(null)}
        onAbrirRegistro={onAbrirRegistro}
      />
    </div>
  );
}
