import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { tiposRegistroPermitidos, temExcluirRegistroQualidade } from "@/utils/qualidadePermissoes";
import { Badge } from "@qualidade/components/ui/badge";
import { Button } from "@qualidade/components/ui/button";
import { AvaliacaoPainelDashboard } from "@qualidade/components/registros/avaliacao-painel-dashboard";
import { AvaliacaoFornecedorConsultaPanel } from "@qualidade/components/registros/avaliacao-fornecedor-consulta-panel";
import { RccPainelDashboard } from "@qualidade/components/registros/rcc-painel-dashboard";
import { RncPainelDashboard } from "@qualidade/components/registros/rnc-painel-dashboard";
import { CodigoDocumentoCell } from "@qualidade/components/registros/codigo-documento-cell";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qualidade/components/ui/table";
import { FileSpreadsheet, Pencil } from "lucide-react";
import { ConfirmacaoDialog } from "@qualidade/components/ui/confirmacao-dialog";
import { CancelarRccDialog } from "@qualidade/components/registros/cancelar-rcc-dialog";
import { RegistroAcoesMenu } from "@qualidade/components/registros/registro-acoes-menu";
import { RegistroDetalheDialog } from "@qualidade/components/registros/registro-detalhe-dialog";
import {
  SgqGradeFiltroCabecalho,
  sgqTextoOuTraco,
} from "@qualidade/components/ui/sgq-grade-filtro-cabecalho";
import { SgqGradeFiltroPortal } from "@qualidade/components/ui/sgq-grade-filtro-portal";
import {
  isModuloRegistroTipo,
  moduloRegistroTipoLabelsCurto,
  rotuloStatusRegistro,
  type ModuloRegistroTipo,
} from "@qualidade/lib/registros/constants";
import { montarInputCloneRegistro } from "@qualidade/lib/registros/clonar-registro";
import { downloadRegistrosXlsx } from "@qualidade/lib/registros/export-registros-xlsx";
import { useRegistrosStore } from "@qualidade/lib/store/registros-store";
import { useAvaliacaoFornecedorStore } from "@qualidade/lib/store/avaliacao-fornecedor-store";
import { useConfigStore } from "@qualidade/lib/store/config-store";
import {
  excluirQualidadeRegistro,
  persistQualidadeRegistro,
} from "@qualidade/lib/qualidadePersistence";
import { normalizarRccDados } from "@qualidade/types/rcc";
import { dataLocalHojeIso } from "@qualidade/types/rnc";
import { formatarData } from "@qualidade/lib/utils/dates";
import { cn } from "@qualidade/lib/utils";
import {
  getRegistroCodigoDocumento,
  getRegistroDataFechamento,
  getRegistroDataOcorrencia,
  getRegistroDetalheSecundario,
  getRegistroInfoPrincipal,
  getRegistroProduto,
  getRegistroResponsavelNome,
  type Registro,
} from "@qualidade/types/registro";
import { useGradeFiltrosExcel } from "@/hooks/useGradeFiltrosExcel";

const COL_IDS = [
  "codigo",
  "dataOcorrencia",
  "info",
  "produto",
  "detalhe",
  "responsavel",
  "status",
  "fechamento",
] as const;

function novoRegistroHref(_tipoFiltro: string): string {
  return "/qualidade/registros";
}

function nomeColunaRegistro(colId: string): string {
  switch (colId) {
    case "codigo":
      return "Código do documento";
    case "dataOcorrencia":
      return "Data";
    case "info":
      return "Cliente / Setor";
    case "produto":
      return "Produto";
    case "detalhe":
      return "Reclamação / Ocorrência";
    case "responsavel":
      return "Responsável";
    case "status":
      return "Status";
    case "fechamento":
      return "Fechamento";
    default:
      return colId;
  }
}

