import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { prisma } from './config/prisma.js';
import authRoutes from './routes/authRoutes.js';
import pedidosRoutes from './routes/pedidosRoutes.js';
import motivosSugestaoRoutes from './routes/motivosSugestaoRoutes.js';
import usuariosRoutes from './routes/usuariosRoutes.js';
import gruposRoutes from './routes/gruposRoutes.js';
import relatoriosRoutes from './routes/relatoriosRoutes.js';
import meRoutes from './routes/meRoutes.js';
import meFavoritosRoutes from './routes/meFavoritosRoutes.js';
import statusRoutes from './routes/statusRoutes.js';
import evolutionRoutes from './routes/evolutionRoutes.js';
import comprasRoutes from './routes/comprasRoutes.js';
import integracaoRoutes from './routes/integracaoRoutes.js';
import sistemasExternosRoutes from './routes/sistemasExternosRoutes.js';
import motivosAlteracaoDataEntregaCompraRoutes from './routes/motivosAlteracaoDataEntregaCompraRoutes.js';
import engenhariaRoutes from './routes/engenhariaRoutes.js';
import sycroorderRoutes from './routes/sycroorderRoutes.js';
import mrpRoutes from './routes/mrpRoutes.js';
import mrpProdutosProcessoRoutes from './routes/mrpProdutosProcessoRoutes.js';
import mppRoutes from './routes/mppRoutes.js';
import pcRoutes from './routes/pcRoutes.js';
import programacaoSetorialRoutes from './routes/programacaoSetorialRoutes.js';
import financeiroRoutes from './routes/financeiroRoutes.js';
import comercialRoutes from './routes/comercialRoutes.js';
import pcpRoutes from './routes/pcpRoutes.js';
import suporteRoutes from './routes/suporteRoutes.js';
import mindMapsRoutes from './routes/mindMapsRoutes.js';
import programacaoProducaoRoutes from './routes/programacaoProducaoRoutes.js';
import logisticaRoutes from './routes/logisticaRoutes.js';
import qualidadeRoutes from './routes/qualidadeRoutes.js';
import rhRoutes from './routes/rhRoutes.js';
import pdvRoutes from './routes/pdvRoutes.js';
import emailSettingsRoutes from './routes/emailSettingsRoutes.js';
import aiSettingsRoutes from './routes/aiSettingsRoutes.js';
import assistenteRoutes from './routes/assistenteRoutes.js';
import painelProducaoRoutes from './routes/painelProducaoRoutes.js';
import producaoCamasiRoutes from './routes/producaoCamasiRoutes.js';
import lojaEstoqueKitsRoutes from './routes/lojaEstoqueKitsRoutes.js';
import almoxKitsRoutes from './routes/almoxKitsRoutes.js';
import recebimentoRoutes from './routes/recebimentoRoutes.js';
import otimizaPublicRoutes from './routes/otimizaPublicRoutes.js';
import { csrfProtect } from './middleware/csrf.js';
import { getDoubleCheckInConferenciaPagina } from './controllers/doubleCheckInConferenciaPaginaController.js';
import { getDoubleCheckInEvidenciaPublica } from './controllers/doubleCheckInController.js';
import { getColetaAprovacaoPagina, postColetaAprovacaoPagina } from './controllers/coletaAprovacaoPaginaController.js';
import { rhUploadRoot } from './rh/utils/rhUpload.js';
import { qualidadeUploadRoot } from './utils/qualidadeUpload.js';

const app = express();

const __dirnameApp = path.dirname(fileURLToPath(import.meta.url));
const backendRootApp = path.join(__dirnameApp, '..');
const uploadsRoot = path.join(backendRootApp, 'var', 'uploads');

// Atrás de nginx/IIS com HTTPS (TRUST_PROXY=true no .env) — necessário para req.secure e cookies corretos
if (process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}

// Let's Encrypt HTTP-01: win-acme com --webroot = backend/var (arquivos em var/.well-known/acme-challenge/).
const acmeWellKnownRoot = path.join(backendRootApp, 'var', '.well-known');
fs.mkdirSync(path.join(acmeWellKnownRoot, 'acme-challenge'), { recursive: true });
app.use(
  '/.well-known',
  express.static(acmeWellKnownRoot, { dotfiles: 'allow', index: false, maxAge: 0 })
);
fs.mkdirSync(uploadsRoot, { recursive: true });
fs.mkdirSync(path.join(uploadsRoot, 'sistemas-externos'), { recursive: true });
fs.mkdirSync(rhUploadRoot, { recursive: true });
fs.mkdirSync(qualidadeUploadRoot, { recursive: true });
// RH e Qualidade ficam fora do repositório. O mount genérico ainda serve cópias legadas.
app.use('/uploads/rh', express.static(rhUploadRoot, { maxAge: 0 }));
app.use('/uploads/qualidade', express.static(qualidadeUploadRoot, { maxAge: 0 }));
app.use('/uploads', express.static(uploadsRoot, { maxAge: 0 }));

