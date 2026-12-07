import { describe, expect, it } from 'vitest';
import { wispHubCoordinates, wispHubPopulation } from '../src/modules/wisphub/wisphub.service';

describe('WispHub population', () => {
  it('prioriza ciudad, localidad y zona', () => {
    expect(wispHubPopulation({ ciudad: 'CONEJO', localidad: 'LA JUNTA', zona: { nombre: 'NORTE' } })).toBe('CONEJO');
    expect(wispHubPopulation({ localidad: 'LA JUNTA', zona: { nombre: 'NORTE' } })).toBe('LA JUNTA');
    expect(wispHubPopulation({ zona: { nombre: 'NORTE' } })).toBe('NORTE');
  });
});

describe('WispHub coordinates', () => {
  it('accepts geographic coordinates and rejects links or invalid ranges', () => {
    expect(wispHubCoordinates('10.46314, -73.25322')).toBe('10.46314,-73.25322');
    expect(wispHubCoordinates('https://www.google.com/search?q=google')).toBeNull();
    expect(wispHubCoordinates('91,-73')).toBeNull();
    expect(wispHubCoordinates('10,-181')).toBeNull();
  });
});