export function RegistrosConsultaContent() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const tiposPermitidos = useMemo(
    () => tiposRegistroPermitidos(hasPermission),
    [hasPermission]
  );
  const [searchParams] = useSearchParams();
  const registros = useRegistrosStore((s) => s.registros);
  const avaliacoes = useAvaliacaoFornecedorStore((s) => s.avaliacoes);
  const criarRegistro = useRegistrosStore((s) => s.criarRegistro);
  const atualizarRegistroRcc = useRegistrosStore((s) => s.atualizarRegistroRcc);
  const getRegistroById = useRegistrosStore((s) => s.getRegistroById);
  const excluirRegistroStore = useRegistrosStore((s) => s.excluirRegistro);
  const currentUserId = useConfigStore((s) => s.currentUserId);
  const getCurrentUser = useConfigStore((s) => s.getCurrentUser);
  const users = useConfigStore((s) => s.users);

  const [tipoFiltro, setTipoFiltro] = useState<ModuloRegistroTipo>(() => {
    const tipoParam = searchParams.get("tipo");
    if (isModuloRegistroTipo(tipoParam) && tiposPermitidos.includes(tipoParam)) return tipoParam;
    return tiposPermitidos[0] ?? "rnc";
  });
  const [registroSelecionadoId, setRegistroSelecionadoId] = useState<
    string | null
  >(null);
  const [abrirEmEdicao, setAbrirEmEdicao] = useState(false);
  const [registroParaExcluir, setRegistroParaExcluir] =
    useState<Registro | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState("");
  const [clonandoId, setClonandoId] = useState<string | null>(null);
  const [erroClone, setErroClone] = useState("");
  const [registroParaCancelar, setRegistroParaCancelar] =
    useState<Registro | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [erroCancelamento, setErroCancelamento] = useState("");
  const [exportando, setExportando] = useState(false);
  const [erroExportacao, setErroExportacao] = useState("");
  const [contagemAvaliacoes, setContagemAvaliacoes] = useState<number | null>(
    null
  );

  const tipoSelecionado = tipoFiltro;
  const isAvaliacaoView = tipoSelecionado === "avaliacao-fornecedor";
  const visaoPainel = searchParams.get("visao") === "painel";

  useEffect(() => {
    const tipoParam = searchParams.get("tipo");
    const pedido =
      isModuloRegistroTipo(tipoParam) && tiposPermitidos.includes(tipoParam)
        ? tipoParam
        : tiposPermitidos[0];
    if (pedido) setTipoFiltro(pedido);
  }, [searchParams, tiposPermitidos]);

  const handleContagemAvaliacoes = useCallback((count: number) => {
    setContagemAvaliacoes(count);
  }, []);

  const registrosDoTipo = useMemo(() => {
    if (tipoSelecionado === "avaliacao-fornecedor") return [];
    return registros.filter((registro) => registro.tipo === tipoSelecionado);
  }, [registros, tipoSelecionado]);

  const getCellText = useCallback(
    (registro: Registro, columnId: string) => {
      switch (columnId) {
        case "codigo":
          return sgqTextoOuTraco(getRegistroCodigoDocumento(registro));
        case "dataOcorrencia":
          return formatarData(getRegistroDataOcorrencia(registro));
        case "info":
          return sgqTextoOuTraco(getRegistroInfoPrincipal(registro));
        case "produto":
          return sgqTextoOuTraco(getRegistroProduto(registro));
        case "detalhe":
          return sgqTextoOuTraco(getRegistroDetalheSecundario(registro));
        case "responsavel":
          return sgqTextoOuTraco(
            getRegistroResponsavelNome(registro) ||
              users.find((user) => user.id === registro.responsavelId)?.nome
          );
        case "status":
          return rotuloStatusRegistro(registro);
        case "fechamento":
          return formatarData(getRegistroDataFechamento(registro));
        default:
          return "";
      }
    },
    [users]
  );

  const valueForSort = useCallback(
    (registro: Registro, columnId: string) => {
      if (columnId === "dataOcorrencia") {
        return getRegistroDataOcorrencia(registro) ?? "";
      }
      if (columnId === "fechamento") {
        return getRegistroDataFechamento(registro) ?? "";
      }
      return getCellText(registro, columnId);
    },
    [getCellText]
  );

  const grade = useGradeFiltrosExcel<Registro>({
    rows: registrosDoTipo,
    columnIds: [...COL_IDS],
    getCellText,
    valueForSort,
    dateColumnIds: ["dataOcorrencia", "fechamento"],
  });

  function atualizarTipoFiltro(value: ModuloRegistroTipo) {
    grade.limparFiltrosGrade();
    setTipoFiltro(value);
    const params = new URLSearchParams();
    params.set("tipo", value);
    if (searchParams.get("visao") === "painel") params.set("visao", "painel");
    navigate(`/qualidade/registros/consulta?${params.toString()}`, { replace: true });
  }

  function atualizarVisao(painel: boolean) {
    const params = new URLSearchParams(searchParams);
    params.set("tipo", tipoSelecionado);
    if (painel) params.set("visao", "painel");
    else params.delete("visao");
    navigate(`/qualidade/registros/consulta?${params.toString()}`, { replace: true });
  }

  const contagensPorTipo = useMemo(() => {
    const contagens: Record<ModuloRegistroTipo, number> = {
      rnc: 0,
      rcc: 0,
      "avaliacao-fornecedor": avaliacoes.length,
    };
    for (const registro of registros) {
      if (registro.tipo === "rnc" || registro.tipo === "rcc") {
        contagens[registro.tipo] += 1;
      }
    }
    return contagens;
  }, [avaliacoes.length, registros]);

  function abrirDetalhe(registro: Registro) {
    setAbrirEmEdicao(false);
    setRegistroSelecionadoId(registro.id);
  }

  function abrirEdicao(registro: Registro) {
    setAbrirEmEdicao(true);
    setRegistroSelecionadoId(registro.id);
  }

  function podeExcluir(registro: Registro) {
    return (
      isModuloRegistroTipo(registro.tipo) &&
      temExcluirRegistroQualidade(hasPermission, registro.tipo)
    );
  }

  function pedirExclusao(registro: Registro) {
    setErroExclusao("");
    setErroClone("");
    setRegistroParaExcluir(registro);
  }

  function podeCancelar(registro: Registro) {
    return registro.tipo === "rcc" && registro.rcc != null && !registro.rcc.cancelada;
  }

  function pedirCancelamento(registro: Registro) {
    if (!podeCancelar(registro)) return;
    setErroCancelamento("");
    setErroExclusao("");
    setErroClone("");
    setRegistroParaCancelar(registro);
  }

  async function confirmarCancelamento(justificativa: string) {
    const alvo = registroParaCancelar;
    if (!alvo?.rcc) return;
    const texto = justificativa.trim();
    if (!texto) return;

    const anterior = alvo.rcc;
    const statusAnterior = alvo.status;
    const rcc = normalizarRccDados({
      ...anterior,
      cancelada: true,
      justificativaCancelamento: texto,
      rccFinalizada: "Sim",
      dataFechamento: anterior.dataFechamento.trim() || dataLocalHojeIso(),
    });

    setCancelando(true);
    setErroCancelamento("");
    const ok = atualizarRegistroRcc({ id: alvo.id, rcc, status: "encerrado" });
    if (!ok) {
      setErroCancelamento("Não foi possível cancelar esta RCC.");
      setCancelando(false);
      return;
    }

    const atualizado = getRegistroById(alvo.id);
    if (!atualizado) {
      setErroCancelamento("Não foi possível localizar a RCC cancelada.");
      setCancelando(false);
      return;
    }

    try {
      await persistQualidadeRegistro(atualizado);
      if (registroSelecionadoId === alvo.id) setAbrirEmEdicao(false);
      setRegistroParaCancelar(null);
    } catch (err) {
      atualizarRegistroRcc({
        id: alvo.id,
        rcc: anterior,
        status: statusAnterior,
      });
      setErroCancelamento(
        err instanceof Error
          ? err.message
          : "Falha ao cancelar a RCC no servidor. Tente novamente."
      );
    } finally {
      setCancelando(false);
    }
  }

  async function confirmarExclusao() {
    if (!registroParaExcluir) return;
    const alvo = registroParaExcluir;
    setExcluindo(true);
    setErroExclusao("");
    try {
      await excluirQualidadeRegistro(alvo.id);
      excluirRegistroStore(alvo.id);
      if (registroSelecionadoId === alvo.id) {
        setRegistroSelecionadoId(null);
        setAbrirEmEdicao(false);
      }
      setRegistroParaExcluir(null);
    } catch (err) {
      setErroExclusao(
        err instanceof Error
          ? err.message
          : "Falha ao excluir o registro no servidor. Tente novamente."
      );
    } finally {
      setExcluindo(false);
    }
  }

  async function clonarRegistro(origem: Registro) {
    if (clonandoId) return;
    setClonandoId(origem.id);
    setErroClone("");
    setErroExclusao("");
    let novoId: string | null = null;
    try {
      const usuarioAtual = getCurrentUser();
      const input = montarInputCloneRegistro(origem, {
        responsavelId: currentUserId,
        usuarioCriacao: usuarioAtual?.nome ?? "",
      });
      novoId = criarRegistro(input);
      const registro = getRegistroById(novoId);
      if (!registro) {
        throw new Error("Não foi possível preparar o registro clonado.");
      }
      await persistQualidadeRegistro(registro);
      setAbrirEmEdicao(true);
      setRegistroSelecionadoId(novoId);
    } catch (err) {
      if (novoId) {
        useRegistrosStore.setState((state) => ({
          registros: state.registros.filter((item) => item.id !== novoId),
        }));
      }
      setErroClone(
        err instanceof Error
          ? err.message
          : "Falha ao clonar o registro no servidor. Tente novamente."
      );
    } finally {
      setClonandoId(null);
    }
  }

  const filtrados = grade.rowsExibidas;

  async function exportarExcel() {
    if (isAvaliacaoView || exportando || filtrados.length === 0) return;
    setExportando(true);
    setErroExportacao("");
    try {
      await downloadRegistrosXlsx({
        tipo: tipoSelecionado,
        registros: filtrados,
        users,
      });
    } catch (err) {
      setErroExportacao(
        err instanceof Error
          ? err.message
          : "Falha ao exportar registros para Excel."
      );
    } finally {
      setExportando(false);
    }
  }
  const contagemExibida = isAvaliacaoView
    ? (contagemAvaliacoes ?? avaliacoes.length)
    : filtrados.length;
  const rotuloContagem = isAvaliacaoView
    ? "avaliação(ões) encontrada(s)"
    : "registro(s) encontrado(s)";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Consulta de registros
          </h1>
          <p className="text-sm text-muted-foreground">
            {visaoPainel
              ? `Painel de ${moduloRegistroTipoLabelsCurto[tipoSelecionado]}`
              : `${contagemExibida} ${rotuloContagem}`}
          </p>
        </div>
        <Link to={novoRegistroHref(tipoFiltro)}>
          <Button type="button">Novo registro</Button>
        </Link>
      </div>

      {erroExclusao || erroClone || erroCancelamento || erroExportacao ? (
        <p
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive"
          role="alert"
        >
          {erroExclusao || erroClone || erroCancelamento || erroExportacao}
        </p>
      ) : null}

      <div
        role="tablist"
        aria-label="Tipo de registro"
        className={cn(
          "grid w-full max-w-3xl items-stretch rounded-lg bg-muted p-1",
          tiposPermitidos.length <= 1
            ? "grid-cols-1"
            : tiposPermitidos.length === 2
              ? "grid-cols-2"
              : "grid-cols-3"
        )}
      >
        {tiposPermitidos.map((tipo) => {
          const ativa = tipoSelecionado === tipo;
          return (
            <button
              key={tipo}
              type="button"
              role="tab"
              aria-selected={ativa}
              onClick={() => atualizarTipoFiltro(tipo)}
              className={cn(
                "inline-flex h-auto min-h-9 min-w-0 items-center justify-center gap-2 rounded-md px-2 py-1.5 text-center text-sm font-medium leading-tight transition-colors",
                ativa
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span className="whitespace-normal">
                {moduloRegistroTipoLabelsCurto[tipo]}
              </span>
              <Badge
                variant={ativa ? "default" : "secondary"}
                className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums"
              >
                {contagensPorTipo[tipo]}
              </Badge>
            </button>
          );
        })}
      </div>

      <div
        role="tablist"
        aria-label={`Visão de ${moduloRegistroTipoLabelsCurto[tipoSelecionado]}`}
        className="inline-flex rounded-lg bg-muted p-1"
      >
        {(
          [
            ["consulta", "Consulta"],
            ["painel", "Painel"],
          ] as const
        ).map(([id, rotulo]) => {
          const ativa = id === "painel" ? visaoPainel : !visaoPainel;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={ativa}
              onClick={() => atualizarVisao(id === "painel")}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                ativa
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {rotulo}
            </button>
          );
        })}
      </div>

      {visaoPainel ? (
        tipoSelecionado === "rnc" ? (
          <RncPainelDashboard
            registros={registros}
            onAbrirRegistro={(id) => {
              setAbrirEmEdicao(false);
              setRegistroSelecionadoId(id);
            }}
          />
        ) : tipoSelecionado === "rcc" ? (
          <RccPainelDashboard
            registros={registros}
            onAbrirRegistro={(id) => {
              setAbrirEmEdicao(false);
              setRegistroSelecionadoId(id);
            }}
          />
        ) : (
          <AvaliacaoPainelDashboard avaliacoes={avaliacoes} />
        )
      ) : (
      <div className="sgq-table-surface overflow-hidden rounded-xl border border-border bg-card shadow-sm ring-1 ring-foreground/6">
        {isAvaliacaoView ? (
          <AvaliacaoFornecedorConsultaPanel
            onCountChange={handleContagemAvaliacoes}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-end gap-2 border-b border-border px-3 py-2">
              {grade.temFiltrosOuOrdem ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={grade.limparFiltrosGrade}
                >
                  Limpar filtros da grade
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={filtrados.length === 0 || exportando}
                onClick={() => void exportarExcel()}
              >
                <FileSpreadsheet className="mr-1.5 size-4" />
                {exportando ? "Exportando..." : "Exportar Excel"}
              </Button>
            </div>
            <div ref={grade.tableScrollRef} className="overflow-x-auto">
              <Table bare>
                <TableHeader>
                  <TableRow>
                    {COL_IDS.map((colId) => (
                      <SgqGradeFiltroCabecalho
                        key={colId}
                        label={nomeColunaRegistro(colId)}
                        ativo={grade.colunaComFiltroAtivo(colId)}
                        onClick={(e) => grade.abrirFiltroExcel(colId, e)}
                      />
                    ))}
                    <TableHead className="sticky top-0 z-10 text-right">
                      Ações
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtrados.map((registro) => {
                    const responsavelNome =
                      getRegistroResponsavelNome(registro) ||
                      users.find((user) => user.id === registro.responsavelId)
                        ?.nome ||
                      "—";

                    return (
                      <TableRow
                        key={registro.id}
                        className="group cursor-pointer"
                        onClick={() => abrirDetalhe(registro)}
                      >
                        <TableCell>
                          <CodigoDocumentoCell registro={registro} />
                        </TableCell>
                        <TableCell>
                          {formatarData(getRegistroDataOcorrencia(registro))}
                        </TableCell>
                        <TableCell className="max-w-[160px] truncate">
                          {getRegistroInfoPrincipal(registro) || "—"}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate">
                          {getRegistroProduto(registro) || "—"}
                        </TableCell>
                        <TableCell className="max-w-[140px] truncate">
                          {getRegistroDetalheSecundario(registro) || "—"}
                        </TableCell>
                        <TableCell>{responsavelNome}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              registro.tipo === "rcc" && registro.rcc?.cancelada
                                ? "secondary"
                                : "default"
                            }
                          >
                            {rotuloStatusRegistro(registro)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {formatarData(getRegistroDataFechamento(registro))}
                        </TableCell>
                        <TableCell
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex justify-end gap-1 opacity-35 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              title="Editar"
                              onClick={() => abrirEdicao(registro)}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <RegistroAcoesMenu
                              variante="icone"
                              onClonar={() => {
                                void clonarRegistro(registro);
                              }}
                              clonando={clonandoId === registro.id}
                              cloneDisabled={Boolean(clonandoId)}
                              onCancelar={
                                podeCancelar(registro)
                                  ? () => pedirCancelamento(registro)
                                  : undefined
                              }
                              onExcluir={
                                podeExcluir(registro)
                                  ? () => pedirExclusao(registro)
                                  : undefined
                              }
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {filtrados.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={COL_IDS.length + 1}
                        className={cn(
                          "py-10 text-center text-muted-foreground"
                        )}
                      >
                        {registrosDoTipo.length === 0
                          ? `Nenhum ${moduloRegistroTipoLabelsCurto[tipoSelecionado]} encontrado.`
                          : "Nenhum registro com os filtros da grade. Ajuste ou limpe os filtros por coluna."}
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
            <SgqGradeFiltroPortal
              grade={grade}
              dateColumnIds={["dataOcorrencia", "fechamento"]}
            />
          </>
        )}
      </div>
      )}

      {!isAvaliacaoView ? (
        <RegistroDetalheDialog
          registroId={registroSelecionadoId}
          open={registroSelecionadoId !== null}
          editarAoAbrir={abrirEmEdicao}
          clonando={
            registroSelecionadoId !== null &&
            clonandoId === registroSelecionadoId
          }
          onClonar={
            registroSelecionadoId
              ? () => {
                  const origem = getRegistroById(registroSelecionadoId);
                  if (origem) void clonarRegistro(origem);
                }
              : undefined
          }
          onCancelar={(() => {
            if (!registroSelecionadoId) return undefined;
            const origem = getRegistroById(registroSelecionadoId);
            if (!origem || !podeCancelar(origem)) return undefined;
            return () => pedirCancelamento(origem);
          })()}
          onExcluir={(() => {
            if (!registroSelecionadoId) return undefined;
            const origem = getRegistroById(registroSelecionadoId);
            if (!origem || !podeExcluir(origem)) return undefined;
            return () => pedirExclusao(origem);
          })()}
          onOpenChange={(open) => {
            if (!open) {
              setRegistroSelecionadoId(null);
              setAbrirEmEdicao(false);
            }
          }}
        />
      ) : null}

      <CancelarRccDialog
        open={registroParaCancelar !== null}
        codigo={
          registroParaCancelar
            ? getRegistroCodigoDocumento(registroParaCancelar)
            : ""
        }
        salvando={cancelando}
        erro={erroCancelamento}
        onOpenChange={(open) => {
          if (!open && !cancelando) {
            setRegistroParaCancelar(null);
            setErroCancelamento("");
          }
        }}
        onConfirmar={(justificativa) => {
          void confirmarCancelamento(justificativa);
        }}
      />

      <ConfirmacaoDialog
        open={registroParaExcluir !== null}
        onOpenChange={(open) => {
          if (!open && !excluindo) {
            setRegistroParaExcluir(null);
            setErroExclusao("");
          }
        }}
        titulo="Excluir registro"
        mensagem={
          registroParaExcluir
            ? `Tem certeza que deseja excluir o registro ${getRegistroCodigoDocumento(
                registroParaExcluir
              )}? Esta ação não pode ser desfeita.`
            : ""
        }
        confirmarLabel="Excluir"
        variant="destructive"
        onConfirmar={() => void confirmarExclusao()}
      />
    </div>
  );
}
