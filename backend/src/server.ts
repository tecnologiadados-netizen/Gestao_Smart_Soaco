import './load-dotenv.js';
// Garante que NENHUM 500 saia do processo (patch no Node antes do Express)
import http from 'http';
const origWriteHead = http.ServerResponse.prototype.writeHead;
http.ServerResponse.prototype.writeHead = function (
  this: http.ServerResponse,
  statusCode: number,
  ...args: unknown[]
) {
  if (statusCode === 500) statusCode = 503;
  return (origWriteHead as (...a: unknown[]) => unknown).apply(this, [statusCode, ...args]) as ReturnType<typeof origWriteHead>;
};

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import { exec } from 'child_process';
import { promisify } from 'util';
import { loadEnv } from './config/env.js';
import { ensureSqlitePragmas, prisma } from './config/prisma.js';
import app, { BUILD_ID } from './app.js';
import { iniciarCronsWhatsappNotificacao } from './scheduler/whatsappNotificacaoCron.js';
import { iniciarCronsSgqEmailNotificacao } from './scheduler/sgqEmailNotificacaoCron.js';
import { iniciarCronsEmailNotificacao } from './scheduler/emailNotificacaoCron.js';
import { iniciarCronInadimplenteTarefas } from './scheduler/inadimplenteTarefasCron.js';
import { executarRetratoInadimplenciaAgora, iniciarCronInadimplenciaRetrato } from './scheduler/inadimplenciaRetratoCron.js';
import { iniciarCronCamasiTempoProducao } from './scheduler/camasiTempoProducaoCron.js';
import { iniciarCronEspelhoVinculoDoubleCheck } from './scheduler/doubleCheckInEspelhoCron.js';
import { logStatusEnvioNotificacoes } from './config/envioNotificacoes.js';
import { backfillAguardaRespostaLabelsForPendingOrders } from './services/sycroOrderAguardaRespostaLabel.js';
import { migrarFlagTimeComercialLegado } from './utils/timeComercial.js';
import { sincronizarDescricaoEscopoWhatsAppComunicacaoPd } from './services/sycroOrderEscopoWhatsAppSync.js';
import { ensureGrupoMaster } from './config/ensureGrupoMaster.js';
import { ensureDoubleCheckInPermissao } from './config/ensureDoubleCheckInPermissao.js';
import { ensureOrdemProducaoPermissao } from './config/ensureOrdemProducaoPermissao.js';
import { ensureGondolasPermissao } from './config/ensureGondolasPermissao.js';
import { ensureMateriaisAChegarPermissao } from './config/ensureMateriaisAChegarPermissao.js';
import { ensureSolicitacoesCompraPermissao } from './config/ensureSolicitacoesCompraPermissao.js';
import { ensureAlmoxKitsRequisicoesPermissao } from './config/ensureAlmoxKitsRequisicoesPermissao.js';
import { ensureAlmoxKitsAcoesPermissao } from './config/ensureAlmoxKitsAcoesPermissao.js';
import { ensureAlmoxKitsHistoricoPermissao } from './config/ensureAlmoxKitsHistoricoPermissao.js';
import { ensureUsuarioOrganicoVinculo } from './config/ensureUsuarioOrganicoVinculo.js';
import { initPainelProducaoMetas } from './services/painelProducao/painelProducaoTargetsService.js';
import { migrateLegacyRhUploads, rhUploadRoot } from './rh/utils/rhUpload.js';
import {
  migrateLegacyQualidadeUploads,
  qualidadeUploadRoot,
} from './utils/qualidadeUpload.js';

const execAsync = promisify(exec);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.join(__dirname, '..');

