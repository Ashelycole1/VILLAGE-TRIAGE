import { describe, expect, it } from 'vitest';
import { analyzeStrip, renderSyntheticStrip } from './rdtVision';
import { detectCoughs, synthCoughs } from './coughDetector';

describe('rdtVision', () => {
  it('C + T → POSITIVE', () => {
    const r = analyzeStrip(renderSyntheticStrip({ control: 0.9, test: 0.8 }));
    expect(r.outcome).toBe('POSITIVE');
    expect(r.faintTestLine).toBe(false);
    expect(r.controlX).toBeGreaterThan(120);
    expect(r.testX).toBeLessThan(120);
    expect(r.qualityOk).toBe(true);
  });

  it('C only → NEGATIVE', () => {
    const r = analyzeStrip(renderSyntheticStrip({ control: 0.9, test: 0 }));
    expect(r.outcome).toBe('NEGATIVE');
    expect(r.testX).toBeNull();
  });

  it('no C → INVALID, even with a T line', () => {
    expect(analyzeStrip(renderSyntheticStrip({ control: 0, test: 0.8 })).outcome).toBe('INVALID');
    expect(analyzeStrip(renderSyntheticStrip({ control: 0, test: 0 })).outcome).toBe('INVALID');
  });

  it('faint T line → POSITIVE with faint warning', () => {
    const r = analyzeStrip(renderSyntheticStrip({ control: 0.9, test: 0.08 }));
    expect(r.outcome).toBe('POSITIVE');
    expect(r.faintTestLine).toBe(true);
    expect(r.qualityWarnings.join()).toMatch(/Faint/);
  });

  it('flags darkness and blur', () => {
    const dark = analyzeStrip(renderSyntheticStrip({ control: 0.9, test: 0, brightness: 0.18 }));
    expect(dark.qualityOk).toBe(false);
    expect(dark.qualityWarnings.join()).toMatch(/dark/i);
    const blurry = analyzeStrip(renderSyntheticStrip({ control: 0.9, test: 0.8, blur: true, noise: 0 }));
    expect(blurry.qualityWarnings.join()).toMatch(/blurry/i);
  });

  it('honours a left-side control line', () => {
    const img = renderSyntheticStrip({ control: 0, test: 0.9 }); // only the left line drawn
    expect(analyzeStrip(img, { controlSide: 'left' }).outcome).toBe('NEGATIVE');
  });
});

describe('coughDetector', () => {
  it('counts synthetic coughs and finds none in silence', () => {
    const { analysis } = detectCoughs(synthCoughs({ count: 4, wet: false }), 16000);
    expect(analysis.coughEvents).toBe(4);
    expect(detectCoughs(new Float32Array(16000 * 2), 16000).analysis.coughType).toBe('NONE');
  });

  it('separates wet from dry proxies', () => {
    const wet = detectCoughs(synthCoughs({ count: 3, wet: true, seconds: 5 }), 16000).analysis;
    const dry = detectCoughs(synthCoughs({ count: 3, wet: false }), 16000).analysis;
    expect(wet.coughType).toBe('WET');
    expect(dry.coughType).toBe('DRY');
    expect(wet.wetProbability).toBeGreaterThan(dry.wetProbability);
  });
});
