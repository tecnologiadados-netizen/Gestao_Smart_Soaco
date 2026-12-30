/**
 * Códigos de permissão (espelho do backend).
 * Por menu: .ver = apenas visualizar; .editar = todas as funcionalidades.
 */
export const PERMISSOES = {
  DASHBOARD_VER: 'dashboard.ver',
  PEDIDOS_VER: 'pedidos.ver',
  PEDIDOS_EDITAR: 'pedidos.editar',
  COMUNICACAO_VER: 'comunicacao.ver',
  HEATMAP_VER: 'heatmap.ver',
  COMPRAS_VER: 'compras.ver',
  COMPRAS_EDITAR: 'compras.editar',
  /** Double Check NFe — conferência de entradas (acesso isolado). */
  COMPRAS_DOUBLE_CHECKIN: 'compras.double_checkin',
  /** Double Check NFe — cadastrar, editar e excluir motivos de divergência. */
  COMPRAS_DOUBLE_CHECKIN_JUSTIFICATIVAS: 'compras.double_checkin.justificativas',
  /** Double Check NFe — parâmetros, destinatários, cadastros e critérios de divergência. */
  COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES: 'compras.double_checkin.configuracoes',
  /** Double Check NFe — consultar tarefas do financeiro (pendentes e concluídas). */
  COMPRAS_DOUBLE_CHECKIN_TAREFAS_VER: 'compras.double_checkin.tarefas.ver',
  /** Double Check NFe — cadastrar tarefa e enviar o e-mail de orientação. */
  COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR: 'compras.double_checkin.tarefas.criar',
  DIVERGENCIAS_REABRIR_CONFERENCIA: 'divergencias.reabrir_conferencia',
  COMPRAS_PENDENCIAS_PRIORIDADE_COMPRADOR_1: 'compras.pendencias.prioridade.comprador_1',
  COMPRAS_PENDENCIAS_PRIORIDADE_COMPRADOR_2: 'compras.pendencias.prioridade.comprador_2',
  COMPRAS_PENDENCIAS_PRIORIDADE_COMPRADOR_3: 'compras.pendencias.prioridade.comprador_3',
  COMPRAS_VINCULO_FINALIZACAO_AMPLIADO: 'compras.vinculo_finalizacao.ampliado',
  /** Materiais a chegar — acesso à tela. */
  COMPRAS_MATERIAIS_CHEGAR_VER: 'compras.materiais_chegar.ver',
  /** Materiais a chegar — guia "Datas de entrega a atualizar". */
  COMPRAS_MATERIAIS_CHEGAR_DATAS_VER: 'compras.materiais_chegar.datas_entrega.ver',
  /** Materiais a chegar — alterar data de entrega do item do pedido de compra. */
  COMPRAS_MATERIAIS_CHEGAR_DATAS_ALTERAR: 'compras.materiais_chegar.datas_entrega.alterar',
  /** Solicitações de compra — fila do setor, priorizada por coleta. */
  COMPRAS_SOLICITACOES_VER: 'compras.solicitacoes.ver',
  PRECIFICACAO_VER: 'precificacao.ver',
  PRECIFICACAO_GERAR: 'precificacao.gerar',
  COMERCIAL_HISTORICO_VENDAS_VER: 'comercial.historico_vendas.ver',
  COMERCIAL_RFV_VER: 'comercial.rfv.ver',
  COMERCIAL_COMISSIONAMENTO_VER: 'comercial.comissionamento.ver',
  COMERCIAL_PORTA_PALLETS_VER: 'comercial.porta_pallets.ver',
  QUALIDADE_VER: 'qualidade.ver',
  QUALIDADE_DOCUMENTOS: 'qualidade.documentos',
  QUALIDADE_DOCUMENTOS_INATIVAR: 'qualidade.documentos.inativar',
  QUALIDADE_DOCUMENTOS_EXCLUIR: 'qualidade.documentos.excluir',
  QUALIDADE_CALIBRACOES: 'qualidade.calibracoes',
  QUALIDADE_CALIBRACOES_INATIVAR: 'qualidade.calibracoes.inativar',
  QUALIDADE_CALIBRACOES_EXCLUIR: 'qualidade.calibracoes.excluir',
  QUALIDADE_REGISTROS: 'qualidade.registros',
  QUALIDADE_REGISTROS_RNC: 'qualidade.registros.rnc',
  QUALIDADE_REGISTROS_RCC: 'qualidade.registros.rcc',
  QUALIDADE_REGISTROS_AVALIACAO_FORNECEDOR: 'qualidade.registros.avaliacao_fornecedor',
  QUALIDADE_REGISTROS_RNC_EXCLUIR: 'qualidade.registros.rnc.excluir',
  QUALIDADE_REGISTROS_RCC_EXCLUIR: 'qualidade.registros.rcc.excluir',
  QUALIDADE_REGISTROS_AVALIACAO_EXCLUIR: 'qualidade.registros.avaliacao_fornecedor.excluir',
  QUALIDADE_REGISTROS_RCC_ALERTA: 'qualidade.registros.rcc.alerta_cadastro',
  QUALIDADE_REGISTROS_IMPORTAR: 'qualidade.registros.importar',
  QUALIDADE_CONFIGURACOES: 'qualidade.configuracoes',
  QUALIDADE_CONFIG_SETORES: 'qualidade.config.setores',
  QUALIDADE_CONFIG_SETORES_EXCLUIR: 'qualidade.config.setores.excluir',
  QUALIDADE_CONFIG_CATEGORIAS: 'qualidade.config.categorias',
  QUALIDADE_CONFIG_CATEGORIAS_EXCLUIR: 'qualidade.config.categorias.excluir',
  QUALIDADE_CONFIG_ENDERECAMENTO: 'qualidade.config.enderecamento',
  QUALIDADE_CONFIG_ENDERECAMENTO_EXCLUIR: 'qualidade.config.enderecamento.excluir',
  QUALIDADE_CONFIG_RECLAMACOES: 'qualidade.config.reclamacoes',
  QUALIDADE_CONFIG_RECLAMACOES_EXCLUIR: 'qualidade.config.reclamacoes.excluir',
  QUALIDADE_CONFIG_CAUSAS: 'qualidade.config.causas',
  QUALIDADE_CONFIG_CAUSAS_EXCLUIR: 'qualidade.config.causas.excluir',
  QUALIDADE_CONFIG_SERVICOS: 'qualidade.config.servicos',
  QUALIDADE_CONFIG_SERVICOS_EXCLUIR: 'qualidade.config.servicos.excluir',
  RH_VER: 'rh.ver',
  PDV_VER: 'pdv.ver',
  PDV_CONFIGURAR: 'pdv.configurar',
  RH_CONFIGURAR: 'rh.configurar',
  RELATORIOS_VER: 'relatorios.ver',
  INTEGRACAO_VER: 'integracao.ver',
  INTEGRACAO_EDITAR: 'integracao.editar',
  FINANCEIRO_VER: 'financeiro.ver',
  FINANCEIRO_RESUMO_VER: 'financeiro.resumo.ver',
  FINANCEIRO_DRE_VER: 'financeiro.dre.ver',
  FINANCEIRO_DFC_VER: 'financeiro.dfc.ver',
  FINANCEIRO_PAINEL_COMERCIAL_VER: 'financeiro.painel_comercial.ver',
  FINANCEIRO_RENEGOCIACAO_CONTRATOS_VER: 'financeiro.renegociacao_contratos.ver',
  FINANCEIRO_CRM_VER: 'financeiro.crm.ver',
  FINANCEIRO_CRM_EMPRESA_VER: 'financeiro.crm.empresa.ver',
  FINANCEIRO_CRM_CLIENTE_VER: 'financeiro.crm.cliente.ver',
  FINANCEIRO_CRM_PENDENCIAS_VER: 'financeiro.crm.pendencias.ver',
  FINANCEIRO_CRM_PENDENCIAS_DESTINATARIOS_EDITAR: 'financeiro.crm.pendencias.destinatarios.editar',
  FINANCEIRO_CARTEIRA_FINANCEIRA_VER: 'financeiro.carteira_financeira.ver',
  FINANCEIRO_DIARIO_VER: 'financeiro.diario.ver',
  FINANCEIRO_DIARIO_APROVAR: 'financeiro.diario.aprovar',
  FINANCEIRO_RENTABILIDADE_PEDIDOS_VER: 'financeiro.rentabilidade_pedidos.ver',
  FINANCEIRO_NCG_VER: 'financeiro.ncg.ver',
  FINANCEIRO_CONCILIACAO_CARTOES_VER: 'financeiro.conciliacao_cartoes.ver',
  FINANCEIRO_JUROS_DESCONTO_DUPLICATAS_VER: 'financeiro.juros_desconto_duplicatas.ver',
  FINANCEIRO_JUROS_DESCONTO_DUPLICATAS_ALTERAR: 'financeiro.juros_desconto_duplicatas.alterar',

  // Logística / Cubagem
  LOGISTICA_VER: 'logistica.ver',
  LOGISTICA_TOTAL: 'logistica.total',
  LOGISTICA_CUBAGEM_VER: 'logistica.cubagem.ver',
  LOGISTICA_CUBAGEM_EDITAR: 'logistica.cubagem.editar',
  LOGISTICA_PD_DINAMICO_VER: 'logistica.pd_dinamico.ver',

  // Recebimento (conferência às cegas)
  RECEBIMENTO_MESA: 'recebimento.mesa',
  RECEBIMENTO_CONFERENTE: 'recebimento.conferente',
  RECEBIMENTO_TOTAL: 'recebimento.total',
  /** Histórico das conferências já enviadas à Mesa. Por enquanto, só o master. */
  RECEBIMENTO_HISTORICO: 'recebimento.historico',
  RECEBIMENTO_USUARIO_CONFERENTE: 'recebimento.usuario_conferente',

  FLUXOS_VER: 'fluxos.ver',
  FLUXOS_EDITAR: 'fluxos.editar',

  // --- Novos códigos (enforcement real) ---
  // KPIs (hub de painéis)
  KPIS_VER: 'kpis.ver',
  KPIS_PAINEL_PRODUCAO_CAMASI_VER: 'kpis.painel.producao_camasi.ver',
  KPIS_PAINEL_PEDIDOS_EM_ABERTO_VER: 'kpis.painel.pedidos_em_aberto.ver',
  KPIS_PAINEL_COBERTURA_ESTOQUE_VER: 'kpis.painel.cobertura_estoque.ver',
  KPIS_PAINEL_GESTAO_ENTRADAS_VER: 'kpis.painel.gestao_entradas.ver',
  KPIS_PAINEL_GRUPO_ECONOMICO_VER: 'kpis.painel.grupo_economico.ver',

  // Produção (Camasi / máquinas) — legado; acesso também via hub KPIs
  PRODUCAO_VER: 'producao.ver',
  PRODUCAO_TOTAL: 'producao.total',

  // PCP (Gerenciador de Pedidos)
  PCP_VER_TELA: 'pcp.ver',
  PCP_EXPORTAR_XLSX: 'pcp.exportar_xlsx',
  PCP_EXPORTAR_GRADE: 'pcp.exportar_grade',
  PCP_IMPORTAR_XLSX: 'pcp.importar_xlsx',
  PCP_AJUSTAR_PREVISAO: 'pcp.ajustar_previsao',
  PCP_MOTIVO_CRIAR: 'pcp.motivo.criar',
  PCP_MOTIVO_EDITAR: 'pcp.motivo.editar',
  PCP_MOTIVO_EXCLUIR: 'pcp.motivo.excluir',
  PCP_TOTAL: 'pcp.total',
  PCP_CONSULTA_ESTOQUE_VER: 'pcp.consulta_estoque.ver',
  PCP_ORDEM_PRODUCAO_VER: 'pcp.ordem_producao.ver',
  PCP_ORDEM_PRODUCAO_GERAR: 'pcp.ordem_producao.gerar',
  PCP_GONDOLAS_VER: 'pcp.gondolas.ver',
  PCP_GONDOLAS_GERAR: 'pcp.gondolas.gerar',
  PCP_GONDOLAS_EXCLUIR_ORDEM: 'pcp.gondolas.excluir_ordem',
  PCP_GONDOLAS_EDITAR_MEDIDAS: 'pcp.gondolas.editar_medidas',
  PCP_GONDOLAS_IMPORTAR_PLANILHA: 'pcp.gondolas.importar_planilha',
  PCP_GONDOLAS_ESCOLHER_FICHA: 'pcp.gondolas.escolher_ficha',
  PCP_PROGRAMACAO_SETORIAL_VER: 'pcp.programacao_setorial.ver',
  PCP_SEQUENCIAMENTO_CARRADAS_VER: 'pcp.sequenciamento_carradas.ver',
  PCP_SEQUENCIAMENTO_CARRADAS_CRIAR: 'pcp.sequenciamento_carradas.criar',
  PCP_REGRAS_ENTREGA_VER: 'pcp.regras_entrega.ver',
  PCP_REGRAS_ENTREGA_EDITAR: 'pcp.regras_entrega.editar',
  PCP_PAINEL_GERENCIAL_VER: 'pcp.painel_gerencial.ver',
  PCP_PAINEL_TV_VER: 'pcp.painel_tv.ver',
  PCP_PAINEL_APURACAO_VER: 'pcp.painel_apuracao.ver',
  PCP_PAINEL_FATURAMENTO_VER: 'pcp.painel_faturamento.ver',
  PCP_PAINEL_METAS_EDITAR: 'pcp.painel_metas.editar',
  PCP_PAINEL_METAS_FAIXAS_EDITAR: 'pcp.painel_metas.faixas_editar',

  // Usuários / Grupos de usuários
  USUARIOS_TELA_VER: 'usuarios.tela.ver',
  USUARIOS_CRIAR: 'usuarios.criar',
  USUARIOS_EDITAR: 'usuarios.editar',
  USUARIOS_SENHA_ALTERAR: 'usuarios.senha.alterar',
  USUARIOS_INATIVAR: 'usuarios.inativar',
  USUARIOS_EXCLUIR: 'usuarios.excluir',
  USUARIOS_TOTAL: 'usuarios.total',

  GRUPOS_TELA_VER: 'grupos.tela.ver',
  GRUPOS_CRIAR: 'grupos.criar',
  GRUPOS_EDITAR: 'grupos.editar',
  GRUPOS_INATIVAR: 'grupos.inativar',
  GRUPOS_EXCLUIR: 'grupos.excluir',
  GRUPOS_TOTAL: 'grupos.total',

  // Comunicação PD
  COMUNICACAO_TELA_VER: 'comunicacao.tela.ver',
  COMUNICACAO_NOVO_PEDIDO: 'comunicacao.novo_pedido',
  COMUNICACAO_HISTORICO_VER: 'comunicacao.historico.ver',
  COMUNICACAO_ATUALIZAR_CARD: 'comunicacao.atualizar_card',
  COMUNICACAO_EDITAR_RESPONSAVEL_CARD: 'comunicacao.editar_responsavel_card',
  COMUNICACAO_TAG_CONTROLAR: 'comunicacao.tag.controlar',
  COMUNICACAO_TAG_VISUALIZAR: 'comunicacao.tag.visualizar',
  COMUNICACAO_COMENTARIOS_PERMITIR_MENCAO: 'comunicacao.comentarios.permitir_mencao',
  COMUNICACAO_TOTAL: 'comunicacao.total',

  // Suporte (chamados internos)
  SUPORTE_CHAMADOS_VER: 'suporte.chamados.ver',
  SUPORTE_CHAMADOS_CRIAR: 'suporte.chamados.criar',
  SUPORTE_CHAMADOS_RESPONDER: 'suporte.chamados.responder',
  SUPORTE_CHAMADOS_VER_TODOS: 'suporte.chamados.ver_todos',
  SUPORTE_CHAMADOS_ALTERAR_STATUS: 'suporte.chamados.alterar_status',
  SUPORTE_CONFIGURAR: 'suporte.configurar',

  SISTEMA_WHATSAPP: 'sistema.whatsapp',
  SISTEMA_EMAIL: 'sistema.email',
  SISTEMA_SITUACAO_API: 'sistema.situacao_api',
  SISTEMA_AI: 'sistema.ai',
  ASSISTENTE_USAR: 'assistente.usar',
  ASSISTENTE_ALUCINACOES_VER: 'assistente.alucinacoes.ver',
  USUARIOS_GRUPO_MASTER_ATRIBUIR: 'usuarios.grupo_master.atribuir',
  USUARIOS_GRUPO_MASTER_REMOVER: 'usuarios.grupo_master.remover',
  GRUPOS_MASTER_EDITAR: 'grupos.master.editar',

  // legado (mantido por compatibilidade)
  USUARIOS_GERENCIAR: 'usuarios.gerenciar',

  // Loja — estoque de kits (filtro/engate remanescentes)
  LOJA_KITS_VER: 'loja.kits.ver',
  LOJA_KITS_MOVIMENTAR: 'loja.kits.movimentar',
  LOJA_KITS_INVENTARIO: 'loja.kits.inventario',

  // Almoxarifado de kits (setor Nomus 29)
  ALMOX_KITS_PAINEL_VER: 'almox.kits.painel.ver',
  ALMOX_KITS_PAINEL_EDITAR: 'almox.kits.painel.editar',
  ALMOX_KITS_ESTOQUE_VER: 'almox.kits.estoque.ver',
  ALMOX_KITS_ESTOQUE_EDITAR: 'almox.kits.estoque.editar',
  ALMOX_KITS_APONTAMENTOS_VER: 'almox.kits.apontamentos.ver',
  ALMOX_KITS_APONTAMENTOS_EDITAR: 'almox.kits.apontamentos.editar',
  ALMOX_KITS_APONTAMENTOS_REALIZAR: 'almox.kits.apontamentos.realizar',
  ALMOX_KITS_REQUISICOES_VER: 'almox.kits.requisicoes.ver',
  ALMOX_KITS_REQUISICOES_EDITAR: 'almox.kits.requisicoes.editar',
  ALMOX_KITS_REQUISICOES_HISTORICO: 'almox.kits.requisicoes.historico',
  ALMOX_KITS_REQUISICOES_HISTORICO_TODOS: 'almox.kits.requisicoes.historico.todos',
  ALMOX_KITS_REQUISICOES_ATENDER: 'almox.kits.requisicoes.atender',
  ALMOX_KITS_REQUISICOES_CANCELAR: 'almox.kits.requisicoes.cancelar',
  /** Legado: equivale a ver as guias do módulo. */
  ALMOX_KITS_VER: 'almox.kits.ver',
  /** Legado: equivale a ver as guias, realizar apontamento, atender requisição e requisitar kits. */
  ALMOX_KITS_PRODUZIR: 'almox.kits.produzir',
} as const;

export type CodigoPermissao = (typeof PERMISSOES)[keyof typeof PERMISSOES];

/** Qualquer uma libera a tela de gôndolas e porta-paletes (consulta); PCP_TOTAL também. */
export const PERMISSOES_GONDOLAS: CodigoPermissao[] = [
  PERMISSOES.PCP_GONDOLAS_VER,
  PERMISSOES.PCP_GONDOLAS_GERAR,
  PERMISSOES.PCP_GONDOLAS_EXCLUIR_ORDEM,
  PERMISSOES.PCP_GONDOLAS_EDITAR_MEDIDAS,
  PERMISSOES.PCP_GONDOLAS_IMPORTAR_PLANILHA,
  PERMISSOES.PCP_GONDOLAS_ESCOLHER_FICHA,
];
