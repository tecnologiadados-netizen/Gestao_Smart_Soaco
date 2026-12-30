import { describe, expect, it } from 'vitest';
import { resumirUserAgent } from './origemRequisicao.js';

describe('resumirUserAgent', () => {
  it('reconhece aprovação pelo celular no WhatsApp', () => {
    expect(
      resumirUserAgent(
        'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36 WhatsApp/2.24'
      )
    ).toBe('Android · WhatsApp');
  });

  it('reconhece Windows com Edge', () => {
    expect(
      resumirUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0'
      )
    ).toBe('Windows · Edge');
  });
});