// Só ative no .env se o Node receber HTTP direto na borda (sem Caddy/nginx TLS).
// Atrás do Caddy: deixe FORCE_HTTPS_REDIRECT=false e TRUST_PROXY=true — senão loop 301.
if (process.env.FORCE_HTTPS_REDIRECT === 'true') {
  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/.well-known')) return next();
    if (req.path === '/health') return next();
    const forwarded = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      ?.trim()
      .toLowerCase();
    if (req.secure || forwarded === 'https') return next();
    const host = (req.headers.host || '').split(':')[0];
    if (!host) return next();
    return res.redirect(301, `https://${host}${req.originalUrl || '/'}`);
  });
}

// Garante que nenhuma rota devolva 500 (evita "Internal Server Error" no frontend)
app.use((_req: express.Request, res: express.Response, next: express.NextFunction) => {
  const origStatus = res.status.bind(res);
  res.status = function (code: number | undefined) {
    if (code === 500) code = 503;
    return origStatus(code as number);
  };
  const origWriteHead = res.writeHead.bind(res);
  res.writeHead = function (this: express.Response, statusCode: number, ...args: unknown[]) {
    if (statusCode === 500) statusCode = 503;
    return origWriteHead(statusCode, ...args);
  };
  // Intercepta atribuição direta a statusCode (ex.: handler de erro padrão do Express)
  let statusCodeValue = (res as express.Response & { statusCode: number }).statusCode;
  Object.defineProperty(res, 'statusCode', {
    get() {
      return statusCodeValue;
    },
    set(v: number) {
      statusCodeValue = v === 500 ? 503 : v;
    },
    enumerable: true,
    configurable: true,
  });
  // Última linha de defesa: ao enviar a resposta, se status for 500 vira 503
  const origEnd = res.end.bind(res);
  (res.end as (chunk?: unknown, encoding?: unknown, cb?: unknown) => express.Response) = function (...args: unknown[]) {
    if (statusCodeValue === 500) statusCodeValue = 503;
    return origEnd(...(args as Parameters<typeof origEnd>));
  };
  // Intercepta res.send/res.json (Express usa statusCode ao enviar)
  const origSend = res.send.bind(res);
  res.send = function (body?: unknown) {
    if (statusCodeValue === 500) statusCodeValue = 503;
    return origSend(body);
  };
  next();
});

// CORS: permite qualquer origem (acesso interno e externo). Reflete a origem para credentials.
app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token', 'X-Api-Key', 'Accept'],
  })
);

// GET /auth/ping — só CORS (sem cookieParser/body/csrf) para nunca dar 500
app.get('/auth/ping', (_req: express.Request, res: express.Response) => {
  try {
    if (!res.headersSent) res.status(200).json({ ok: true, msg: 'Backend OK' });
  } catch {
    if (!res.headersSent) res.status(503).json({ error: 'Serviço indisponível.' });
  }
});

app.use(cookieParser());

// Body JSON: em erro de parsing definimos req.body = {} (nunca repassar erro)
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  // 80mb: importação em lote e anexos do SGQ (arquivo de 25MB vira ~34MB em base64).
  express.json({ limit: '80mb' })(req, res, (err: unknown) => {
    if (err) (req as express.Request & { body?: unknown }).body = {};
    next();
  });
});
app.use(csrfProtect);

// Rotas públicas (login, logout, csrf)
app.use('/auth', authRoutes);

