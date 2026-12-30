import { describe, expect, it } from 'vitest';
import { hostExibicaoSistemaExterno, normalizarUrlSistemaExterno } from './sistemaExternoUrl.js';

describe('normalizarUrlSistemaExterno', () => {
  it('aceita http e https', () => {
    expect(normalizarUrlSistemaExterno('http://10.80.1.231:5290/login')).toBe(
      'http://10.80.1.231:5290/login',
    );
    expect(normalizarUrlSistemaExterno('https://universidade.gsmartsoaco.com.br/')).toBe(
      'https://universidade.gsmartsoaco.com.br/',
    );
  });

  it('completa https quando o protocolo falta', () => {
    expect(normalizarUrlSistemaExterno('soaco.nomus.com.br')).toBe('https://soaco.nomus.com.br/');
  });

  it('recusa protocolo perigoso', () => {
    expect(() => normalizarUrlSistemaExterno('javascript:alert(1)')).toThrow(/http/);
  });
});

describe('hostExibicaoSistemaExterno', () => {
  it('mostra host e caminho', () => {
    expect(hostExibicaoSistemaExterno('http://10.80.1.231:5290/login')).toBe('10.80.1.231:5290/login');
  });
});
