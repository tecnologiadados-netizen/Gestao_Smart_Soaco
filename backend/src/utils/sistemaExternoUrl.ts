/** Normaliza e valida o link de um sistema externo (http/https). */
export function normalizarUrlSistemaExterno(raw: unknown): string {
  const texto = String(raw ?? '').trim();
  if (!texto) {
    throw new Error('Informe o link de acesso.');
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(texto) && !/^https?:\/\//i.test(texto)) {
    throw new Error('O link deve começar com http:// ou https://.');
  }
  const comProtocolo = /^https?:\/\//i.test(texto) ? texto : `https://${texto}`;
  let parsed: URL;
  try {
    parsed = new URL(comProtocolo);
  } catch {
    throw new Error('Link de acesso inválido.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('O link deve começar com http:// ou https://.');
  }
  if (!parsed.hostname) {
    throw new Error('Link de acesso inválido.');
  }
  return parsed.toString();
}

export function hostExibicaoSistemaExterno(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/$/, '');
  } catch {
    return url;
  }
}
