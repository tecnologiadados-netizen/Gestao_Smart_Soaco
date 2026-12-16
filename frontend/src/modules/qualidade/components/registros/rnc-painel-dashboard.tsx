import { useMemo, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  formatarQuantidade,
  montarPainelRnc,
  type PainelRncModelo,
  type PontoContagem,
  type PontoRetrabalho,
  type RncLinhaPainel,
} from "@qualidade/lib/registros/rnc-painel-modelo";
import { formatarData } from "@qualidade/lib/utils/dates";
import { cn } from "@qualidade/lib/utils";
import type { Registro } from "@qualidade/types/registro";

const COR_AZUL = "#4c6ef5";
const COR_OURO = "#ffae00";
const COR_VERDE = "#2ecc71";
const COR_EIXO = "#94a3b8";
const COR_GRADE = "rgba(148,163,184,0.18)";

const CORES_ACAO = [
  "#4c6ef5",
  "#ffae00",
  "#2ecc71",
  "#e74c3c",
  "#7950f2",
  "#22b8cf",
  "#f06595",
  "#fab005",
];

const tooltipStyle = {
  background: "#1a2332",
  border: "1px solid rgba(255,174,0,0.55)",
  borderRadius: 8,
  color: "#f3f6fa",
  boxShadow: "0 12px 30px rgba(0,0,0,0.28)",
};

type ListaAberta = {
  titulo: string;
  indicador: string;
  linhas: RncLinhaPainel[];
  somarRetrabalho: boolean;
};

