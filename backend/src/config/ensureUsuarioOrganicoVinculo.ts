/**
 * Vincula usuários ao orgânico quando o nome coincide com um colaborador ativo.
 * Só grava quando o nome aponta para uma única matrícula.
 */
import { prisma } from './prisma.js';
import { listarColaboradoresOrganicoAtivos, normalizarNomeColaborador } from '../utils/usuarioOrganico.js';

const MARCADOR = 'usuario.organico.vinculo.v1';

export async function ensureUsuarioOrganicoVinculo(): Promise<void> {
  const feito = await prisma.config.findUnique({ where: { key: MARCADOR } });
  if (feito) return;

  const [usuarios, colaboradores] = await Promise.all([
    prisma.usuario.findMany({
      where: { matricula: null },
      select: { id: true, nome: true },
    }),
    listarColaboradoresOrganicoAtivos(),
  ]);

  const porNome = new Map<string, typeof colaboradores>();
  for (const colaborador of colaboradores) {
    const chave = normalizarNomeColaborador(colaborador.nome);
    if (!chave) continue;
    const lista = porNome.get(chave) ?? [];
    lista.push(colaborador);
    porNome.set(chave, lista);
  }

  let vinculados = 0;
  for (const usuario of usuarios) {
    const chave = normalizarNomeColaborador(usuario.nome);
    if (!chave) continue;
    const hits = porNome.get(chave) ?? [];
    if (hits.length !== 1) continue;
    const colaborador = hits[0];
    await prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        matricula: colaborador.matricula,
        setor: colaborador.setor || null,
        nome: colaborador.nome,
      },
    });
    vinculados += 1;
  }

  await prisma.config.create({ data: { key: MARCADOR, value: String(vinculados) } });
  console.log(`[startup] ensureUsuarioOrganicoVinculo: ${vinculados} usuário(s) vinculados ao orgânico.`);
}
