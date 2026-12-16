import type { MindMapNode, MindMapObservation } from './types';
import { MAX_NODE_OBSERVATIONS } from './types';
import { cloneNodeWithNewIds, createEmptyNode } from './defaults';

export function findNode(root: MindMapNode, id: string): MindMapNode | null {
  if (root.id === id) return root;
  for (const ch of root.children) {
    const f = findNode(ch, id);
    if (f) return f;
  }
  return null;
}

export function findParent(root: MindMapNode, id: string): MindMapNode | null {
  for (const ch of root.children) {
    if (ch.id === id) return root;
    const p = findParent(ch, id);
    if (p) return p;
  }
  return null;
}

export function isRoot(root: MindMapNode, id: string): boolean {
  return root.id === id;
}

export function collectIds(node: MindMapNode, out: string[] = []): string[] {
  out.push(node.id);
  if (!node.collapsed) {
    for (const ch of node.children) collectIds(ch, out);
  }
  return out;
}

/** Chave de seleção de balão: `obs:<nodeId>:<index>`. */
export function obsSelKey(nodeId: string, index: number): string {
  return `obs:${nodeId}:${index}`;
}

export function parseObsSelKey(key: string): { nodeId: string; index: number } | null {
  if (!key.startsWith('obs:')) return null;
  const rest = key.slice(4);
  const i = rest.lastIndexOf(':');
  if (i <= 0) return null;
  const nodeId = rest.slice(0, i);
  const index = Number(rest.slice(i + 1));
  if (!nodeId || !Number.isInteger(index) || index < 0) return null;
  return { nodeId, index };
}

export function isNodeSelKey(key: string): boolean {
  return !key.startsWith('obs:');
}

/** Lista efetiva de observações (inclui legado `observation`). */
export function listObservations(n: MindMapNode): MindMapObservation[] {
  if (Array.isArray(n.observations) && n.observations.length > 0) {
    return n.observations
      .filter((o) => o?.text != null && String(o.text).trim() !== '')
      .slice(0, MAX_NODE_OBSERVATIONS);
  }
  if (n.observation?.text?.trim()) return [n.observation];
  return [];
}

/** Grava `observations` e remove o campo legado. */
export function withObservations(n: MindMapNode, list: MindMapObservation[]): MindMapNode {
  const { observation: _legacy, observations: _old, ...rest } = n;
  const cleaned = list
    .filter((o) => o?.text != null && String(o.text).trim() !== '')
    .slice(0, MAX_NODE_OBSERVATIONS);
  if (cleaned.length === 0) return rest as MindMapNode;
  return { ...(rest as MindMapNode), observations: cleaned };
}

/** Normaliza árvore ao carregar (migra `observation` → `observations`). */
export function normalizeMindMapRoot(root: MindMapNode): MindMapNode {
  const walk = (n: MindMapNode): MindMapNode => {
    const list = listObservations(n);
    const base = withObservations({ ...n, children: [] }, list);
    return { ...base, children: n.children.map(walk) };
  };
  return walk(root);
}

export function deleteNodes(root: MindMapNode, ids: Set<string>): MindMapNode {
  if (ids.has(root.id)) return root;
  const walk = (n: MindMapNode): MindMapNode => ({
    ...n,
    children: n.children.filter((c) => !ids.has(c.id)).map(walk),
  });
  return walk(root);
}

/**
 * Remove balões de observação pelos índices (sem apagar o nó).
 * Índices são aplicados do maior para o menor.
 */
export function removeObservationsAt(
  root: MindMapNode,
  nodeId: string,
  indices: number[]
): MindMapNode {
  const unique = [...new Set(indices)].sort((a, b) => b - a);
  if (unique.length === 0) return root;
  return updateNodeInTree(root, nodeId, (n) => {
    const list = [...listObservations(n)];
    for (const i of unique) {
      if (i >= 0 && i < list.length) list.splice(i, 1);
    }
    return withObservations(n, list);
  });
}

export function addObservation(
  root: MindMapNode,
  nodeId: string,
  observation: MindMapObservation
): MindMapNode {
  return updateNodeInTree(root, nodeId, (n) => {
    const list = listObservations(n);
    if (list.length >= MAX_NODE_OBSERVATIONS) return n;
    return withObservations(n, [...list, observation]);
  });
}

export function updateObservationAt(
  root: MindMapNode,
  nodeId: string,
  index: number,
  observation: MindMapObservation | undefined
): MindMapNode {
  return updateNodeInTree(root, nodeId, (n) => {
    const list = [...listObservations(n)];
    if (index < 0 || index >= list.length) return n;
    if (observation === undefined) {
      list.splice(index, 1);
    } else {
      list[index] = observation;
    }
    return withObservations(n, list);
  });
}

