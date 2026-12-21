import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createMindMap,
  getMindMap,
  updateMindMap,
} from '../../api/mindMaps';
import { downloadMindMapHtml } from '../../utils/exportMindMapHtml';
import { exportMindMapPdf } from '../../utils/exportMindMapPdf';
import { imageUrlToDataUrl } from '../../utils/imageDataUrl';
import { fitTextareaHeight } from './autoResizeTextarea';
import { createDemoRoot } from './defaults';
import { bezierPath, computeLayout, measureObservation, measureText } from './layout';
import {
  addChildToNode,
  addObservation,
  branchSelected,
  copySelectionForest,
  countNodesInForest,
  deleteNodes,
  findNode,
  findParent,
  isNodeSelKey,
  isRoot,
  listObservations,
  moveObservation,
  moveSelection,
  normalizeMindMapRoot,
  obsSelKey,
  parseObsSelKey,
  pasteForestUnder,
  removeObservationsAt,
  resetOffsets,
  resizeNode,
  selectionForestRoots,
  setCollapsed,
  updateNodeInTree,
  updateObservationAt,
} from './treeUtils';
import { useMindMapHistory } from './useMindMapHistory';
import type { MindMapNode } from './types';
import {
  DEFAULT_OBS_OFFSET_Y,
  EDGE_COLOR,
  FONT_FAMILIES,
  MAX_NODE_OBSERVATIONS,
  MIN_NODE_H,
  MIN_NODE_W,
  MIN_OBS_H,
  MIN_OBS_W,
  OBS_EDGE_COLOR,
  PALETTE_COLORS,
} from './types';
import './MindMapEditor.css';

interface Props {
  mapId?: string;
  readOnly?: boolean;
  onSair: () => void;
  onSaved?: () => void;
}

const BTN_SECONDARY =
  'px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 font-medium text-sm hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600';

const BTN_PRIMARY =
  'px-3 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white font-medium text-sm transition';

/** Teto alto só para o textarea; a caixinha cresce com o texto (sem cortar). */
const MAX_NODE_EDIT_H = 1200;
const MAX_OBS_EDIT_H = 160;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2;
const ZOOM_WHEEL_SENSITIVITY = 0.002;
const ZOOM_BTN_STEP = 0.12;
/** Debounce do salvamento automático após alterações. */
const AUTOSAVE_MS = 1200;

function BotaoTelaCheia({ ativo, onClick }: { ativo: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mind-map-editor__icon-btn"
      title={ativo ? 'Sair da tela cheia' : 'Tela cheia'}
      aria-label={ativo ? 'Sair da tela cheia' : 'Visualizar em tela cheia'}
      aria-pressed={ativo}
    >
      {ativo ? (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
        </svg>
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
      )}
    </button>
  );
}

