import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GestaoEntradasRetorno, SituacaoRetornoNota } from '../../api/gestaoEntradas';

const COR_ANDAMENTO = '#FBBF24';
const COR_CONCLUIDO = '#34D399';
const COR_CANCELADO = '#94A3B8';
const COR_SEM_STATUS = '#A78BFA';
const COR_LEAD = '#5C92D6';

const SITUACAO_LABEL: Record<SituacaoRetornoNota, string> = {
  em_andamento: 'Parada no Otimiza',
  aguardando_conferencia: 'Chamado encerrado, Double Check aberto',
  finalizada: 'Voltou e foi conferida',
};

type ListaAberta =
  | { tipo: 'situacao'; situacao: SituacaoRetornoNota; titulo: string }
  | { tipo: 'campo'; campo: string; titulo: string }
  | { tipo: 'faixa'; chave: string; titulo: string }
  | { tipo: 'lead'; chave: string; titulo: string };

function fmtNum(n: number | null | undefined, digitos = 0): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('pt-BR', {
    maximumFractionDigits: digitos,
    minimumFractionDigits: digitos > 0 ? Math.min(digitos, 1) : 0,
  });
}

function fmtDuracao(horas: number | null | undefined): string {
  if (horas == null || !Number.isFinite(horas)) return '—';
  if (horas < 48) return `${fmtNum(horas, 1)} h`;
  return `${fmtNum(horas / 24, 1)} dias`;
}

