import { apiJson, getApiBase, getCsrfToken, getStoredToken, resolveUploadUrl } from './client';

export type OrigemSistemaRotina = 'interno' | 'externo';

export type SistemaExterno = {
  id: number;
  nome: string;
  url: string;
  descricao: string | null;
  ordem: number;
  ativo: boolean;
  origem: OrigemSistemaRotina;
  previewUrl: string | null;
  previewAtualizadoEm: string | null;
};

export type SistemaExternoSave = {
  nome: string;
  url: string;
  descricao?: string | null;
  ordem?: number;
  ativo?: boolean;
  origem?: OrigemSistemaRotina;
};

export function rotuloOrigemSistema(origem: OrigemSistemaRotina | string | null | undefined): string {
  return origem === 'externo' ? 'Externo' : 'Interno';
}

export function previewSistemaSrc(previewUrl: string | null | undefined): string {
  if (!previewUrl) return '';
  return resolveUploadUrl(previewUrl);
}

export async function listarSistemasExternosInicio(): Promise<SistemaExterno[]> {
  const data = await apiJson<{ itens: SistemaExterno[] }>('/api/sistemas-externos');
  return data.itens ?? [];
}

export async function listarSistemasExternosAdmin(): Promise<SistemaExterno[]> {
  const data = await apiJson<{ itens: SistemaExterno[] }>('/api/integracao/sistemas-externos');
  return data.itens ?? [];
}

export async function criarSistemaExterno(body: SistemaExternoSave): Promise<SistemaExterno> {
  const data = await apiJson<{ item: SistemaExterno }>('/api/integracao/sistemas-externos', {
    method: 'POST',
    body,
  } as { method: string; body: unknown });
  return data.item;
}

export async function atualizarSistemaExterno(id: number, body: SistemaExternoSave): Promise<SistemaExterno> {
  const data = await apiJson<{ item: SistemaExterno }>(`/api/integracao/sistemas-externos/${id}`, {
    method: 'PUT',
    body,
  } as { method: string; body: unknown });
  return data.item;
}

export async function definirAtivoSistemaExterno(id: number, ativo: boolean): Promise<SistemaExterno> {
  const data = await apiJson<{ item: SistemaExterno }>(`/api/integracao/sistemas-externos/${id}/ativo`, {
    method: 'PATCH',
    body: { ativo },
  } as { method: string; body: unknown });
  return data.item;
}

export async function excluirSistemaExterno(id: number, senha: string): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/integracao/sistemas-externos/${id}`, {
    method: 'DELETE',
    body: { senha },
  } as { method: string; body: unknown });
}

export async function capturarPreviewSistemaExterno(id: number): Promise<SistemaExterno> {
  const data = await apiJson<{ item: SistemaExterno }>(`/api/integracao/sistemas-externos/${id}/capturar-previa`, {
    method: 'POST',
    body: {},
  } as { method: string; body: unknown });
  return data.item;
}

export async function enviarPreviewSistemaExterno(id: number, arquivo: File): Promise<SistemaExterno> {
  const csrf = await getCsrfToken();
  const token = getStoredToken();
  const fd = new FormData();
  fd.append('arquivo', arquivo);
  const res = await fetch(`${getApiBase()}/api/integracao/sistemas-externos/${id}/previa`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
    },
    body: fd,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; item?: SistemaExterno };
  if (!res.ok || !data.item) {
    throw new Error(data.error || 'Não foi possível enviar a prévia.');
  }
  return data.item;
}
