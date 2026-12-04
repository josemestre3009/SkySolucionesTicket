import { describe, expect, it } from 'vitest';
import { wispHubPopulation } from '../src/modules/wisphub/wisphub.service';

describe('WispHub population', () => {
  it('prioriza ciudad, localidad y zona', () => {
    expect(wispHubPopulation({ ciudad: 'CONEJO', localidad: 'LA JUNTA', zona: { nombre: 'NORTE' } })).toBe('CONEJO');
    expect(wispHubPopulation({ localidad: 'LA JUNTA', zona: { nombre: 'NORTE' } })).toBe('LA JUNTA');
    expect(wispHubPopulation({ zona: { nombre: 'NORTE' } })).toBe('NORTE');
  });
});
