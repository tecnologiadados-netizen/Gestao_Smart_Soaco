import type { RouteObject } from 'react-router-dom';
import { Navigate, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import PedidosPage from './pages/PedidosPage';
import RelatoriosPage from './pages/RelatoriosPage';
import UsuariosPage from './pages/UsuariosPage';
import WhatsAppConnectPage from './pages/WhatsAppConnectPage';
import StatusApiPage from './pages/StatusApiPage';
import HeatmapPage from './pages/HeatmapPage';
import IntegracaoPage from './pages/IntegracaoPage';
import AlteracaoDataEntregaCompraPage from './pages/integracao/AlteracaoDataEntregaCompraPage';
import FaturamentoDiarioPage from './pages/integracao/FaturamentoDiarioPage';
import PedidosEntregaVencidaPage from './pages/integracao/PedidosEntregaVencidaPage';
import SmsIntegracaoPage from './pages/integracao/SmsIntegracaoPage';
import EmailIntegracaoPage from './pages/integracao/EmailIntegracaoPage';
import CredenciaisPage from './pages/integracao/CredenciaisPage';
import EmailCredenciaisPage from './pages/integracao/EmailCredenciaisPage';
import AssistenteIaCredenciaisPage from './pages/integracao/AssistenteIaCredenciaisPage';
import ComprasPage from './pages/ComprasPage';
import ColetasPrecosPage from './pages/compras/ColetasPrecosPage';
import ComprasDashboardPage from './pages/compras/ComprasDashboardPage';
import PreCompraPage from './pages/compras/PreCompraPage';
import PendenciasComprasPage from './pages/compras/PendenciasComprasPage';
import SolicitacoesCompraRotinaPage from './pages/compras/SolicitacoesCompraRotinaPage';
import PainelRupturasPage from './pages/compras/PainelRupturasPage';
import DoubleCheckInPage from './pages/compras/DoubleCheckInPage';
import PrecificacaoPage from './pages/PrecificacaoPage';
import DfcPage from './pages/financeiro/DfcPage';
import DrePage from './pages/financeiro/DrePage';
import NcgPage from './pages/financeiro/NcgPage';
import DashboardFinanceiroPage from './pages/financeiro/DashboardFinanceiroPage';
import PainelFinanceiroComercialPage from './pages/financeiro/PainelFinanceiroComercialPage';
import RenegociacaoContratosPage from './pages/financeiro/RenegociacaoContratosPage';
import CrmFinanceiroPage from './pages/financeiro/CrmFinanceiroPage';
import CarteiraFinanceiraPage from './pages/financeiro/CarteiraFinanceiraPage';
import DiarioProcessosPage from './pages/financeiro/DiarioProcessosPage';
import RentabilidadePedidosPage from './pages/financeiro/RentabilidadePedidosPage';
import ConciliacaoCartoesPage from './pages/financeiro/ConciliacaoCartoesPage';
import JurosDescontoDuplicatasPage from './pages/financeiro/JurosDescontoDuplicatasPage';
import FinanceiroRedirectPage from './pages/financeiro/FinanceiroRedirectPage';
import EstoqueKitsPage from './pages/loja/EstoqueKitsPage';
import AlmoxKitsPage from './pages/almox-kits/AlmoxKitsPage';
import SycroOrderPage from './pages/pedidos/SycroOrderPage';
import MRPPage from './pages/pedidos/MRPPage';
import MRPManagerPage from './pages/pedidos/MRPManagerPage';
import MRPProdutosEmProcessoPage from './pages/pedidos/MRPProdutosEmProcessoPage';
import DashboardPage from './pages/DashboardPage';
import DashboardMRPPage from './pages/pedidos/DashboardMRPPage';
import MPPPage from './pages/pedidos/MPPPage';
import ProgramacaoSetorialPainelPage from './pages/pedidos/ProgramacaoSetorialPainelPage';
import ProgramacaoProducaoPage, {
  ProgramacaoProducaoLegacyRedirect,
} from './pages/pedidos/ProgramacaoProducaoPage';
import ProgramacaoProducaoRecursosPage from './pages/pedidos/ProgramacaoProducaoRecursosPage';
import RessupAlmoxAnalisePage from './pages/pedidos/RessupAlmoxAnalisePage';
import RessupNaoAlmoxAnalisePage from './pages/pedidos/RessupNaoAlmoxAnalisePage';
import SequenciamentoCarradasPage from './pages/pedidos/SequenciamentoCarradasPage';
import RegrasDataEntregaPage from './pages/pedidos/RegrasDataEntregaPage';
import ConsultaEstoquePage from './pages/pedidos/ConsultaEstoquePage';
import SimuladorPropostasPage from './pages/pedidos/SimuladorPropostasPage';
import MateriaisAChegarPage from './pages/compras/MateriaisAChegarPage';
import CoberturaEstoquePage from './pages/pedidos/CoberturaEstoquePage';
import PainelProducaoGerencialPage from './pages/pedidos/painel-metas/PainelProducaoGerencialPage';
import PainelProducaoTvPage from './pages/pedidos/painel-metas/PainelProducaoTvPage';
import PainelProducaoMetasPage from './pages/pedidos/painel-metas/PainelProducaoMetasPage';
import PainelProducaoApuracaoPage from './pages/pedidos/painel-metas/PainelProducaoApuracaoPage';
import PainelFaturamentoPage from './pages/pedidos/painel-metas/PainelFaturamentoPage';
import PedidosEncerradosPage from './pages/pedidos/PedidosEncerradosPage';
import DecomposicaoPage from './pages/pedidos/decomposicao/DecomposicaoPage';
import GondolasPortaPaletesPage from './pages/pedidos/gondolas/GondolasPortaPaletesPage';
import SuportePage from './pages/suporte/SuportePage';
import SuporteConfigPage from './pages/suporte/SuporteConfigPage';
import AmigacoAlucinacoesPage from './pages/suporte/AmigacoAlucinacoesPage';
import SemAcessoPage from './pages/SemAcessoPage';
import InicioPage from './pages/InicioPage';
import SistemasExternosPage from './pages/integracao/SistemasExternosPage';
import MindMapsPage, { MindMapsLegacyRedirect } from './pages/mind-maps/MindMapsPage';
import VeiculosPage from './pages/logistica/VeiculosPage';
import ProdutosCubagemPage from './pages/logistica/ProdutosCubagemPage';
import SimulacaoCubagemPage from './pages/logistica/SimulacaoCubagemPage';
import PdDinamicoPage from './pages/logistica/PdDinamicoPage';
import RecebimentoRedirectPage from './pages/recebimento/RecebimentoRedirectPage';
import GestaoMesaPage from './pages/recebimento/GestaoMesaPage';
import DigitacaoConferenciaPage from './pages/recebimento/DigitacaoConferenciaPage';
import { qualidadeRoutes } from './modules/qualidade/qualidadeRoutes';
import { rhRoutes } from './modules/rh/rhRoutes';
import { pdvRoutes } from './modules/pdv/pdvRoutes';
import HistoricoVendasPage from './pages/comercial/HistoricoVendasPage';
import RfvClientesPage from './pages/comercial/RfvClientesPage';
import ComissionamentoPage from './pages/comercial/ComissionamentoPage';
import PortaPalletsComercialPage from './pages/comercial/PortaPalletsComercialPage';
import ProducaoCamasiPage from './pages/producao/ProducaoCamasiPage';
import KpisHubPage from './pages/kpis/KpisHubPage';
import KpisPastaPage from './pages/kpis/KpisPastaPage';
import GestaoEntradasPage from './pages/kpis/GestaoEntradasPage';
import GrupoEconomicoPage from './pages/kpis/GrupoEconomicoPage';

function OrganicoLegacyRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/rh/organico${search}`} replace />;
}

/** Rotas filhas do layout autenticado (espelham appRouter). */
export const layoutChildRoutes: RouteObject[] = [
  { index: true, element: <InicioPage /> },
  { path: 'kpis', element: <ErrorBoundary><KpisHubPage /></ErrorBoundary> },
  { path: 'kpis/gestao-entradas/painel', element: <ErrorBoundary><GestaoEntradasPage /></ErrorBoundary> },
  { path: 'kpis/grupo-economico/painel', element: <ErrorBoundary><GrupoEconomicoPage /></ErrorBoundary> },
  { path: 'kpis/:pastaId', element: <ErrorBoundary><KpisPastaPage /></ErrorBoundary> },
  { path: 'producao/camasi', element: <ErrorBoundary><ProducaoCamasiPage /></ErrorBoundary> },
  { path: 'pedidos/dash-entregas', element: <ErrorBoundary><DashboardPage /></ErrorBoundary> },
  { path: 'pedidos/sequenciamento-carradas', element: <ErrorBoundary><SequenciamentoCarradasPage /></ErrorBoundary> },
  { path: 'pedidos', element: <ErrorBoundary><PedidosPage /></ErrorBoundary> },
  { path: 'pedidos/encerrados', element: <ErrorBoundary><PedidosEncerradosPage /></ErrorBoundary> },
  { path: 'pedidos/decomposicao', element: <ErrorBoundary><DecomposicaoPage /></ErrorBoundary> },
  { path: 'pedidos/gondolas-porta-paletes', element: <ErrorBoundary><GondolasPortaPaletesPage /></ErrorBoundary> },
  { path: 'pedidos/sycroorder', element: <ErrorBoundary><SycroOrderPage /></ErrorBoundary> },
  { path: 'pedidos/mrp', element: <ErrorBoundary><MRPManagerPage /></ErrorBoundary> },
  { path: 'pedidos/mrp/:id', element: <ErrorBoundary><MRPPage /></ErrorBoundary> },
  { path: 'pedidos/mrp-produtos-em-processo', element: <ErrorBoundary><MRPProdutosEmProcessoPage /></ErrorBoundary> },
  { path: 'pedidos/mrp-dashboard', element: <ErrorBoundary><DashboardMRPPage /></ErrorBoundary> },
  { path: 'pedidos/mpp', element: <ErrorBoundary><MPPPage /></ErrorBoundary> },
  { path: 'pedidos/programacao-setorial', element: <ErrorBoundary><ProgramacaoSetorialPainelPage /></ErrorBoundary> },
  { path: 'pedidos/programacao-producao', element: <ErrorBoundary><ProgramacaoProducaoPage /></ErrorBoundary> },
  {
    path: 'pedidos/programacao-producao/recursos',
    element: (
      <ErrorBoundary>
        <ProgramacaoProducaoRecursosPage />
      </ErrorBoundary>
    ),
  },
  {
    path: 'pedidos/regras-data-entrega',
    element: (
      <ErrorBoundary>
        <RegrasDataEntregaPage />
      </ErrorBoundary>
    ),
  },
  { path: 'pedidos/programacao-producao/novo', element: <ProgramacaoProducaoLegacyRedirect /> },
  { path: 'pedidos/programacao-producao/:id/editar', element: <ProgramacaoProducaoLegacyRedirect /> },
  { path: 'pedidos/programacao-producao/:id/visualizar', element: <ProgramacaoProducaoLegacyRedirect /> },
  { path: 'pedidos/ressup-almox', element: <ErrorBoundary><RessupAlmoxAnalisePage /></ErrorBoundary> },
  { path: 'pedidos/ressup-nao-almox', element: <ErrorBoundary><RessupNaoAlmoxAnalisePage /></ErrorBoundary> },
  { path: 'pedidos/consulta-estoque', element: <ErrorBoundary><ConsultaEstoquePage /></ErrorBoundary> },
  { path: 'pedidos/simulador-propostas', element: <ErrorBoundary><SimuladorPropostasPage /></ErrorBoundary> },
  { path: 'pedidos/acompanhamento-solicitacao', element: <Navigate to="/compras/materiais-a-chegar" replace /> },
  { path: 'pedidos/cobertura-estoque', element: <ErrorBoundary><CoberturaEstoquePage /></ErrorBoundary> },
  { path: 'pedidos/painel-metas/gerencial', element: <ErrorBoundary><PainelProducaoGerencialPage /></ErrorBoundary> },
  { path: 'pedidos/painel-metas/tv', element: <ErrorBoundary><PainelProducaoTvPage /></ErrorBoundary> },
  { path: 'pedidos/painel-metas/metas', element: <ErrorBoundary><PainelProducaoMetasPage /></ErrorBoundary> },
  { path: 'pedidos/painel-metas/apuracao', element: <ErrorBoundary><PainelProducaoApuracaoPage /></ErrorBoundary> },
  { path: 'pedidos/painel-metas/faturamento', element: <ErrorBoundary><PainelFaturamentoPage /></ErrorBoundary> },
  { path: 'suporte', element: <ErrorBoundary><SuportePage /></ErrorBoundary> },
  { path: 'suporte/configuracao', element: <ErrorBoundary><SuporteConfigPage /></ErrorBoundary> },
  { path: 'suporte/amigaco-alucinacoes', element: <ErrorBoundary><AmigacoAlucinacoesPage /></ErrorBoundary> },
  { path: 'heatmap', element: <HeatmapPage /> },
  { path: 'mind-maps', element: <ErrorBoundary><MindMapsPage /></ErrorBoundary> },
  { path: 'mind-maps/novo', element: <MindMapsLegacyRedirect /> },
  { path: 'mind-maps/:id/editar', element: <MindMapsLegacyRedirect /> },
  { path: 'mind-maps/:id/visualizar', element: <MindMapsLegacyRedirect /> },
  { path: 'compras', element: <ComprasPage /> },
  { path: 'compras/dashboard', element: <ComprasDashboardPage /> },
  { path: 'compras/coletas-precos', element: <ColetasPrecosPage /> },
  { path: 'compras/pre-compra', element: <ErrorBoundary><PreCompraPage /></ErrorBoundary> },
  { path: 'compras/painel-rupturas', element: <ErrorBoundary><PainelRupturasPage /></ErrorBoundary> },
  { path: 'compras/double-checkin', element: <ErrorBoundary><DoubleCheckInPage /></ErrorBoundary> },
  { path: 'compras/materiais-a-chegar', element: <ErrorBoundary><MateriaisAChegarPage /></ErrorBoundary> },
  { path: 'compras/rotina/pendencias', element: <ErrorBoundary><PendenciasComprasPage /></ErrorBoundary> },
  { path: 'compras/rotina/solicitacoes', element: <ErrorBoundary><SolicitacoesCompraRotinaPage /></ErrorBoundary> },
  { path: 'precificacao', element: <Navigate to="/engenharia/precificacao" replace /> },
  { path: 'engenharia/precificacao', element: <PrecificacaoPage /> },
  ...qualidadeRoutes,
  { path: 'organico', element: <OrganicoLegacyRedirect /> },
  ...rhRoutes,
  ...pdvRoutes,
  { path: 'financeiro', element: <FinanceiroRedirectPage /> },
  { path: 'financeiro/resumo', element: <FinanceiroRedirectPage /> },
  { path: 'financeiro/dfc', element: <DfcPage /> },
  { path: 'financeiro/dre', element: <ErrorBoundary><DrePage /></ErrorBoundary> },
  { path: 'financeiro/ncg', element: <ErrorBoundary><NcgPage /></ErrorBoundary> },
  { path: 'financeiro/dashboard', element: <ErrorBoundary><DashboardFinanceiroPage /></ErrorBoundary> },
  { path: 'financeiro/carteira-financeira', element: <ErrorBoundary><CarteiraFinanceiraPage /></ErrorBoundary> },
  { path: 'financeiro/diario', element: <ErrorBoundary><DiarioProcessosPage /></ErrorBoundary> },
  { path: 'financeiro/painel-financeiro-comercial', element: <PainelFinanceiroComercialPage /> },
  { path: 'financeiro/renegociacao-contratos', element: <RenegociacaoContratosPage /> },
  { path: 'financeiro/crm', element: <ErrorBoundary><CrmFinanceiroPage /></ErrorBoundary> },
  { path: 'financeiro/rentabilidade-pedidos', element: <ErrorBoundary><RentabilidadePedidosPage /></ErrorBoundary> },
  { path: 'financeiro/conciliacao-cartoes', element: <ErrorBoundary><ConciliacaoCartoesPage /></ErrorBoundary> },
  { path: 'financeiro/juros-desconto-duplicatas', element: <ErrorBoundary><JurosDescontoDuplicatasPage /></ErrorBoundary> },
  { path: 'comercial/painel', element: <Navigate to="/kpis/comercial" replace /> },
  { path: 'comercial/historico-vendas', element: <ErrorBoundary><HistoricoVendasPage /></ErrorBoundary> },
  { path: 'comercial/classificacao-rfv', element: <ErrorBoundary><RfvClientesPage /></ErrorBoundary> },
  { path: 'comercial/comissionamento', element: <ErrorBoundary><ComissionamentoPage /></ErrorBoundary> },
  { path: 'comercial/porta-pallets', element: <ErrorBoundary><PortaPalletsComercialPage /></ErrorBoundary> },
  { path: 'loja/estoque-kits', element: <ErrorBoundary><EstoqueKitsPage /></ErrorBoundary> },
  { path: 'almox-kits', element: <ErrorBoundary><AlmoxKitsPage /></ErrorBoundary> },
  { path: 'logistica/pd-dinamico', element: <ErrorBoundary><PdDinamicoPage /></ErrorBoundary> },
  { path: 'logistica/cubagem/veiculos', element: <ErrorBoundary><VeiculosPage /></ErrorBoundary> },
  { path: 'logistica/cubagem/produtos', element: <ErrorBoundary><ProdutosCubagemPage /></ErrorBoundary> },
  { path: 'logistica/cubagem/simulacao', element: <ErrorBoundary><SimulacaoCubagemPage /></ErrorBoundary> },
  { path: 'recebimento', element: <ErrorBoundary><RecebimentoRedirectPage /></ErrorBoundary> },
  { path: 'recebimento/mesa', element: <ErrorBoundary><GestaoMesaPage /></ErrorBoundary> },
  { path: 'recebimento/digitacao', element: <ErrorBoundary><DigitacaoConferenciaPage /></ErrorBoundary> },
  { path: 'relatorios', element: <RelatoriosPage /> },
  { path: 'integracao', element: <IntegracaoPage /> },
  { path: 'integracao/alteracao-data-entrega-compra', element: <AlteracaoDataEntregaCompraPage /> },
  { path: 'integracao/faturamento-diario', element: <FaturamentoDiarioPage /> },
  { path: 'integracao/pedidos-entrega-vencida', element: <PedidosEntregaVencidaPage /> },
  { path: 'integracao/sms', element: <SmsIntegracaoPage /> },
  { path: 'integracao/email-notificacoes', element: <EmailIntegracaoPage /> },
  { path: 'integracao/credenciais', element: <CredenciaisPage /> },
  { path: 'integracao/credenciais/email', element: <EmailCredenciaisPage /> },
  { path: 'integracao/assistente-ia', element: <AssistenteIaCredenciaisPage /> },
  { path: 'integracao/sistemas-externos', element: <ErrorBoundary><SistemasExternosPage /></ErrorBoundary> },
  { path: 'usuarios', element: <UsuariosPage /> },
  { path: 'usuarios/grupos', element: <UsuariosPage /> },
  { path: 'whatsapp', element: <WhatsAppConnectPage /> },
  { path: 'situacao-api', element: <StatusApiPage /> },
  { path: 'sem-acesso', element: <SemAcessoPage /> },
];