export function addChildToNode(parent: MindMapNode, text = 'Novo tópico'): MindMapNode {
  return {
    ...parent,
    collapsed: false,
    children: [...parent.children, createEmptyNode(text)],
  };
}

export function updateNodeInTree(
  root: MindMapNode,
  id: string,
  updater: (n: MindMapNode) => MindMapNode
): MindMapNode {
  if (root.id === id) return updater(root);
  return {
    ...root,
    children: root.children.map((ch) => updateNodeInTree(ch, id, updater)),
  };
}

export function applyToSelected(
  root: MindMapNode,
  ids: Set<string>,
  updater: (n: MindMapNode) => MindMapNode
): MindMapNode {
  if (ids.has(root.id)) return updater(root);
  return {
    ...root,
    children: root.children.map((ch) => applyToSelected(ch, ids, updater)),
  };
}

export function resetOffsets(root: MindMapNode, ids?: Set<string>): MindMapNode {
  const resetOne = (n: MindMapNode): MindMapNode => ({
    ...n,
    offsetX: 0,
    offsetY: 0,
    children: n.children.map(resetOne),
  });
  if (!ids || ids.size === 0) return resetOne(root);
  return applyToSelected(root, ids, (n) => ({
    ...n,
    offsetX: 0,
    offsetY: 0,
  }));
}

export function branchSelected(root: MindMapNode, ids: Set<string>): MindMapNode {
  return applyToSelected(root, ids, (n) => addChildToNode(n, 'Ramificação'));
}

export function setCollapsed(root: MindMapNode, ids: Set<string>, collapsed: boolean): MindMapNode {
  return applyToSelected(root, ids, (n) => ({ ...n, collapsed }));
}

export function moveSelection(
  root: MindMapNode,
  ids: Set<string>,
  dx: number,
  dy: number
): MindMapNode {
  return applyToSelected(root, ids, (n) => ({
    ...n,
    offsetX: (n.offsetX ?? 0) + dx,
    offsetY: (n.offsetY ?? 0) + dy,
  }));
}

export function resizeNode(
  root: MindMapNode,
  id: string,
  width: number,
  height: number
): MindMapNode {
  return updateNodeInTree(root, id, (n) => ({
    ...n,
    width,
    height,
    userSized: true,
  }));
}

export function moveObservation(
  root: MindMapNode,
  nodeId: string,
  index: number,
  dx: number,
  dy: number
): MindMapNode {
  return updateNodeInTree(root, nodeId, (n) => {
    const list = [...listObservations(n)];
    const obs = list[index];
    if (!obs) return n;
    list[index] = {
      ...obs,
      offsetX: (obs.offsetX ?? 4) + dx,
      offsetY: (obs.offsetY ?? 0) + dy,
    };
    return withObservations(n, list);
  });
}

/**
 * Raízes da seleção: nós selecionados cujo pai não está selecionado.
 * (Preserva a estrutura do grupo ao copiar.)
 */
export function selectionForestRoots(root: MindMapNode, selectedIds: Set<string>): MindMapNode[] {
  const roots: MindMapNode[] = [];
  for (const id of selectedIds) {
    if (!isNodeSelKey(id)) continue;
    if (isRoot(root, id)) continue; // não copia a raiz do mapa
    const node = findNode(root, id);
    if (!node) continue;
    const parent = findParent(root, id);
    if (parent && selectedIds.has(parent.id)) continue;
    roots.push(node);
  }
  return roots;
}

/** Conta nós em uma floresta. */
export function countNodesInForest(nodes: MindMapNode[]): number {
  let n = 0;
  const walk = (node: MindMapNode) => {
    n += 1;
    for (const ch of node.children) walk(ch);
  };
  for (const node of nodes) walk(node);
  return n;
}

/** Clona as raízes da seleção (subárvores completas) com novos ids. */
export function copySelectionForest(root: MindMapNode, selectedIds: Set<string>): MindMapNode[] {
  return selectionForestRoots(root, selectedIds).map(cloneNodeWithNewIds);
}

/** Anexa clones como filhos do nó pai (expande o pai se estiver recolhido). */
export function pasteForestUnder(
  root: MindMapNode,
  parentId: string,
  forest: MindMapNode[]
): { root: MindMapNode; pastedIds: string[] } {
  if (forest.length === 0) return { root, pastedIds: [] };
  // Sempre novos ids para permitir colar várias vezes.
  const clones = forest.map(cloneNodeWithNewIds);
  const pastedIds = clones.map((n) => n.id);
  const next = updateNodeInTree(root, parentId, (n) => ({
    ...n,
    collapsed: false,
    children: [...n.children, ...clones],
  }));
  return { root: next, pastedIds };
}