function inteiro(valor: number): string {
  return valor.toLocaleString("pt-BR");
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

function ordenarLista(linhas: RncLinhaPainel[]): RncLinhaPainel[] {
  return [...linhas].sort((a, b) => {
    if (a.dataIso !== b.dataIso) return a.dataIso < b.dataIso ? 1 : -1;
    return b.codigo.localeCompare(a.codigo, "pt-BR");
  });
}

function TooltipContagem({
  active,
  payload,
  label,
  unidade,
}: {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: { rnc?: number; chave?: string } }>;
  label?: string;
  unidade: string;
}) {
  if (!active || !payload?.length) return null;
  const valor = Number(payload[0]?.value ?? 0);
  const ponto = payload[0]?.payload;
  const chave = ponto?.chave ?? "";
  const titulo =
    chave && !/^\d{4}-\d{2}$/.test(chave) && chave.length > String(label ?? "").length
      ? chave
      : label;
  return (
    <div style={tooltipStyle} className="px-3 py-2 text-xs">
      <p className="font-semibold text-[#ffae00]">{titulo}</p>
      <p className="mt-1">
        {valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {unidade}
      </p>
      {typeof ponto?.rnc === "number" ? (
        <p className="text-[#9aa3b2]">{inteiro(ponto.rnc)} RNC</p>
      ) : null}
    </div>
  );
}

function TooltipAcoes({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const itens = payload.filter((item) => Number(item.value ?? 0) > 0);
  const total = itens.reduce((soma, item) => soma + Number(item.value ?? 0), 0);
  return (
    <div style={tooltipStyle} className="px-3 py-2 text-xs">
      <p className="font-semibold text-[#ffae00]">{label}</p>
      <ul className="mt-1 space-y-0.5">
        {itens.map((item) => (
          <li key={item.name} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block size-2 rounded-full"
                style={{ background: item.color }}
              />
              {item.name}
            </span>
            <span className="tabular-nums">{inteiro(Number(item.value ?? 0))}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 border-t border-white/10 pt-1 text-[#9aa3b2]">
        {inteiro(total)} ações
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
          Clique para ver as RNC
        </span>
      </span>
      <span
        aria-hidden
        className="absolute top-[14%] right-0 bottom-[14%] w-2.5"
        style={{
          background: cor,
          clipPath: "polygon(0 10%, 100% 0, 100% 100%, 0 90%)",
        }}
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

function VazioGrafico() {
  return (
    <p className="py-16 text-center text-sm text-muted-foreground">
      Nenhuma RNC neste recorte.
    </p>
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

function GraficoMeses({
  pontos,
  cor,
  unidade,
  onAbrir,
}: {
  pontos: Array<PontoContagem | PontoRetrabalho>;
  cor: string;
  unidade: string;
  onAbrir: (ponto: PontoContagem | PontoRetrabalho) => void;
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
              allowDecimals={unidade !== "RNC"}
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
              dataKey="total"
              fill={cor}
              radius={[6, 6, 0, 0]}
              maxBarSize={42}
              cursor="pointer"
              onClick={(barra) => {
                const ponto = lerPonto<PontoContagem | PontoRetrabalho>(barra);
                if (!ponto || ponto.total <= 0) return;
                onAbrir(ponto);
              }}
            >
              <LabelList
                dataKey="total"
                position="top"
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

function GraficoSetores({
  pontos,
  cor,
  onAbrir,
}: {
  pontos: PontoContagem[];
  cor: string;
  onAbrir: (ponto: PontoContagem) => void;
}) {
  if (pontos.length === 0) return <VazioGrafico />;
  const dados = pontos;
  const altura = Math.max(220, dados.length * 32 + 24);
  return (
    <div style={{ height: altura }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={dados}
          layout="vertical"
          margin={{ top: 4, right: 36, left: 8, bottom: 0 }}
        >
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
            width={168}
            tick={{ fontSize: 11, fill: COR_EIXO }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,174,0,0.12)" }}
            content={<TooltipContagem unidade="RNC" />}
          />
          <Bar
            dataKey="total"
            fill={cor}
            radius={[0, 6, 6, 0]}
            maxBarSize={22}
            cursor="pointer"
            onClick={(barra) => {
              const ponto = lerPonto<PontoContagem>(barra);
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
            {dados.map((ponto) => (
              <Cell key={ponto.chave} fill={cor} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function GraficoAcoes({
  modelo,
  onAbrir,
}: {
  modelo: PainelRncModelo;
  onAbrir: (titulo: string, linhas: RncLinhaPainel[]) => void;
}) {
  if (modelo.porAcaoMes.length === 0) return <VazioGrafico />;
  const dados = modelo.porAcaoMes.map((ponto) => ({
    chave: ponto.chave,
    rotulo: ponto.rotulo,
    ...ponto.valores,
  }));
  const eixo = eixoMesProps(dados.length);
  const ultima = modelo.acoes[modelo.acoes.length - 1];
  return (
    <div className="overflow-x-auto">
      <div style={{ width: Math.max(dados.length * 64, 0), minWidth: "100%", height: 300 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={COR_GRADE} />
            <XAxis dataKey="rotulo" {...eixo} />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: COR_EIXO }}
              axisLine={false}
              tickLine={false}
              width={40}
            />
            <Tooltip cursor={{ fill: "rgba(255,174,0,0.12)" }} content={<TooltipAcoes />} />
            {modelo.acoes.map((acao, indice) => (
              <Bar
                key={acao}
                dataKey={acao}
                name={acao}
                stackId="acoes"
                fill={CORES_ACAO[indice % CORES_ACAO.length]}
                radius={acao === ultima ? [6, 6, 0, 0] : undefined}
                maxBarSize={42}
                cursor="pointer"
                onClick={(barra) => {
                  const ponto = lerPonto<{ chave?: string; rotulo?: string }>(barra);
                  if (!ponto || ponto.chave == null) return;
                  const origem = modelo.porAcaoMes.find((item) => item.chave === ponto.chave);
                  const linhas = origem?.linhasPorAcao[acao] ?? [];
                  if (linhas.length === 0) return;
                  onAbrir(`${acao} · ${ponto.rotulo ?? origem?.rotulo ?? ""}`, linhas);
                }}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {modelo.acoes.map((acao, indice) => (
          <span key={acao} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block size-2 rounded-full"
              style={{ background: CORES_ACAO[indice % CORES_ACAO.length] }}
            />
            {acao}
          </span>
        ))}
      </div>
    </div>
  );
}

function ListaRncDialog({
  lista,
  onClose,
  onAbrirRegistro,
}: {
  lista: ListaAberta | null;
  onClose: () => void;
  onAbrirRegistro: (id: string) => void;
}) {
  const linhas = useMemo(
    () => (lista ? ordenarLista(lista.linhas) : []),
    [lista]
  );
  const soma = linhas.reduce((total, linha) => total + linha.quantidadeRetrabalho, 0);

  return (
    <Dialog open={lista !== null} onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[min(90vh,100dvh)] w-full max-w-6xl flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl"
      >
        <FormModalHeader
          titulo={lista?.titulo ?? "RNC"}
          descricao={
            lista
              ? `${lista.indicador}. Clique na linha para abrir a RNC.`
              : undefined
          }
          onClose={onClose}
        />
        <div className="min-h-0 flex-1 overflow-auto">
          <Table bare>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Setor de ocorrência</TableHead>
                <TableHead>Setor de detecção</TableHead>
                <TableHead>Ação imediata</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead className="text-right">Quantidade</TableHead>
                <TableHead>Responsável</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((linha) => (
                <TableRow
                  key={linha.id}
                  className="cursor-pointer"
                  onClick={() => onAbrirRegistro(linha.id)}
                >
                  <TableCell className="font-medium text-primary">{linha.codigo}</TableCell>
                  <TableCell>{linha.dataIso ? formatarData(linha.dataIso) : "—"}</TableCell>
                  <TableCell className="max-w-[160px] truncate">{linha.setorOcorrencia}</TableCell>
                  <TableCell className="max-w-[160px] truncate">{linha.setorDeteccao}</TableCell>
                  <TableCell className="max-w-[180px] truncate">{linha.acaoImediata}</TableCell>
                  <TableCell className="max-w-[220px] truncate">{linha.produto}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {lista?.somarRetrabalho
                      ? formatarQuantidade(linha.quantidadeRetrabalho)
                      : linha.quantidade > 0
                        ? formatarQuantidade(linha.quantidade)
                        : "—"}
                  </TableCell>
                  <TableCell className="max-w-[180px] truncate">{linha.responsavel}</TableCell>
                  <TableCell>
                    <Badge
                      variant={linha.status === "encerrado" ? "secondary" : "default"}
                    >
                      {rotuloStatusRegistro({ tipo: "rnc", status: linha.status })}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
              {linhas.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                    Nenhuma RNC neste recorte.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
            {linhas.length > 0 ? (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={9}>
                    {inteiro(linhas.length)} RNC
                    {lista?.somarRetrabalho
                      ? ` · quantidade ${formatarQuantidade(soma)}`
                      : ""}
                  </TableCell>
                </TableRow>
              </TableFooter>
            ) : null}
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RncPainelDashboard({
  registros,
  onAbrirRegistro,
}: {
  registros: Registro[];
  onAbrirRegistro: (id: string) => void;
}) {
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [lista, setLista] = useState<ListaAberta | null>(null);
  const modelo = useMemo(
    () => montarPainelRnc(registros, { inicio, fim }),
    [fim, inicio, registros]
  );

  function abrirContagem(titulo: string, linhas: RncLinhaPainel[]) {
    setLista({
      titulo,
      indicador: `${inteiro(linhas.length)} RNC`,
      linhas,
      somarRetrabalho: false,
    });
  }

  function abrirRetrabalho(ponto: PontoRetrabalho) {
    setLista({
      titulo: `Produtos retrabalhados · ${ponto.rotulo}`,
      indicador: `${formatarQuantidade(ponto.total)} unidades em ${inteiro(ponto.rnc)} RNC`,
      linhas: ponto.linhas,
      somarRetrabalho: true,
    });
  }

  const somaMeses = modelo.porMes.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaOcorrencia = modelo.porOcorrencia.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaDeteccao = modelo.porDeteccao.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaAcoes = modelo.porAcaoMes.reduce((soma, ponto) => soma + ponto.total, 0);
  const somaRetrabalho = modelo.porRetrabalho.reduce((soma, ponto) => soma + ponto.total, 0);

  const notaMeses =
    somaMeses === modelo.total
      ? `Soma das colunas: ${inteiro(somaMeses)}. Fecha com o total de RNC abertas.`
      : `Soma das colunas: ${inteiro(somaMeses)}. O total de RNC abertas é ${inteiro(modelo.total)}.`;

  function anoDoAtalho(ano: string): boolean {
    return modelo.inicio === `${ano}-01-01` && modelo.fim === `${ano}-12-31`;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {inteiro(modelo.total)} RNC cadastradas no período. Em andamento e fechadas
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
              className="h-8 rounded-lg border border-border bg-background px-2 text-sm text-foreground [color-scheme:light] dark:[color-scheme:dark]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
            Fim
            <input
              type="date"
              value={fim}
              min={inicio || undefined}
              onChange={(event) => setFim(event.target.value)}
              className="h-8 rounded-lg border border-border bg-background px-2 text-sm text-foreground [color-scheme:light] dark:[color-scheme:dark]"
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
          <div
            className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1"
            role="group"
            aria-label="Atalhos de período"
          >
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
          titulo="RNC abertas"
          valor={modelo.abertas.length}
          detalhe="Total cadastrado no período"
          cor={COR_AZUL}
          onClick={() => abrirContagem("RNC abertas", modelo.abertas)}
        />
        <CartaoIndicador
          titulo="RNC em andamento"
          valor={modelo.emAndamento.length}
          detalhe="Ainda não finalizadas"
          cor={COR_OURO}
          onClick={() => abrirContagem("RNC em andamento", modelo.emAndamento)}
        />
        <CartaoIndicador
          titulo="RNC fechadas"
          valor={modelo.fechadas.length}
          detalhe="Finalizadas"
          cor={COR_VERDE}
          onClick={() => abrirContagem("RNC fechadas", modelo.fechadas)}
        />
      </div>

      <BlocoGrafico
        titulo="RNC ao longo do tempo"
        detalhe="Colunas pelo mês da data de ocorrência. Clique na coluna para ver as RNC."
        nota={notaMeses}
      >
        <GraficoMeses
          pontos={modelo.porMes}
          cor={COR_AZUL}
          unidade="RNC"
          onAbrir={(ponto) => abrirContagem(`RNC em ${ponto.rotulo}`, ponto.linhas)}
        />
      </BlocoGrafico>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <BlocoGrafico
          titulo="RNC por setor de ocorrência"
          detalhe="Uma barra por setor. Clique para ver as RNC daquele setor."
          nota={`Soma das barras: ${inteiro(somaOcorrencia)}. ${
            somaOcorrencia === modelo.total
              ? "Fecha com o total do período."
              : `O período tem ${inteiro(modelo.total)} RNC.`
          }`}
        >
          <GraficoSetores
            pontos={modelo.porOcorrencia}
            cor={COR_AZUL}
            onAbrir={(ponto) =>
              abrirContagem(`Ocorrência · ${ponto.chave}`, ponto.linhas)
            }
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="RNC por setor de detecção"
          detalhe="Uma barra por setor. Clique para ver as RNC daquele setor."
          nota={`Soma das barras: ${inteiro(somaDeteccao)}. ${
            somaDeteccao === modelo.total
              ? "Fecha com o total do período."
              : `O período tem ${inteiro(modelo.total)} RNC.`
          }`}
        >
          <GraficoSetores
            pontos={modelo.porDeteccao}
            cor={COR_OURO}
            onAbrir={(ponto) =>
              abrirContagem(`Detecção · ${ponto.chave}`, ponto.linhas)
            }
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Ações imediatas por mês"
          detalhe="Cada coluna empilha o tipo de ação imediata. Clique no trecho colorido para ver só aquelas RNC."
          nota={
            modelo.semAcao > 0
              ? `Soma das colunas: ${inteiro(somaAcoes)} ações. ${inteiro(modelo.semAcao)} RNC sem ação imediata ficam de fora.`
              : `Soma das colunas: ${inteiro(somaAcoes)} ações. Fecha com as RNC que têm ação imediata.`
          }
        >
          <GraficoAcoes
            modelo={modelo}
            onAbrir={(titulo, linhas) => abrirContagem(titulo, linhas)}
          />
        </BlocoGrafico>
        <BlocoGrafico
          titulo="Produtos retrabalhados por mês"
          detalhe="Soma da quantidade informada nas RNC com ação imediata Retrabalhar. Sem quantidade, a RNC conta 1. Clique na coluna para ver a lista."
          nota={
            modelo.porRetrabalho.length > 0
              ? `Soma das colunas: ${formatarQuantidade(somaRetrabalho)} unidades.`
              : undefined
          }
        >
          <GraficoMeses
            pontos={modelo.porRetrabalho}
            cor={COR_OURO}
            unidade="unidades"
            onAbrir={(ponto) => abrirRetrabalho(ponto as PontoRetrabalho)}
          />
        </BlocoGrafico>
      </div>

      <ListaRncDialog
        lista={lista}
        onClose={() => setLista(null)}
        onAbrirRegistro={onAbrirRegistro}
      />
    </div>
  );
}
