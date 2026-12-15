/**
 * Pedido de compra citado pelo fornecedor no XML da NF-e.
 * O número da Só Aço é PC seguido dos dígitos. Entra o campo oficial (xPed)
 * e o texto livre da descrição, do item, do complemento e da observação fiscal.
 * Pedido de venda do fornecedor e código de produto (EPC, MPC) ficam de fora.
 */

export const ORIGENS_PEDIDO_MENCIONADO = ['xPed', 'descricao', 'item', 'complemento', 'fisco'] as const;

export type OrigemPedidoMencionado = (typeof ORIGENS_PEDIDO_MENCIONADO)[number];

export type PedidoMencionadoXml = {
  nome: string;
  origens: OrigemPedidoMencionado[];
};

const TAGS: Array<{ tag: string; origem: OrigemPedidoMencionado }> = [
  { tag: 'xPed', origem: 'xPed' },
  { tag: 'xProd', origem: 'descricao' },
  { tag: 'infAdProd', origem: 'item' },
  { tag: 'infCpl', origem: 'complemento' },
  { tag: 'infAdFisco', origem: 'fisco' },
];

const RE_TAG = (tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'gi');
const RE_PC = /(?:^|[^A-Za-z0-9])PC[ .\-/]*(\d{4,7})(?!\d)/gi;

function decodificarXml(texto: string): string {
  return texto
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'");
}

function textosDaTag(xml: string, tag: string): string[] {
  const re = RE_TAG(tag);
  const saida: string[] = [];
  let achado: RegExpExecArray | null;
  while ((achado = re.exec(xml))) {
    const texto = decodificarXml(achado[1] ?? '').trim();
    if (texto) saida.push(texto);
  }
  return saida;
}

export function extrairPedidosMencionadosXml(xml: string | null | undefined): PedidoMencionadoXml[] {
  if (!xml || !xml.includes('PC')) return [];
  const mapa = new Map<string, Set<OrigemPedidoMencionado>>();
  for (const { tag, origem } of TAGS) {
    for (const texto of textosDaTag(xml, tag)) {
      RE_PC.lastIndex = 0;
      let achado: RegExpExecArray | null;
      while ((achado = RE_PC.exec(texto))) {
        const nome = `PC${achado[1]}`;
        const origens = mapa.get(nome) ?? new Set<OrigemPedidoMencionado>();
        origens.add(origem);
        mapa.set(nome, origens);
      }
    }
  }
  return [...mapa.entries()]
    .map(([nome, origens]) => ({
      nome,
      origens: ORIGENS_PEDIDO_MENCIONADO.filter((origem) => origens.has(origem)),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
