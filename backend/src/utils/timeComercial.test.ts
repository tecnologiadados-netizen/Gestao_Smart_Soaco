import { describe, expect, it } from 'vitest';
import {
  isUserCommercialTeamByPermsJson,
  timeComercialFromPerms,
  withTimeComercialFlag,
} from './timeComercial.js';
import { timeComercialPorEquipeNomus } from '../services/sycroOrderEquipeComercialNomus.js';

describe('timeComercial', () => {
  it('trata o flag antigo como Só Aço', () => {
    expect(timeComercialFromPerms(['__time_comercial__'])).toBe('so_aco');
    expect(isUserCommercialTeamByPermsJson(JSON.stringify(['__time_comercial__']))).toBe(true);
  });

  it('grava e lê Só Aço e Lojas', () => {
    expect(timeComercialFromPerms(withTimeComercialFlag(['comunicacao.ver'], 'so_aco'))).toBe('so_aco');
    expect(timeComercialFromPerms(withTimeComercialFlag(['__time_comercial__'], 'lojas'))).toBe('lojas');
    expect(timeComercialFromPerms(withTimeComercialFlag(['__time_comercial_lojas__'], 'nao'))).toBe('nao');
  });
});

describe('timeComercialPorEquipeNomus', () => {
  it('mapeia Só Móveis para Lojas e as equipes Só Aço', () => {
    expect(timeComercialPorEquipeNomus('Só Móveis')).toBe('lojas');
    expect(timeComercialPorEquipeNomus('Só Aço - Televendas')).toBe('so_aco');
    expect(timeComercialPorEquipeNomus('Só Aço - Projetos')).toBe('so_aco');
    expect(timeComercialPorEquipeNomus('Só Aço - Representantes')).toBe('so_aco');
    expect(timeComercialPorEquipeNomus('')).toBeNull();
  });
});