function fmtDataBr(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function fmtQuando(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function linhaDoClique<T extends { chave?: string; campo?: string; label?: string }>(row: unknown): T {
  if (!row || typeof row !== 'object') return {} as T;
  const obj = row as T & { payload?: T };
  return obj.payload?.campo || obj.payload?.chave ? obj.payload : obj;
}

function textoOrigem(origem: GestaoEntradasRetorno['leadTime']['origemInicio']): string {
  if (origem === 'entrada') {
    return 'Da hora da entrada no Nomus até a conferência do Double Check.';
  }
  if (origem === 'criacao') {
    return 'A data de entrada no Nomus não traz a hora. A duração vai da criação do documento até a conferência do Double Check.';
  }
  if (origem === 'mista') {
    return 'Quando a entrada traz hora, ela é o início. Sem hora, vale a criação do documento até a conferência.';
  }
  return 'Sem conferência fechada no período, não há duração para medir.';
}

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid rgba(148,163,184,0.25)',
  background: '#161822',
  color: '#f8fafc',
  boxShadow: '0 12px 30px rgba(0,0,0,0.3)',
};

function ResumoClicavel({
  valor,
  titulo,
  detalhe,
  cor,
  onClick,
}: {
  valor: string;
  titulo: string;
  detalhe: string;
  cor: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 text-left transition hover:border-slate-300 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
      onClick={onClick}
    >
      <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{titulo}</span>
      <span className="mt-1 block text-2xl font-semibold tabular-nums" style={{ color: cor }}>
        {valor}
      </span>
      <span className="mt-0.5 block text-xs text-slate-500">{detalhe}</span>
    </button>
  );
}

function ListaNotas({
  lista,
  onClose,
}: {
  lista: ListaAberta & { retorno: GestaoEntradasRetorno };
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const linhasOtimiza =
    lista.tipo === 'lead'
      ? []
      : lista.retorno.notas.filter((nota) => {
          if (lista.tipo === 'situacao') return nota.situacao === lista.situacao;
          if (lista.tipo === 'campo') return nota.campos.includes(lista.campo);
          if (lista.chave === '1') return nota.chamadosDistintos <= 1;
          if (lista.chave === '2') return nota.chamadosDistintos === 2;
          return nota.chamadosDistintos >= 3;
        });
  const linhasLead =
    lista.tipo === 'lead' ? lista.retorno.leadTime.notas.filter((nota) => nota.faixa === lista.chave) : [];
  const qtde = lista.tipo === 'lead' ? linhasLead.length : linhasOtimiza.length;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ge-retorno-titulo"
        className="relative flex h-[min(86vh,760px)] w-[min(96vw,1100px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-xl dark:border-white/10 dark:bg-[#161822]"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <div>
            <h2 id="ge-retorno-titulo" className="text-base font-semibold text-slate-800 dark:text-slate-100">
              {lista.titulo}
            </h2>
            <p className="text-xs text-slate-500">
              {qtde} {qtde === 1 ? 'nota' : 'notas'}
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-white dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            onClick={onClose}
          >
            Fechar
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {qtde === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Nenhuma nota neste recorte.</p>
          ) : (
            <table className="w-full min-w-[720px] border-separate border-spacing-y-1 text-left text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-1 font-medium">NF</th>
                  <th className="px-2 py-1 font-medium">Fornecedor</th>
                  <th className="px-2 py-1 font-medium">Entrada</th>
                  {lista.tipo === 'lead' ? (
                    <>
                      <th className="px-2 py-1 font-medium">Conferência</th>
                      <th className="px-2 py-1 font-medium">Duração</th>
                    </>
                  ) : (
                    <>
                      <th className="px-2 py-1 font-medium">Campos</th>
                      <th className="px-2 py-1 font-medium">Chamados</th>
                      <th className="px-2 py-1 font-medium">Situação</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {lista.tipo === 'lead'
                  ? linhasLead.map((nota) => (
                      <tr key={nota.idDocumento} className="bg-white dark:bg-white/[0.03]">
                        <td className="rounded-l-lg px-2 py-2 font-medium text-slate-800 dark:text-slate-100">
                          {nota.numeroDocumentoFiscal || nota.idDocumento}
                        </td>
                        <td className="px-2 py-2 text-slate-600 dark:text-slate-300">{nota.nomeParceiro || '—'}</td>
                        <td className="px-2 py-2 tabular-nums text-slate-600 dark:text-slate-300">
                          {fmtDataBr(nota.dataEntrada)}
                        </td>
                        <td className="px-2 py-2 tabular-nums text-slate-600 dark:text-slate-300">
                          {fmtQuando(nota.conferidoEm)}
                        </td>
                        <td className="rounded-r-lg px-2 py-2 tabular-nums text-slate-800 dark:text-slate-100">
                          {fmtDuracao(nota.leadTimeHoras)}
                        </td>
                      </tr>
                    ))
                  : linhasOtimiza.map((nota) => (
                      <tr key={nota.idDocumento} className="bg-white dark:bg-white/[0.03]">
                        <td className="rounded-l-lg px-2 py-2 font-medium text-slate-800 dark:text-slate-100">
                          {nota.numeroDocumentoFiscal || nota.idDocumento}
                        </td>
                        <td className="px-2 py-2 text-slate-600 dark:text-slate-300">{nota.nomeParceiro || '—'}</td>
                        <td className="px-2 py-2 tabular-nums text-slate-600 dark:text-slate-300">
                          {fmtDataBr(nota.dataEntrada)}
                        </td>
                        <td className="px-2 py-2 text-slate-600 dark:text-slate-300">{nota.campoLabels.join(', ')}</td>
                        <td className="px-2 py-2 tabular-nums text-slate-800 dark:text-slate-100">
                          {fmtNum(nota.chamadosDistintos)}
                        </td>
                        <td className="rounded-r-lg px-2 py-2 text-slate-600 dark:text-slate-300">
                          {SITUACAO_LABEL[nota.situacao]}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function GestaoEntradasRetornoPainel({ retorno }: { retorno: GestaoEntradasRetorno }) {
  const [lista, setLista] = useState<ListaAberta | null>(null);
  const campos = retorno.porCampo.filter((campo) => campo.chamados > 0);
  const alturaCampos = Math.max(220, campos.length * 52 + 36);
  const temLead = retorno.leadTime.amostras > 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-[linear-gradient(180deg,rgba(22,26,40,0.96),rgba(12,14,22,0.96))]">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Retorno para ajustar a entrada</h2>
        <p className="mt-0.5 max-w-4xl text-xs text-slate-500">
          Cada barra é um campo com chamado vigente no Otimiza. Em andamento é a entrada que ainda não fecha por causa
          daquela divergência. Concluído é o chamado que já voltou. O mesmo número copiado para outro campo conta de
          novo no campo e uma vez só na nota. Um segundo chamado no mesmo campo substitui o anterior. A conta das notas
          destinadas, pela emissão da NF, e o campo escrito no chamado ficam na guia Destinadas.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <ResumoClicavel
            titulo="Paradas no Otimiza"
            valor={fmtNum(retorno.notasEmAndamento)}
            detalhe="Ainda esperam o chamado"
            cor={COR_ANDAMENTO}
            onClick={() =>
              setLista({ tipo: 'situacao', situacao: 'em_andamento', titulo: 'Notas paradas no Otimiza' })
            }
          />
          <ResumoClicavel
            titulo="Chamado encerrado"
            valor={fmtNum(retorno.notasAguardandoConferencia)}
            detalhe="Já voltou e o Double Check segue aberto"
            cor="#38BDF8"
            onClick={() =>
              setLista({
                tipo: 'situacao',
                situacao: 'aguardando_conferencia',
                titulo: 'Chamado encerrado, conferência ainda aberta',
              })
            }
          />
          <ResumoClicavel
            titulo="Voltaram e foram conferidas"
            valor={fmtNum(retorno.notasFinalizadas)}
            detalhe={`${fmtNum(retorno.notasComChamado)} ${retorno.notasComChamado === 1 ? 'nota teve' : 'notas tiveram'} chamado`}
            cor={COR_CONCLUIDO}
            onClick={() =>
              setLista({ tipo: 'situacao', situacao: 'finalizada', titulo: 'Notas que voltaram e foram conferidas' })
            }
          />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Campos que seguraram a entrada</h3>
            {campos.length === 0 ? (
              <p className="py-16 text-center text-sm text-slate-400">Nenhum chamado do Otimiza no período.</p>
            ) : (
              <div style={{ height: alturaCampos }}>
                <ResponsiveContainer>
                  <BarChart
                    data={campos}
                    layout="vertical"
                    margin={{ top: 12, right: 12, left: 8, bottom: 0 }}
                  >
                    <CartesianGrid horizontal={false} stroke="rgba(148,163,184,0.16)" />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={148}
                      tick={{ fontSize: 12, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      itemStyle={{ color: '#f8fafc' }}
                      formatter={(value, name) => [fmtNum(Number(value)), String(name)]}
                    />
                    <Bar
                      dataKey="emAndamento"
                      name="Em andamento"
                      stackId="campo"
                      fill={COR_ANDAMENTO}
                      cursor="pointer"
                      onClick={(row) => {
                        const campo = linhaDoClique<{ campo?: string; label?: string }>(row);
                        if (!campo.campo) return;
                        setLista({ tipo: 'campo', campo: campo.campo, titulo: campo.label || campo.campo });
                      }}
                    />
                    <Bar
                      dataKey="concluidos"
                      name="Concluídos"
                      stackId="campo"
                      fill={COR_CONCLUIDO}
                      cursor="pointer"
                      onClick={(row) => {
                        const campo = linhaDoClique<{ campo?: string; label?: string }>(row);
                        if (!campo.campo) return;
                        setLista({ tipo: 'campo', campo: campo.campo, titulo: campo.label || campo.campo });
                      }}
                    />
                    <Bar
                      dataKey="cancelados"
                      name="Cancelados"
                      stackId="campo"
                      fill={COR_CANCELADO}
                      cursor="pointer"
                      onClick={(row) => {
                        const campo = linhaDoClique<{ campo?: string; label?: string }>(row);
                        if (!campo.campo) return;
                        setLista({ tipo: 'campo', campo: campo.campo, titulo: campo.label || campo.campo });
                      }}
                    />
                    <Bar
                      dataKey="semStatus"
                      name="Status não consultado"
                      stackId="campo"
                      fill={COR_SEM_STATUS}
                      radius={[0, 6, 6, 0]}
                      cursor="pointer"
                      onClick={(row) => {
                        const campo = linhaDoClique<{ campo?: string; label?: string }>(row);
                        if (!campo.campo) return;
                        setLista({ tipo: 'campo', campo: campo.campo, titulo: campo.label || campo.campo });
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: COR_ANDAMENTO }} />
                Em andamento
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: COR_CONCLUIDO }} />
                Concluído
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: COR_CANCELADO }} />
                Cancelado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: COR_SEM_STATUS }} />
                Status não consultado
              </span>
            </div>
          </div>
          <div className="lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
              Chamados distintos por nota
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">Quantas vezes a nota precisou comunicar um ajuste.</p>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={retorno.faixasPorNota} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis
                    dataKey="label"
                    interval={0}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    width={32}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    itemStyle={{ color: '#f8fafc' }}
                    formatter={(value) => [`${fmtNum(Number(value))} notas`, 'Notas']}
                  />
                  <Bar
                    dataKey="notas"
                    name="Notas"
                    fill="#FB923C"
                    radius={[8, 8, 0, 0]}
                    cursor="pointer"
                    onClick={(row) => {
                      const faixa = linhaDoClique<{ chave?: string; label?: string }>(row);
                      if (!faixa.chave) return;
                      setLista({
                        tipo: 'faixa',
                        chave: faixa.chave,
                        titulo: `Notas com ${faixa.label?.toLowerCase() ?? 'chamado'}`,
                      });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-[linear-gradient(180deg,rgba(22,26,40,0.96),rgba(12,14,22,0.96))]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Lead time até finalizar o Double Check</h2>
            <p className="mt-0.5 max-w-4xl text-xs text-slate-500">
              {textoOrigem(retorno.leadTime.origemInicio)} Nota reaberta e ainda sem nova conferência fica de fora. Clique
              na faixa para ver as notas.
            </p>
          </div>
          <div className="flex gap-4 text-right">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Mediana</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {fmtDuracao(retorno.leadTime.medianaHoras)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Média</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {fmtDuracao(retorno.leadTime.mediaHoras)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Notas</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {fmtNum(retorno.leadTime.amostras)}
              </p>
            </div>
          </div>
        </div>
        {temLead ? (
          <div className="mt-2 h-56">
            <ResponsiveContainer>
              <BarChart data={retorno.leadTime.faixas} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgba(148,163,184,0.16)" />
                <XAxis
                  dataKey="label"
                  interval={0}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  width={32}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  itemStyle={{ color: '#f8fafc' }}
                  formatter={(value) => [`${fmtNum(Number(value))} notas`, 'Notas']}
                />
                <Bar
                  dataKey="notas"
                  name="Notas"
                  fill={COR_LEAD}
                  radius={[8, 8, 0, 0]}
                  cursor="pointer"
                  onClick={(row) => {
                    const faixa = linhaDoClique<{ chave?: string; label?: string }>(row);
                    if (!faixa.chave) return;
                    setLista({ tipo: 'lead', chave: faixa.chave, titulo: `Lead time · ${faixa.label ?? ''}` });
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-slate-400">Nenhuma conferência fechada com horário de início no período.</p>
        )}
      </div>

      {lista ? <ListaNotas lista={{ ...lista, retorno }} onClose={() => setLista(null)} /> : null}
    </div>
  );
}