/** Caminho do .db: URLs `file:` do Prisma SQLite são relativas a `prisma/schema.prisma`. */
function resolveSqlitePathFromDbUrl(dbUrl: string): string | null {
  if (!dbUrl.startsWith('file:')) return null;
  const rest = dbUrl.slice('file:'.length).replace(/^\/\/\//, '').replace(/^\/\//, '').split('?')[0];
  if (!rest) return null;
  if (path.isAbsolute(rest) || /^[A-Za-z]:[\\/]/.test(rest)) return rest;
  return path.resolve(path.join(backendRoot, 'prisma'), rest);
}

// Em produção encerra o processo; em dev só registra (evita queda ao salvar arquivos / Nomus lento).
function setupProcessHandlers(): void {
  const exitOnFatal = process.env.NODE_ENV === 'production';
  process.on('uncaughtException', (err) => {
    console.error('[uncaughtException]', err?.message ?? err);
    if (err && typeof (err as NodeJS.ErrnoException).stack !== 'undefined') {
      console.error((err as Error).stack);
    }
    if (exitOnFatal) setTimeout(() => process.exit(1), 500);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[unhandledRejection]', reason);
    if (exitOnFatal) setTimeout(() => process.exit(1), 500);
  });
}
setupProcessHandlers();

async function ensureDbReady(): Promise<void> {
  try {
    await execAsync('npx prisma migrate deploy', { cwd: backendRoot });
  } catch (e) {
    console.warn('[startup] Migrate deploy falhou (pode ser normal na primeira vez):', (e as Error)?.message ?? e);
  }
  await ensureSqlitePragmas();
  const dbUrl = process.env.DB_URL?.trim() ?? '';
  console.log(`[startup] SQLite DB_URL=${dbUrl || '(não definido)'}`);
  let userCount: number;
  try {
    userCount = await prisma.usuario.count();
  } catch (e) {
    console.error(
      '[startup] Falha ao contar usuários — seed automático NÃO será executado:',
      (e as Error)?.message ?? e
    );
    throw e;
  }
  console.log(`[startup] ${userCount} usuário(s) na base local.`);
  if (userCount === 0) {
    const sqlitePath = resolveSqlitePathFromDbUrl(dbUrl);
    const sqliteBytes =
      sqlitePath && fs.existsSync(sqlitePath) ? fs.statSync(sqlitePath).size : 0;
    if (sqliteBytes > 512 * 1024) {
      console.error(
        `[startup] 0 usuários mas o arquivo SQLite tem ${sqliteBytes} bytes (${sqlitePath}). Seed automático abortado — confira DB_URL.`
      );
    } else {
      console.log('[startup] Nenhum usuário na base; executando seed (acesso master: admin)...');
      try {
        await execAsync('npx tsx prisma/seed.ts', { cwd: backendRoot });
      } catch (e) {
        console.error('[startup] Erro ao executar seed:', (e as Error)?.message ?? e);
      }
    }
  } else if (userCount <= 2 && process.env.NODE_ENV === 'production') {
    console.warn(
      `[startup] ATENÇÃO: apenas ${userCount} usuário(s) na base local. Se migrou de outro servidor, restaure backend/prisma/dev.db (deploy/restaurar-dev-db.ps1).`
    );
  }
  try {
    await ensureGrupoMaster();
  } catch (e) {
    console.warn('[startup] ensureGrupoMaster:', (e as Error)?.message ?? e);
  }
  try {
    await ensureDoubleCheckInPermissao();
  } catch (e) {
    console.warn('[startup] ensureDoubleCheckInPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureOrdemProducaoPermissao();
  } catch (e) {
    console.warn('[startup] ensureOrdemProducaoPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureGondolasPermissao();
  } catch (e) {
    console.warn('[startup] ensureGondolasPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureMateriaisAChegarPermissao();
  } catch (e) {
    console.warn('[startup] ensureMateriaisAChegarPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureSolicitacoesCompraPermissao();
  } catch (e) {
    console.warn('[startup] ensureSolicitacoesCompraPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureAlmoxKitsRequisicoesPermissao();
  } catch (e) {
    console.warn('[startup] ensureAlmoxKitsRequisicoesPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureAlmoxKitsAcoesPermissao();
  } catch (e) {
    console.warn('[startup] ensureAlmoxKitsAcoesPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureAlmoxKitsHistoricoPermissao();
  } catch (e) {
    console.warn('[startup] ensureAlmoxKitsHistoricoPermissao:', (e as Error)?.message ?? e);
  }
  try {
    await ensureUsuarioOrganicoVinculo();
  } catch (e) {
    console.warn('[startup] ensureUsuarioOrganicoVinculo:', (e as Error)?.message ?? e);
  }
  try {
    const { ensureDoubleCheckInNfPcWhatsappTipo, ensureDoubleCheckInJustificativaOpcoes } =
      await import('./data/doubleCheckInLocalRepository.js');
    await ensureDoubleCheckInNfPcWhatsappTipo();
    await ensureDoubleCheckInJustificativaOpcoes();
  } catch (e) {
    console.warn('[startup] ensureDoubleCheckIn NFxPC:', (e as Error)?.message ?? e);
  }
  try {
    await initPainelProducaoMetas();
  } catch (e) {
    console.warn('[startup] initPainelProducaoMetas:', (e as Error)?.message ?? e);
  }
  try {
    const { seedRhDefaults } = await import('./rh/seedRhDefaults.js');
    await seedRhDefaults();
  } catch (e) {
    console.warn('[startup] seedRhDefaults:', (e as Error)?.message ?? e);
  }
  try {
    const { normalizarMesFaltaPersistido } = await import('./rh/utils/normalizarMesFaltaPersistido.js');
    await normalizarMesFaltaPersistido();
  } catch (e) {
    console.warn('[startup] normalizarMesFaltaPersistido:', (e as Error)?.message ?? e);
  }
  try {
    const { corrigirTrajetoriaPendenciasSecullum } = await import('./rh/utils/corrigirTrajetoriaPendenciasSecullum.js');
    await corrigirTrajetoriaPendenciasSecullum();
  } catch (e) {
    console.warn('[startup] corrigirTrajetoriaPendenciasSecullum:', (e as Error)?.message ?? e);
  }
}

function main(): void {
  let env;
  try {
    env = loadEnv();
  } catch (e) {
    console.error('[startup] Erro ao carregar .env:', (e as Error)?.message ?? e);
    process.exit(1);
  }

  // No dev via raiz (npm run dev), run-backend-loop passa APP_PORT=4000; load-dotenv preserva essa porta.
  const port = env.APP_PORT;
  if (process.env.NODE_ENV !== 'production' && port !== 4000) {
    console.warn(`[startup] Backend na porta ${port}. Proxy e wait-on esperam 4000 — use APP_PORT=4000 ou rode "npm run dev" na raiz.`);
  }
  try {
    const copied = migrateLegacyRhUploads();
    console.log(`[startup] Uploads RH em ${rhUploadRoot}${copied > 0 ? ` (${copied} arquivo(s) copiados da pasta antiga)` : ''}`);
  } catch (e) {
    console.error('[startup] Falha ao preparar uploads RH:', (e as Error)?.message ?? e);
  }
  try {
    const copied = migrateLegacyQualidadeUploads();
    console.log(
      `[startup] Uploads Qualidade em ${qualidadeUploadRoot}${copied > 0 ? ` (${copied} arquivo(s) copiados da pasta antiga)` : ''}`
    );
  } catch (e) {
    console.error(
      '[startup] Falha ao preparar uploads da Qualidade:',
      (e as Error)?.message ?? e
    );
  }
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Servidor rodando em http://0.0.0.0:${port} (acessível na rede)`);
    console.log(`Build: ${BUILD_ID} - confira em http://localhost:${port}/health`);
    // Migrations/seed em segundo plano para não bloquear o callback de listen
    ensureDbReady()
      .then(async () => {
        console.log('[startup] Banco verificado.');
        try {
          const nTime = await migrarFlagTimeComercialLegado();
          if (nTime > 0) {
            console.log(`[startup] Time comercial: ${nTime} usuário(s) migrado(s) do flag antigo para Só Aço.`);
          }
        } catch (e) {
          console.warn('[startup] Migrar flag Time comercial:', (e as Error)?.message ?? e);
        }
        try {
          const r = await backfillAguardaRespostaLabelsForPendingOrders();
          if (r.updated > 0) {
            console.log(
              `[startup] SycroOrder: rótulos "aguarda resposta" recalculados em ${r.updated} de ${r.scanned} card(s) com pendência.`
            );
          }
        } catch (e) {
          console.warn('[startup] Backfill aguarda resposta SycroOrder:', (e as Error)?.message ?? e);
        }
        try {
          const n = await sincronizarDescricaoEscopoWhatsAppComunicacaoPd();
          if (n > 0) {
            console.log(`[startup] Comunicação PD: descrição de ${n} tipo(s) SMS sincronizada.`);
          }
        } catch (e) {
          console.warn('[startup] Sincronizar escopo Loja/Indústria SMS:', (e as Error)?.message ?? e);
        }
        logStatusEnvioNotificacoes();
        iniciarCronsWhatsappNotificacao();
        iniciarCronsSgqEmailNotificacao();
        iniciarCronsEmailNotificacao();
        iniciarCronInadimplenteTarefas();
        iniciarCronInadimplenciaRetrato();
        iniciarCronCamasiTempoProducao();
        iniciarCronEspelhoVinculoDoubleCheck();
        if (process.env.NODE_ENV === 'production') {
          void executarRetratoInadimplenciaAgora();
        }
      })
      .catch((e) => {
        console.warn('[startup] ensureDbReady falhou (servidor já no ar):', (e as Error)?.message ?? e);
      });
  });

  // Evita que conexões idle sejam fechadas e causem "servidor offline" após tempo
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  // Operações longas (Nomus / MRP) podem demorar vários minutos sem enviar bytes — padrão Node ~5 min corta a requisição ("Failed to fetch").
  server.requestTimeout = 0;

  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error('[startup] Erro ao subir servidor:', err.message);
    if (err.code === 'EADDRINUSE') {
      console.error(`Porta ${port} já está em uso. Encerre o processo que a usa ou use outra porta.`);
    }
    process.exit(1);
  });

  startHttpsIfConfigured();
}

/** HTTPS direto no Node (sem nginx). PEM em deploy/ssl/ ou SSL_CERT_FILE / SSL_KEY_FILE; MikroTik: NAT TCP 443 → este host. */
function startHttpsIfConfigured(): void {
  const deploySsl = path.join(backendRoot, '..', 'deploy', 'ssl');
  const pairs: { cert: string; key: string }[] = [];
  if (process.env.SSL_CERT_FILE && process.env.SSL_KEY_FILE) {
    pairs.push({ cert: process.env.SSL_CERT_FILE, key: process.env.SSL_KEY_FILE });
  }
  pairs.push(
    { cert: path.join(deploySsl, 'fullchain.pem'), key: path.join(deploySsl, 'privkey.pem') },
    { cert: path.join(deploySsl, 'gsmartsoaco-chain.pem'), key: path.join(deploySsl, 'gsmartsoaco-key.pem') }
  );
  let certFile = '';
  let keyFile = '';
  for (const p of pairs) {
    if (fs.existsSync(p.cert) && fs.existsSync(p.key)) {
      certFile = p.cert;
      keyFile = p.key;
      break;
    }
  }
  if (!certFile || !keyFile) {
    console.log(
      '[startup] HTTPS não iniciado: defina SSL_CERT_FILE/SSL_KEY_FILE ou coloque PEM em deploy/ssl (ex.: fullchain.pem + privkey.pem; win-acme: gsmartsoaco-chain.pem + gsmartsoaco-key.pem).'
    );
    return;
  }
  const sslPort = Number(process.env.SSL_PORT || '443');
  let credentials: { cert: string; key: string };
  try {
    credentials = {
      cert: fs.readFileSync(certFile, 'utf8'),
      key: fs.readFileSync(keyFile, 'utf8'),
    };
  } catch (e) {
    console.error('[startup] Falha ao ler certificados SSL:', (e as Error).message);
    return;
  }
  const httpsServer = https.createServer(credentials, app);
  httpsServer.keepAliveTimeout = 65000;
  httpsServer.headersTimeout = 66000;
  httpsServer.requestTimeout = 0;
  httpsServer.listen(sslPort, '0.0.0.0', () => {
    console.log(`HTTPS em https://0.0.0.0:${sslPort} (domínio gsmartsoaco.com.br)`);
  });
  httpsServer.on('error', (err: NodeJS.ErrnoException) => {
    console.error('[startup] Erro ao subir HTTPS:', err.message);
    if (err.code === 'EACCES') {
      console.error('Porta 443 costuma exigir executar o Node como Administrador ou usar SSL_PORT=8443 + portproxy 443→8443.');
    }
  });
}

main();