// Rotas protegidas (API)
app.use('/api/pedidos', pedidosRoutes);
app.use('/api/motivos-sugestao', motivosSugestaoRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/grupos', gruposRoutes);
app.use('/api/relatorios', relatoriosRoutes);
app.use('/api/me', meRoutes);
app.use('/api/me/favoritos', meFavoritosRoutes);
app.use('/api/status', statusRoutes);
app.use('/api/evolution', evolutionRoutes);
app.use('/api/compras', comprasRoutes);
app.use('/api/integracao', integracaoRoutes);
app.use('/api/sistemas-externos', sistemasExternosRoutes);
app.use('/api/integracao/motivos-alteracao-data-entrega-compra', motivosAlteracaoDataEntregaCompraRoutes);
app.use('/api/engenharia', engenhariaRoutes);
app.use('/api/sycroorder', sycroorderRoutes);
app.use('/api/mrp', mrpRoutes);
app.use('/api/mrp-produtos-processo', mrpProdutosProcessoRoutes);
app.use('/api/mpp', mppRoutes);
app.use('/api/pc', pcRoutes);
app.use('/api/programacao-setorial', programacaoSetorialRoutes);
app.use('/api/financeiro', financeiroRoutes);
app.use('/api/comercial', comercialRoutes);
app.use('/api/suporte', suporteRoutes);
app.use('/api/mind-maps', mindMapsRoutes);
app.use('/api/programacao-producao', programacaoProducaoRoutes);
app.use('/api/pcp', pcpRoutes);
app.use('/api/logistica', logisticaRoutes);
app.use('/api/qualidade', qualidadeRoutes);
app.use('/api/rh', rhRoutes);
app.use('/api/pdv', pdvRoutes);
app.use('/api/email-settings', emailSettingsRoutes);
app.use('/api/ai-settings', aiSettingsRoutes);
app.use('/api/assistente', assistenteRoutes);
app.use('/api/painel-producao', painelProducaoRoutes);
app.use('/api/producao-camasi', producaoCamasiRoutes);
app.use('/api/loja/estoque-kits', lojaEstoqueKitsRoutes);
app.use('/api/almox-kits', almoxKitsRoutes);
app.use('/api/recebimento', recebimentoRoutes);
// Otimiza consulta a previsão atual do Gerenciador (chave X-Api-Key, sem login).
app.use('/api/public/otimiza', otimizaPublicRoutes);

// Header em todas as respostas para conferir na outra máquina se está rodando o build novo
export const BUILD_ID = 'pedidos-no-csrf-v1';
app.use((_req, res, next) => {
  res.setHeader('X-Build', BUILD_ID);
  next();
});

// Health (inclui teste do banco para diagnóstico)
app.get('/health', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  let db: 'ok' | 'erro' = 'ok';
  try {
    await prisma.usuario.count();
  } catch (e) {
    db = 'erro';
    console.error('[health] Banco falhou:', (e as Error)?.message);
  }
  res.json({ ok: true, build: BUILD_ID, db });
});

// Link permanente do WhatsApp (conferência NF × PC). Antes do SPA para não cair no login.
app.get('/c/:token', (req, res, next) => {
  getDoubleCheckInConferenciaPagina(req, res).catch(next);
});

app.get('/api/public/double-checkin/espelho/:token', (req, res, next) => {
  getDoubleCheckInEvidenciaPublica(req, res).catch(next);
});

app.get('/a/:token', (req, res, next) => {
  getColetaAprovacaoPagina(req, res).catch(next);
});
app.post('/a/:token', express.urlencoded({ extended: false, limit: '1mb' }), (req, res, next) => {
  postColetaAprovacaoPagina(req, res).catch(next);
});

// Frontend estático (build em backend/public). Também com "npm run dev" na raiz: NODE_ENV pode vir
// como development do processo pai e o .env não sobrescreve (override:false) — o site no domínio :80→:4000 ficaria sem SPA.
const publicDir = path.join(backendRootApp, 'public');
const spaIndex = path.join(publicDir, 'index.html');
if (fs.existsSync(spaIndex)) {
  app.use(
    express.static(publicDir, {
      // index.html nunca em cache — evita usuários com bundle antigo (ex.: painel sem “Em construção”).
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })
  );
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'Rota da API não encontrada.' });
      return;
    }
    // JS/CSS com hash ausente não podem cair no index.html — o browser tenta
    // executar HTML como módulo e a tela fica em branco.
    if (
      req.path.startsWith('/assets/') ||
      req.path.startsWith('/src/') ||
      req.path.startsWith('/@') ||
      /\.[a-z0-9]+$/i.test(req.path)
    ) {
      res.status(404).type('text/plain').send('Arquivo estático não encontrado.');
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(spaIndex);
  });
}

// Tratamento global de erros (503 para não quebrar frontend com "500 Internal Server Error")
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error('[Express] Erro não tratado:', msg);
  try {
    if (!res.headersSent) {
      res.status(503).json({ error: 'Serviço temporariamente indisponível. Tente novamente.' });
    }
  } catch (e) {
    console.error('[Express] Erro ao enviar resposta de erro:', (e as Error)?.message);
  }
});

export default app;
