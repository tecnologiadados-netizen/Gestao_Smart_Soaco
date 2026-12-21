import { describe, expect, it } from 'vitest';
import type { NavMenuEntry } from '../config/navigationMenu';
import {
  arvoreTemNotificacao,
  deveMostrarBolinhaMenu,
  entradaTemNotificacao,
} from './menuNotificacaoCascata';

const QUALIDADE: NavMenuEntry[] = [
  {
    kind: 'submenu',
    label: 'SGQ',
    children: [
      { kind: 'link', to: '/qualidade/documentos', label: 'Documentos' },
      { kind: 'link', to: '/qualidade/calibracoes', label: 'Calibrações' },
    ],
  },
];

describe('menuNotificacaoCascata', () => {
  it('sobe a pendência da calibração até o grupo SGQ', () => {
    const paths = new Set(['/qualidade/calibracoes']);
    expect(entradaTemNotificacao(paths, QUALIDADE[0]!)).toBe(true);
    expect(arvoreTemNotificacao(paths, QUALIDADE)).toBe(true);
    expect(entradaTemNotificacao(paths, QUALIDADE[0]!.kind === 'submenu' ? QUALIDADE[0].children[0]! : QUALIDADE[0]!)).toBe(
      false,
    );
  });

  it('mostra a bolinha no grupo só enquanto ele está recolhido', () => {
    expect(deveMostrarBolinhaMenu(true, false, false)).toBe(true);
    expect(deveMostrarBolinhaMenu(true, true, false)).toBe(false);
    expect(deveMostrarBolinhaMenu(true, true, true)).toBe(true);
    expect(deveMostrarBolinhaMenu(false, false, true)).toBe(false);
  });
});
