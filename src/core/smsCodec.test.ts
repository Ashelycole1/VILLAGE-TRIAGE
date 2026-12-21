import { describe, expect, it } from 'vitest';
import { crc8, decodeReferral, describeReferral, encodeReferral, gsm7Length, isGsm7, SMS_LIMIT } from './smsCodec';

const demo = {
  caseCode: '8f2a',
  ageYears: 4,
  sex: 'F' as const,
  temperatureC: 39.2,
  coughType: 'WET' as const,
  coughDays: 7,
  rdt: 'POSITIVE' as const,
  level: 'RED' as const,
  flags: ['FEV', 'CHEST'],
};

describe('smsCodec', () => {
  it('encodes the design-doc demo packet layout', () => {
    const p = encodeReferral(demo);
    expect(p).toMatch(/^VT1\|ID:8F2A\|P:4F\|T:39\.2\|C:W7\|R:P\|L:RED\|DF:CHEST,FEV\|CHK:[0-9A-F]{2}$/);
    expect(gsm7Length(p)).toBeLessThanOrEqual(SMS_LIMIT);
    expect(isGsm7(p)).toBe(true);
  });

  it('counts the pipe separator as 2 septets (GSM-7 extension table)', () => {
    expect(gsm7Length('A|B')).toBe(4);
  });

  it('round-trips and validates the checksum', () => {
    const d = decodeReferral(encodeReferral(demo));
    expect(d).toMatchObject({ caseCode: '8F2A', ageYears: 4, sex: 'F', temperatureC: 39.2, coughType: 'WET', coughDays: 7, rdt: 'POSITIVE', level: 'RED', checksumValid: true });
    expect(d.flags).toEqual(['CHEST', 'FEV']);
  });

  it('detects a corrupted packet', () => {
    const p = encodeReferral(demo).replace('T:39.2', 'T:36.2');
    expect(decodeReferral(p).checksumValid).toBe(false);
  });

  it('handles infants, unknowns, no cough and SpO2', () => {
    const p = encodeReferral({ caseCode: '0001', ageYears: 0.5, rdt: 'UNTESTED', level: 'GREEN', flags: [], coughType: 'NONE', spo2: 97 });
    expect(p).toContain('P:6mU');
    expect(p).toContain('T:NA');
    expect(p).toContain('C:N');
    expect(p).toContain('O:97');
    expect(p).not.toContain('DF:');
    const d = decodeReferral(p);
    expect(d.ageYears).toBeCloseTo(0.5);
    expect(d.spo2).toBe(97);
    expect(d.checksumValid).toBe(true);
  });

  it('never exceeds 160 chars even with every flag set, dropping the least urgent', () => {
    const all = ['UNC', 'CONV', 'DRINK', 'LETH', 'CHEST', 'BR', 'SPO2', 'VOM', 'TB', 'FEV', 'WHZ', 'DEHY', 'RDTX', 'ZZZ1', 'ZZZ2', 'ZZZ3', 'ZZZ4', 'ZZZ5', 'ZZZ6', 'ZZZ7', 'ZZZ8', 'ZZZ9'];
    const p = encodeReferral({ ...demo, flags: all, spo2: 85 });
    expect(gsm7Length(p)).toBeLessThanOrEqual(SMS_LIMIT);
    const d = decodeReferral(p);
    expect(d.flags[0]).toBe('UNC');
    expect(d.flags).toContain('CONV');
    expect(d.checksumValid).toBe(true);
  });

  it('rejects malformed packets', () => {
    expect(() => decodeReferral('XX1|ID:1')).toThrow();
    expect(() => decodeReferral('VT1|ID:1|P:4F')).toThrow();
  });

  it('crc8 is stable (poly 0x07)', () => {
    expect(crc8('123456789')).toBe('F4'); // standard CRC-8 check value
  });

  it('gsm7 rejects non-basic characters', () => {
    expect(isGsm7('°')).toBe(false);
    expect(isGsm7('ж')).toBe(false);
    expect(isGsm7('VT1|ID:AB')).toBe(true);
  });

  it('describes a referral in plain words', () => {
    expect(describeReferral(decodeReferral(encodeReferral(demo)))).toMatch(/4 y female.*39\.2.*wet cough 7 days.*POSITIVE.*RED.*Chest indrawing/);
  });
});
