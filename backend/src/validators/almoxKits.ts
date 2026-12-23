import { z } from 'zod';

export const criarProducaoAlmoxKitSchema = z.object({
  idProdutoKit: z.number().int().positive(),
  quantidade: z.number().positive(),
  observacao: z.string().trim().max(500).optional().nullable(),
  senha: z.string().min(1, 'Digite sua senha.'),
});

export const estornarProducaoAlmoxKitSchema = z.object({
  quantidade: z.number().positive(),
});

export const criarSaidaAlmoxKitSchema = z.object({
  idProdutoKit: z.number().int().positive(),
  quantidade: z.number().positive(),
  idSetorDestino: z.number().int().positive(),
  observacao: z.string().trim().max(500).optional().nullable(),
  senha: z.string().min(1, 'Digite sua senha.'),
  solicitacaoItemId: z.number().int().positive(),
});

export const criarSolicitacaoAlmoxKitSchema = z.object({
  idSetorRequisitante: z.number().int().positive('Escolha o setor requisitante.'),
  itens: z
    .array(
      z.object({
        idProdutoKit: z.number().int().positive(),
        quantidade: z.number().positive(),
        finalidade: z.string().trim().min(1, 'Informe a finalidade.').max(2000),
      }),
    )
    .min(1, 'Inclua pelo menos um kit.')
    .max(40, 'A solicitação pode ter no máximo 40 kits.'),
});

export const cancelarSolicitacaoAlmoxKitSchema = z.object({
  motivo: z.string().trim().min(1, 'Informe o motivo do cancelamento.').max(500),
});

export const estornarSaidaAlmoxKitSchema = z.object({
  quantidade: z.number().positive(),
});