export default function MindMapEditor({ mapId, readOnly = false, onSair, onSaved }: Props) {
  const canEdit = !readOnly;

  const [mapUid, setMapUid] = useState<string | undefined>(mapId);
  const [mapName, setMapName] = useState('Novo mapa');
  const [mapDescription, setMapDescription] = useState('');
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [zoom, setZoom] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(!!mapId);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [confirmSairAberto, setConfirmSairAberto] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  const [sideAberto, setSideAberto] = useState(true);

  const rootRef = useRef<HTMLDivElement>(null);
  const {
    root,
    setRoot,
    undo,
    redo,
    checkpoint,
    resetHistory,
    canUndo,
    canRedo,
  } = useMindMapHistory(createDemoRoot());
  const [selection, setSelection] = useState<Set<string>>(() => new Set([root.id]));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editingObs, setEditingObs] = useState<{ nodeId: string; index: number } | null>(null);
  const [editObsText, setEditObsText] = useState('');

  const canvasRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const nodeTextareaRef = useRef<HTMLTextAreaElement>(null);
  const obsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; ids: string[] } | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const marqueeRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const resizeRef = useRef<{ id: string; startW: number; startH: number; startX: number; startY: number } | null>(null);
  const obsDragRef = useRef<{
    nodeId: string;
    index: number;
    startX: number;
    startY: number;
  } | null>(null);
  /** Floresta copiada (Ctrl/⌘+C) para colar sob outro pai. */
  const clipboardRef = useRef<MindMapNode[]>([]);
  const [clipboardCount, setClipboardCount] = useState(0);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const dirtyGenRef = useRef(0);
  const savingRef = useRef(false);
  const mapUidRef = useRef(mapUid);
  const savePayloadRef = useRef({
    mapName,
    mapDescription,
    root,
    pan,
    zoom,
  });
  mapUidRef.current = mapUid;
  savePayloadRef.current = { mapName, mapDescription, root, pan, zoom };

  const layout = useMemo(() => computeLayout(root), [root]);

  useEffect(() => {
    void imageUrlToDataUrl('/logo-soaco.png').then(setLogoBase64);
  }, []);

  useEffect(() => {
    if (!mapId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getMindMap(mapId)
      .then((m) => {
        setMapUid(m.id);
        setMapName(m.name);
        setMapDescription(m.mapDescription ?? '');
        setPan(m.pan);
        setZoom(m.zoom);
        const normalized = normalizeMindMapRoot(m.root as MindMapNode);
        resetHistory(normalized);
        setSelection(new Set([normalized.id]));
        setDirty(false);
      })
      .catch((e) => setStatusMsg(e instanceof Error ? e.message : 'Erro ao carregar.'))
      .finally(() => setLoading(false));
  }, [mapId, resetHistory]);

  const markDirty = useCallback(() => {
    if (!canEdit) return;
    dirtyGenRef.current += 1;
    setDirty(true);
  }, [canEdit]);

  const startPanDrag = useCallback(
    (clientX: number, clientY: number) => {
      panDragRef.current = { startX: clientX, startY: clientY, panX: pan.x, panY: pan.y };
      setIsPanning(true);
    },
    [pan]
  );

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const el = canvasRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const worldToCanvas = useCallback(
    (wx: number, wy: number) => {
      return {
        x: wx * zoom + pan.x,
        y: wy * zoom + pan.y,
      };
    },
    [pan, zoom]
  );

  const handleSave = useCallback(
    async (opts?: { silent?: boolean }): Promise<boolean> => {
      if (!canEdit) return false;
      if (savingRef.current) return false;
      const silent = opts?.silent === true;
      const genAtStart = dirtyGenRef.current;
      savingRef.current = true;
      setSaving(true);
      if (!silent) setStatusMsg('');
      else setStatusMsg('Salvando…');
      try {
        const snap = savePayloadRef.current;
        const payload = {
          name: snap.mapName.trim() || 'Novo mapa',
          mapDescription: snap.mapDescription.trim() || undefined,
          root: normalizeMindMapRoot(snap.root),
          pan: snap.pan,
          zoom: snap.zoom,
        };
        const uid = mapUidRef.current;
        const saved = uid
          ? await updateMindMap(uid, payload)
          : await createMindMap(payload);
        setMapUid(saved.id);
        mapUidRef.current = saved.id;
        if (dirtyGenRef.current === genAtStart) setDirty(false);
        setStatusMsg(silent ? 'Salvo automaticamente.' : 'Salvo.');
        onSaved?.();
        return true;
      } catch (e) {
        setStatusMsg(e instanceof Error ? e.message : 'Erro ao salvar.');
        return false;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [canEdit, onSaved]
  );

  /** Autosave com debounce após alterações. */
  useEffect(() => {
    if (!canEdit || loading || !dirty) return;
    const t = window.setTimeout(() => {
      void handleSave({ silent: true });
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  }, [canEdit, loading, dirty, root, mapName, mapDescription, pan, zoom, handleSave]);

  const selectedNodeIds = useCallback(() => {
    return [...selection].filter(isNodeSelKey);
  }, [selection]);

  const addChild = useCallback(() => {
    const ids = selectedNodeIds();
    if (ids.length === 0) return;
    let newId = '';
    setRoot((r) => {
      let next = r;
      for (const id of ids) {
        const node = findNode(next, id);
        if (!node) continue;
        const added = addChildToNode(node);
        newId = added.children[added.children.length - 1]!.id;
        next = updateNodeInTree(next, id, () => added);
      }
      return next;
    });
    markDirty();
    if (newId) setSelection(new Set([newId]));
  }, [selectedNodeIds, setRoot, markDirty]);

  const deleteSelected = useCallback(() => {
    const nodeIds = new Set<string>();
    const obsByNode = new Map<string, number[]>();
    for (const key of selection) {
      const obs = parseObsSelKey(key);
      if (obs) {
        const arr = obsByNode.get(obs.nodeId) ?? [];
        arr.push(obs.index);
        obsByNode.set(obs.nodeId, arr);
        continue;
      }
      if (!isRoot(root, key)) nodeIds.add(key);
    }
    if (nodeIds.size === 0 && obsByNode.size === 0) return;
    setRoot((r) => {
      let next = r;
      for (const [nodeId, indices] of obsByNode) {
        if (nodeIds.has(nodeId)) continue; // nó apagado leva as observações junto
        next = removeObservationsAt(next, nodeId, indices);
      }
      if (nodeIds.size > 0) next = deleteNodes(next, nodeIds);
      return next;
    });
    setSelection(new Set([root.id]));
    setEditingObs(null);
    markDirty();
  }, [selection, root, setRoot, markDirty]);

  const copySelected = useCallback(() => {
    if (!canEdit) return;
    const ids = new Set(selectedNodeIds());
    const forest = copySelectionForest(root, ids);
    if (forest.length === 0) {
      setStatusMsg('Selecione caixinhas (exceto a raiz) para copiar.');
      return;
    }
    clipboardRef.current = forest;
    const total = countNodesInForest(forest);
    setClipboardCount(total);
    setStatusMsg(
      total === 1
        ? '1 caixinha copiada. Selecione o pai e cole (Ctrl/⌘+V).'
        : `${total} caixinhas copiadas. Selecione o pai e cole (Ctrl/⌘+V).`
    );
  }, [canEdit, selectedNodeIds, root]);

  /** Copia para a área de transferência e remove as caixinhas (e subárvores) de origem. */
  const cutSelected = useCallback(() => {
    if (!canEdit) return;
    const ids = new Set(selectedNodeIds());
    const roots = selectionForestRoots(root, ids);
    if (roots.length === 0) {
      setStatusMsg('Selecione caixinhas (exceto a raiz) para recortar.');
      return;
    }
    const forest = copySelectionForest(root, ids);
    clipboardRef.current = forest;
    const total = countNodesInForest(forest);
    setClipboardCount(total);
    const rootIds = new Set(roots.map((n) => n.id));
    setRoot((r) => deleteNodes(r, rootIds));
    setSelection(new Set([root.id]));
    setEditingObs(null);
    markDirty();
    setStatusMsg(
      total === 1
        ? '1 caixinha recortada. Selecione o pai e cole (Ctrl/⌘+V).'
        : `${total} caixinhas recortadas. Selecione o pai e cole (Ctrl/⌘+V).`
    );
  }, [canEdit, selectedNodeIds, root, setRoot, markDirty]);

  const pasteUnderSelected = useCallback(() => {
    if (!canEdit) return;
    const forest = clipboardRef.current;
    if (forest.length === 0) {
      setStatusMsg('Área de transferência vazia. Copie ou recorte caixinhas antes (Ctrl/⌘+C ou Ctrl/⌘+X).');
      return;
    }
    const parents = selectedNodeIds();
    if (parents.length !== 1) {
      setStatusMsg('Selecione exatamente uma caixinha pai para colar.');
      return;
    }
    const parentId = parents[0]!;
    if (!findNode(root, parentId)) {
      setStatusMsg('Caixinha pai não encontrada.');
      return;
    }
    let pastedIds: string[] = [];
    setRoot((r) => {
      const result = pasteForestUnder(r, parentId, forest);
      pastedIds = result.pastedIds;
      return result.root;
    });
    if (pastedIds.length > 0) {
      setSelection(new Set(pastedIds));
      markDirty();
      const total = countNodesInForest(forest);
      setStatusMsg(
        total === 1 ? '1 caixinha colada.' : `${total} caixinhas coladas como filhas.`
      );
    }
  }, [canEdit, selectedNodeIds, root, setRoot, markDirty]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingId || editingObs) return;
      const target = e.target;
      const inField =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      // Ctrl (Windows/Linux) ou ⌘ Cmd (Mac)
      const mod = e.ctrlKey || e.metaKey;
      const code = e.code;

      if (mod && code === 'KeyS') {
        e.preventDefault();
        void handleSave();
        return;
      }
      if (canEdit && !inField && mod && code === 'KeyZ' && e.shiftKey) {
        // Mac: ⌘+Shift+Z = refazer
        e.preventDefault();
        if (redo()) markDirty();
        return;
      }
      if (canEdit && !inField && mod && code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        if (undo()) markDirty();
        return;
      }
      if (canEdit && !inField && mod && code === 'KeyY') {
        e.preventDefault();
        if (redo()) markDirty();
        return;
      }
      if (canEdit && !inField && mod && code === 'KeyC') {
        e.preventDefault();
        copySelected();
        return;
      }
      if (canEdit && !inField && mod && code === 'KeyX') {
        e.preventDefault();
        cutSelected();
        return;
      }
      if (canEdit && !inField && mod && code === 'KeyV') {
        e.preventDefault();
        pasteUnderSelected();
        return;
      }
      if (
        canEdit &&
        !inField &&
        mod &&
        (code === 'KeyD' || code === 'Equal' || code === 'NumpadAdd')
      ) {
        e.preventDefault();
        addChild();
        return;
      }
      if (canEdit && !inField && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (e.key === 'Escape') {
        setSelection(new Set([root.id]));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    editingId,
    editingObs,
    handleSave,
    undo,
    redo,
    markDirty,
    addChild,
    deleteSelected,
    copySelected,
    cutSelected,
    pasteUnderSelected,
    root.id,
    canEdit,
  ]);

  const realign = useCallback(() => {
    if (!canEdit) return;
    const nodeIds = selectedNodeIds();
    const ids = nodeIds.length >= 2 ? new Set(nodeIds) : undefined;
    setRoot((r) => resetOffsets(r, ids), false);
    markDirty();
  }, [canEdit, selectedNodeIds, setRoot, markDirty]);

  const fitView = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const vw = el.clientWidth;
    const vh = el.clientHeight;
    const scale = Math.min((vw - 80) / layout.width, (vh - 80) / layout.height, ZOOM_MAX);
    const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, scale));
    setZoom(z);
    setPan({
      x: (vw - layout.width * z) / 2,
      y: (vh - layout.height * z) / 2,
    });
  }, [layout]);

  /** Zoom ancorado em coordenadas de tela (px relativos ao viewport). */
  const zoomAtScreen = useCallback((screenX: number, screenY: number, delta: number) => {
    const el = canvasRef.current;
    if (!el || delta === 0) return;
    const rect = el.getBoundingClientRect();
    const mx = screenX - rect.left;
    const my = screenY - rect.top;
    setZoom((z) => {
      const nz = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z + delta));
      if (nz === z) return z;
      const ratio = nz / z;
      setPan((p) => ({
        x: mx - (mx - p.x) * ratio,
        y: my - (my - p.y) * ratio,
      }));
      return nz;
    });
  }, []);

  const zoomIn = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    zoomAtScreen(rect.left + rect.width / 2, rect.top + rect.height / 2, ZOOM_BTN_STEP);
  }, [zoomAtScreen]);

  const zoomOut = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    zoomAtScreen(rect.left + rect.width / 2, rect.top + rect.height / 2, -ZOOM_BTN_STEP);
  }, [zoomAtScreen]);

  const alternarTelaCheia = useCallback(async () => {
    const el = rootRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      /* navegador pode negar fullscreen */
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setTelaCheia(document.fullscreenElement === rootRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (loading) return;
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      let delta = -e.deltaY * ZOOM_WHEEL_SENSITIVITY;
      if (Math.abs(delta) < 0.02) delta = e.deltaY > 0 ? -0.05 : 0.05;
      delta = Math.max(-0.15, Math.min(0.15, delta));
      zoomAtScreen(e.clientX, e.clientY, delta);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [loading, zoomAtScreen]);

  /** Atualiza o texto ao vivo para o layout redimensionar a caixinha (nodeSize mede node.text). */
  useEffect(() => {
    if (!editingId) return;
    setRoot((r) => {
      const node = findNode(r, editingId);
      if (!node) return r;
      if (node.text === editText && !node.userSized) return r;
      return updateNodeInTree(r, editingId, (n) => {
        if (!n.userSized) return { ...n, text: editText };
        const m = measureText(editText, n.fontSize, n.fontFamily, n.width ?? 280);
        return {
          ...n,
          text: editText,
          height: Math.max(n.height ?? MIN_NODE_H, Math.min(m.height, MAX_NODE_EDIT_H)),
        };
      });
    }, false);
  }, [editText, editingId, setRoot]);

  useEffect(() => {
    if (!editingObs) return;
    const m = measureObservation(editObsText);
    setRoot((r) => {
      const node = findNode(r, editingObs.nodeId);
      const prev = node ? listObservations(node)[editingObs.index] : undefined;
      // Mantém o balão durante a digitação mesmo se o texto ficar momentaneamente vazio.
      return updateObservationAt(r, editingObs.nodeId, editingObs.index, {
        text: editObsText || '…',
        ...(prev ?? {}),
        width: m.width,
        height: Math.min(m.height, MAX_OBS_EDIT_H),
      });
    }, false);
  }, [editObsText, editingObs, setRoot]);

  useEffect(() => {
    const ta = obsTextareaRef.current;
    if (ta && editingObs) fitTextareaHeight(ta, MAX_OBS_EDIT_H - 12);
  }, [editObsText, editingObs, layout]);

  const startEdit = (id: string, text: string) => {
    checkpoint();
    setEditingId(id);
    setEditText(text);
  };

  const commitEdit = () => {
    if (!editingId) return;
    setRoot(
      (r) => updateNodeInTree(r, editingId, (n) => ({ ...n, text: editText.trim() || '…' })),
      false
    );
    setEditingId(null);
    markDirty();
  };

  const commitObsEdit = () => {
    if (!editingObs) return;
    const texto = editObsText.trim();
    const { nodeId, index } = editingObs;
    setRoot((r) => {
      const node = findNode(r, nodeId);
      const prev = node ? listObservations(node)[index] : undefined;
      return updateObservationAt(
        r,
        nodeId,
        index,
        texto ? { text: texto, ...(prev ?? {}) } : undefined
      );
    }, false);
    setEditingObs(null);
    markDirty();
  };

  /** Adiciona balão de observação (máx. 2); não remove — remoção é via Excluir/Delete. */
  const addObservationBalloon = (id: string) => {
    const node = findNode(root, id);
    if (!node) return;
    const existing = listObservations(node);
    if (existing.length >= MAX_NODE_OBSERVATIONS) return;
    const index = existing.length;
    const draft = {
      text: 'Observação…',
      offsetX: 4 + index * (MIN_OBS_W + 12),
      offsetY: (node.height ?? MIN_NODE_H) + DEFAULT_OBS_OFFSET_Y + index * (MIN_OBS_H + 10),
    };
    setRoot((r) => addObservation(r, id, draft));
    setEditingObs({ nodeId: id, index });
    setEditObsText(draft.text);
    setSelection(new Set([obsSelKey(id, index)]));
    markDirty();
  };

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      setSelection((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    } else {
      setSelection(new Set([id]));
    }
  };

  const onCanvasMouseDown = (e: React.MouseEvent) => {
    // Botão do meio (scroll): pan em qualquer modo.
    if (e.button === 1) {
      e.preventDefault();
      startPanDrag(e.clientX, e.clientY);
      return;
    }
    if (e.target !== canvasRef.current && e.target !== innerRef.current) return;
    if (e.button !== 0) return;
    // Somente leitura: arrastar com botão esquerdo move a visualização (não caixa de seleção).
    if (readOnly) {
      startPanDrag(e.clientX, e.clientY);
      return;
    }
    setSelection(new Set());
    const w = screenToWorld(e.clientX, e.clientY);
    marqueeRef.current = { x0: w.x, y0: w.y, x1: w.x, y1: w.y };
    const p0 = worldToCanvas(w.x, w.y);
    setMarquee({ x: p0.x, y: p0.y, w: 0, h: 0 });
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (panDragRef.current) {
        const d = panDragRef.current;
        setPan({
          x: d.panX + (e.clientX - d.startX),
          y: d.panY + (e.clientY - d.startY),
        });
        return;
      }
      if (resizeRef.current) {
        const r = resizeRef.current;
        const dx = (e.clientX - r.startX) / zoom;
        const dy = (e.clientY - r.startY) / zoom;
        setRoot((root) =>
          resizeNode(
            root,
            r.id,
            Math.max(MIN_NODE_W, r.startW + dx),
            Math.max(MIN_NODE_H, r.startH + dy)
          ),
          false
        );
        markDirty();
        return;
      }
      if (obsDragRef.current) {
        const d = obsDragRef.current;
        const dx = (e.clientX - d.startX) / zoom;
        const dy = (e.clientY - d.startY) / zoom;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          setRoot((r) => moveObservation(r, d.nodeId, d.index, dx, dy), false);
          obsDragRef.current = { ...d, startX: e.clientX, startY: e.clientY };
          markDirty();
        }
        return;
      }
      if (dragRef.current) {
        const d = dragRef.current;
        const dx = (e.clientX - d.startX) / zoom;
        const dy = (e.clientY - d.startY) / zoom;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          const nodeIds = d.ids.filter(isNodeSelKey);
          if (nodeIds.length > 0) {
            setRoot((r) => moveSelection(r, new Set(nodeIds), dx, dy), false);
          }
          dragRef.current = { ...d, startX: e.clientX, startY: e.clientY };
          markDirty();
        }
        return;
      }
      if (marqueeRef.current) {
        const w = screenToWorld(e.clientX, e.clientY);
        const m = marqueeRef.current;
        m.x1 = w.x;
        m.y1 = w.y;
        const p0 = worldToCanvas(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1));
        const p1 = worldToCanvas(Math.max(m.x0, m.x1), Math.max(m.y0, m.y1));
        setMarquee({ x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y });
      }
    };
    const onUp = () => {
      if (marqueeRef.current) {
        const m = marqueeRef.current;
        const x0 = Math.min(m.x0, m.x1);
        const x1 = Math.max(m.x0, m.x1);
        const y0 = Math.min(m.y0, m.y1);
        const y1 = Math.max(m.y0, m.y1);
        const hit = new Set<string>();
        for (const ln of layout.nodes) {
          if (
            ln.x + ln.width >= x0 &&
            ln.x <= x1 &&
            ln.y + ln.height >= y0 &&
            ln.y <= y1
          ) {
            hit.add(ln.id);
          }
        }
        for (const obs of layout.observations) {
          if (
            obs.x + obs.width >= x0 &&
            obs.x <= x1 &&
            obs.y + obs.height >= y0 &&
            obs.y <= y1
          ) {
            hit.add(obsSelKey(obs.nodeId, obs.index));
          }
        }
        if (hit.size) setSelection(hit);
        marqueeRef.current = null;
        setMarquee(null);
      }
      panDragRef.current = null;
      setIsPanning(false);
      dragRef.current = null;
      resizeRef.current = null;
      obsDragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [layout, pan, zoom, screenToWorld, worldToCanvas, setRoot, markDirty, canEdit, readOnly, startPanDrag]);

  const sairTelaCheiaSeAtivo = useCallback(async () => {
    if (document.fullscreenElement === rootRef.current) {
      try {
        await document.exitFullscreen();
      } catch {
        /* ignore */
      }
    }
  }, []);

  const handleSairClick = () => {
    void sairTelaCheiaSeAtivo().then(async () => {
      if (readOnly || !canEdit) {
        onSair();
        return;
      }
      if (dirty) {
        const ok = await handleSave({ silent: true });
        if (!ok) {
          setConfirmSairAberto(true);
          return;
        }
      }
      onSair();
    });
  };

  const handleConfirmSairSemSalvar = () => {
    setConfirmSairAberto(false);
    onSair();
  };

  const handleConfirmSalvarESair = async () => {
    setConfirmSairAberto(false);
    const ok = await handleSave();
    if (ok) onSair();
  };

  const toggleCollapse = (id: string, collapsed: boolean, recordDirty = true) => {
    setRoot((r) => updateNodeInTree(r, id, (n) => ({ ...n, collapsed })));
    if (recordDirty && canEdit) markDirty();
  };

  if (loading) {
    return (
      <div className="mind-map-editor p-8 text-center text-slate-600">
        Carregando mapa…
      </div>
    );
  }

  return (
    <div ref={rootRef} className="mind-map-editor">
      <header className="mind-map-editor__header">
        <button type="button" className="mind-map-editor__menu-btn" onClick={handleSairClick}>
          Sair
        </button>
        <span className={`mind-map-editor__title${dirty && canEdit ? ' mind-map-editor__title-dirty' : ''}`}>
          {mapName}
          {readOnly && <span className="mind-map-editor__badge-view"> (somente leitura)</span>}
        </span>
        <BotaoTelaCheia ativo={telaCheia} onClick={() => void alternarTelaCheia()} />
        <button type="button" className="mind-map-editor__menu-btn mind-map-editor__btn-centralizar" onClick={fitView}>
          Centralizar
        </button>
        {canEdit && (
          <button
            type="button"
            className="mind-map-editor__menu-btn"
            onClick={() => void handleSave()}
            disabled={saving || !dirty}
            title={dirty ? 'Salvar agora (também há salvamento automático)' : 'Tudo salvo'}
          >
            {saving ? 'Salvando…' : dirty ? 'Salvar' : 'Salvo'}
          </button>
        )}
      </header>

      <div className="mind-map-editor__toolbar">
        <button type="button" className="mind-map-editor__btn-centralizar" onClick={fitView} title="Enquadrar fluxo na tela">
          Centralizar
        </button>
        <BotaoTelaCheia ativo={telaCheia} onClick={() => void alternarTelaCheia()} />
        <span className="mind-map-editor__zoom-group" role="group" aria-label="Zoom">
          <button type="button" onClick={zoomOut} title="Diminuir zoom (−)">
            −
          </button>
          <span className="mind-map-editor__zoom-label" title="Nível de zoom atual">
            {Math.round(zoom * 100)}%
          </span>
          <button type="button" onClick={zoomIn} title="Aumentar zoom (+)">
            +
          </button>
        </span>
        {canEdit && (
          <>
            <button type="button" onClick={addChild} title="Filho (Ctrl/⌘+D)">
              + Filho
            </button>
            <button
              type="button"
              onClick={() => {
                setRoot((r) => branchSelected(r, new Set(selectedNodeIds())));
                markDirty();
              }}
            >
              Ramificar
            </button>
            <button type="button" onClick={deleteSelected}>
              Excluir
            </button>
            <button
              type="button"
              onClick={copySelected}
              title="Copiar caixinhas selecionadas (Ctrl/⌘+C)"
            >
              Copiar
            </button>
            <button
              type="button"
              onClick={cutSelected}
              title="Recortar caixinhas selecionadas (Ctrl/⌘+X)"
            >
              Recortar
            </button>
            <button
              type="button"
              onClick={pasteUnderSelected}
              title="Colar como filhas da caixinha selecionada (Ctrl/⌘+V)"
              disabled={clipboardCount === 0}
            >
              Colar
            </button>
          </>
        )}
        <button type="button" onClick={realign} title="Restaurar posição automática dos cards selecionados" disabled={!canEdit}>
          Realinhar
        </button>
        <button
          type="button"
          onClick={() => {
            setRoot((r) => setCollapsed(r, new Set(selectedNodeIds()), false));
            if (canEdit) markDirty();
          }}
        >
          Expandir
        </button>
        <button
          type="button"
          onClick={() => {
            setRoot((r) => setCollapsed(r, new Set(selectedNodeIds()), true));
            if (canEdit) markDirty();
          }}
        >
          Recolher
        </button>
        {canEdit && (
          <>
            <div className="mind-map-editor__palette">
              {PALETTE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={c}
                  style={{ background: c }}
                  onClick={() => {
                    setRoot((r) => {
                      let next = r;
                      for (const id of selectedNodeIds()) {
                        next = updateNodeInTree(next, id, (n) => ({ ...n, color: c }));
                      }
                      return next;
                    });
                    markDirty();
                  }}
                />
              ))}
            </div>
            <select
              onChange={(e) => {
                const font = e.target.value;
                setRoot((r) => {
                  let next = r;
                  for (const id of selectedNodeIds()) {
                    next = updateNodeInTree(next, id, (n) => ({ ...n, fontFamily: font }));
                  }
                  return next;
                });
                markDirty();
              }}
              defaultValue={FONT_FAMILIES[0]}
            >
              {FONT_FAMILIES.map((f) => (
                <option key={f} value={f}>
                  {f.split(',')[0]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setRoot((r) => {
                  let next = r;
                  for (const id of selectedNodeIds()) {
                    next = updateNodeInTree(next, id, (n) => ({
                      ...n,
                      fontSize: Math.min(28, n.fontSize + 1),
                    }));
                  }
                  return next;
                });
                markDirty();
              }}
            >
              A+
            </button>
            <button
              type="button"
              onClick={() => {
                setRoot((r) => {
                  let next = r;
                  for (const id of selectedNodeIds()) {
                    next = updateNodeInTree(next, id, (n) => ({
                      ...n,
                      fontSize: Math.max(10, n.fontSize - 1),
                    }));
                  }
                  return next;
                });
                markDirty();
              }}
            >
              A−
            </button>
            <button
              type="button"
              onClick={() => {
                if (undo()) markDirty();
              }}
              disabled={!canUndo}
              title="Desfazer (Ctrl/⌘+Z)"
            >
              Desfazer
            </button>
            <button
              type="button"
              onClick={() => {
                if (redo()) markDirty();
              }}
              disabled={!canRedo}
              title="Refazer (Ctrl/⌘+Y ou ⌘+Shift+Z)"
            >
              Refazer
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() =>
            exportMindMapPdf({
              map: { name: mapName, mapDescription, root },
              logoBase64,
            })
          }
          title="Exportar PDF"
        >
          PDF
        </button>
        <button
          type="button"
          onClick={() =>
            downloadMindMapHtml({
              map: { name: mapName, mapDescription, root },
            })
          }
          title="Baixar HTML para enviar a quem não tem acesso ao sistema"
        >
          HTML
        </button>
      </div>

      {statusMsg && <div className="mind-map-editor__status">{statusMsg}</div>}

      <div className="mind-map-editor__body">
        <aside
          className={`mind-map-editor__side${sideAberto ? '' : ' mind-map-editor__side--collapsed'}`}
          aria-label="Título e descrição do mapa"
        >
          {sideAberto ? (
            <>
              <div className="mind-map-editor__side-head">
                <span className="mind-map-editor__side-head-title">Mapa</span>
                <button
                  type="button"
                  className="mind-map-editor__side-toggle"
                  title="Recolher painel"
                  aria-label="Recolher painel lateral"
                  aria-expanded={true}
                  onClick={() => setSideAberto(false)}
                >
                  ‹
                </button>
              </div>
              <label htmlFor="mm-map-title">Título do mapa</label>
              <input
                id="mm-map-title"
                value={mapName}
                disabled={!canEdit}
                onChange={(e) => {
                  setMapName(e.target.value);
                  markDirty();
                }}
              />
              <label htmlFor="mm-map-desc">Descrição do mapa</label>
              <textarea
                id="mm-map-desc"
                value={mapDescription}
                disabled={!canEdit}
                placeholder="Descrição exibida no painel e no PDF (não é o texto do nó raiz)"
                onChange={(e) => {
                  setMapDescription(e.target.value);
                  markDirty();
                }}
              />
            </>
          ) : (
            <button
              type="button"
              className="mind-map-editor__side-expand"
              title="Expandir painel (título e descrição)"
              aria-label="Expandir painel lateral"
              aria-expanded={false}
              onClick={() => setSideAberto(true)}
            >
              ›
            </button>
          )}
        </aside>

        <div className="mind-map-editor__canvas-wrap">
          <div
            ref={canvasRef}
            className={`mind-map-editor__canvas${isPanning ? ' panning' : ''}${readOnly ? ' mind-map-editor__canvas--view' : ''}`}
            onMouseDown={onCanvasMouseDown}
            onContextMenu={(e) => {
              if (isPanning) e.preventDefault();
            }}
          >
            <div
              ref={innerRef}
              className="mind-map-editor__canvas-inner"
              style={{
                width: layout.width,
                height: layout.height,
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            >
              <svg
                className="mind-map-editor__edges"
                width={layout.width}
                height={layout.height}
              >
                {layout.edges.map((e) => (
                  <path
                    key={`${e.fromId}-${e.toId}`}
                    d={bezierPath(e.x1, e.y1, e.x2, e.y2)}
                    fill="none"
                    stroke={EDGE_COLOR}
                    strokeWidth={2}
                  />
                ))}
                {layout.noteEdges.map((e) => (
                  <path
                    key={`obs-${e.nodeId}-${e.index}`}
                    d={bezierPath(e.x1, e.y1, e.x2, e.y2)}
                    fill="none"
                    stroke={OBS_EDGE_COLOR}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                  />
                ))}
              </svg>
              {layout.nodes.map((ln) => {
                const sel = selection.has(ln.id);
                const isEdit = editingId === ln.id;
                const obsCount = listObservations(ln.node).length;
                const podeAddObs = obsCount < MAX_NODE_OBSERVATIONS;
                return (
                  <div
                    key={ln.id}
                    className={`mind-map-editor__node${sel ? ' selected' : ''}`}
                    style={{
                      left: ln.x,
                      top: ln.y,
                      width: ln.width,
                      height: ln.height,
                      borderColor: ln.node.color,
                      fontSize: ln.node.fontSize,
                      fontFamily: ln.node.fontFamily,
                    }}
                    onMouseDown={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        startPanDrag(e.clientX, e.clientY);
                        return;
                      }
                      if (readOnly && e.button === 0) {
                        startPanDrag(e.clientX, e.clientY);
                        return;
                      }
                      e.stopPropagation();
                      if (e.button !== 0) return;
                      // Em edição: deixa o textarea selecionar texto (não arrasta a caixinha).
                      if (isEdit) return;
                      toggleSelect(ln.id, e);
                      dragRef.current = {
                        startX: e.clientX,
                        startY: e.clientY,
                        ids: [...(selection.has(ln.id) ? selection : new Set([ln.id]))],
                      };
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (canEdit) startEdit(ln.id, ln.node.text);
                    }}
                  >
                    {isEdit ? (
                      <textarea
                        ref={nodeTextareaRef}
                        autoFocus
                        value={editText}
                        onChange={(ev) => setEditText(ev.target.value)}
                        onBlur={commitEdit}
                        onMouseDown={(e) => e.stopPropagation()}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter' && !ev.shiftKey) {
                            ev.preventDefault();
                            commitEdit();
                          }
                        }}
                        className="mind-map-editor__inline-textarea"
                        style={{ border: 'none', font: 'inherit' }}
                      />
                    ) : (
                      ln.node.text
                    )}
                    {(canEdit || ln.node.children.length > 0) && (
                      <div className="mind-map-editor__node-actions">
                        {canEdit && (
                          <button
                            type="button"
                            title="Adicionar filho"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRoot((r) => {
                                const added = addChildToNode(findNode(r, ln.id)!);
                                const childId = added.children[added.children.length - 1]!.id;
                                setSelection(new Set([childId]));
                                return updateNodeInTree(r, ln.id, () => added);
                              });
                              markDirty();
                            }}
                          >
                            +
                          </button>
                        )}
                        {ln.node.children.length > 0 && !ln.node.collapsed && (
                          <button
                            type="button"
                            title="Recolher ramo"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleCollapse(ln.id, true);
                            }}
                          >
                            ‹›
                          </button>
                        )}
                        {ln.node.children.length > 0 && ln.node.collapsed && (
                          <button
                            type="button"
                            title="Expandir ramo"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleCollapse(ln.id, false);
                            }}
                          >
                            ››
                          </button>
                        )}
                        {findParent(root, ln.id) && (
                          <button
                            type="button"
                            title={
                              canEdit
                                ? podeAddObs
                                  ? `Adicionar observação (${obsCount}/${MAX_NODE_OBSERVATIONS})`
                                  : `Máximo de ${MAX_NODE_OBSERVATIONS} observações`
                                : obsCount > 0
                                  ? 'Observação sobre este passo'
                                  : 'Sem observação'
                            }
                            className={obsCount > 0 ? 'mind-map-editor__obs-btn--on' : undefined}
                            disabled={!canEdit || !podeAddObs}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!canEdit || !podeAddObs) return;
                              addObservationBalloon(ln.id);
                            }}
                          >
                            💬
                          </button>
                        )}
                      </div>
                    )}
                    {sel && canEdit && (
                      <div
                        className="mind-map-editor__resize"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          resizeRef.current = {
                            id: ln.id,
                            startW: ln.width,
                            startH: ln.height,
                            startX: e.clientX,
                            startY: e.clientY,
                          };
                        }}
                      />
                    )}
                  </div>
                );
              })}
              {layout.observations.map((obs) => {
                const obsKey = obsSelKey(obs.nodeId, obs.index);
                const isObsEdit =
                  editingObs?.nodeId === obs.nodeId && editingObs.index === obs.index;
                const obsSelected = selection.has(obsKey);
                return (
                  <div
                    key={`obs-bubble-${obs.nodeId}-${obs.index}`}
                    className={`mind-map-editor__observation${obsSelected ? ' selected' : ''}`}
                    style={{
                      left: obs.x,
                      top: obs.y,
                      width: obs.width,
                      minHeight: obs.height,
                    }}
                    onMouseDown={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        startPanDrag(e.clientX, e.clientY);
                        return;
                      }
                      if (readOnly && e.button === 0) {
                        startPanDrag(e.clientX, e.clientY);
                        return;
                      }
                      e.stopPropagation();
                      if (e.button !== 0) return;
                      if (isObsEdit) return;
                      toggleSelect(obsKey, e);
                      obsDragRef.current = {
                        nodeId: obs.nodeId,
                        index: obs.index,
                        startX: e.clientX,
                        startY: e.clientY,
                      };
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (canEdit) {
                        checkpoint();
                        setEditingObs({ nodeId: obs.nodeId, index: obs.index });
                        setEditObsText(obs.text);
                      }
                    }}
                  >
                    {isObsEdit ? (
                      <textarea
                        ref={obsTextareaRef}
                        autoFocus
                        value={editObsText}
                        onChange={(ev) => {
                          setEditObsText(ev.target.value);
                          fitTextareaHeight(ev.target, MAX_OBS_EDIT_H - 12);
                        }}
                        onBlur={commitObsEdit}
                        onMouseDown={(e) => e.stopPropagation()}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter' && !ev.shiftKey) {
                            ev.preventDefault();
                            commitObsEdit();
                          }
                        }}
                        className="mind-map-editor__inline-textarea"
                        style={{ width: '100%', border: 'none', font: 'inherit' }}
                      />
                    ) : (
                      obs.text
                    )}
                  </div>
                );
              })}
            </div>
            {marquee && (
              <div
                className="mind-map-editor__marquee"
                style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
              />
            )}
          </div>
        </div>
      </div>

      {confirmSairAberto && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
          role="presentation"
          onClick={() => setConfirmSairAberto(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-600 dark:bg-slate-800"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mind-map-confirm-sair-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="mind-map-confirm-sair-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">
              Sair do fluxo?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Deseja salvar as alterações antes de voltar à lista ou sair sem salvar?
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setConfirmSairAberto(false)} className={BTN_SECONDARY}>
                Cancelar
              </button>
              <button type="button" onClick={handleConfirmSairSemSalvar} className={BTN_SECONDARY}>
                Sair sem salvar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSalvarESair()}
                disabled={saving}
                className={BTN_PRIMARY}
              >
                Salvar e sair
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
