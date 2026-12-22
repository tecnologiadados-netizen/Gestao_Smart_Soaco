import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import tls from 'tls';

function pastasCerts(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  return [
    join(here, 'certs'),
    join(process.cwd(), 'src', 'pdv', 'fiscal', 'certs'),
    join(process.cwd(), 'backend', 'src', 'pdv', 'fiscal', 'certs'),
    join(process.cwd(), 'dist', 'pdv', 'fiscal', 'certs'),
  ];
}

function lerPemsIcpBrasil(): string[] {
  for (const pasta of pastasCerts()) {
    if (!existsSync(pasta)) continue;
    const pems = readdirSync(pasta)
      .filter((nome) => nome.toLowerCase().endsWith('.crt') || nome.toLowerCase().endsWith('.pem'))
      .map((nome) => readFileSync(join(pasta, nome), 'utf8').trim())
      .filter((pem) => pem.includes('BEGIN CERTIFICATE'));
    if (pems.length) return pems;
  }
  return [];
}

let cache: string[] | null = null;

/** CAs do Node + raízes oficiais ICP-Brasil usadas pelos webservices da SEFAZ. */
export function casParaSefaz(): string[] {
  if (!cache) {
    cache = [...tls.rootCertificates, ...lerPemsIcpBrasil()];
  }
  return cache;
}

export function quantidadeCasIcpBrasil(): number {
  return lerPemsIcpBrasil().length;
}
