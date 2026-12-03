// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseAiDetectionResult } from '../../functions/src/_shared/aiDetectionAuthority';

const ok = { is_ai: true, confidence: 0.82, reason: 'Smooth textures' };

describe('VYBE Check analysis parsing', () => {
  it('reads plain, fenced and lead-in JSON from the model', () => {
    expect(parseAiDetectionResult(JSON.stringify(ok))).toEqual(ok);
    expect(parseAiDetectionResult('```json\n' + JSON.stringify(ok) + '\n```')).toEqual(ok);
    expect(parseAiDetectionResult('Here is the result:\n' + JSON.stringify(ok))).toEqual(ok);
  });

  it('still rejects malformed or out-of-range verdicts', () => {
    for (const raw of ['', 'not json', '```json\n{"is_ai":"yes","confidence":0.5,"reason":"x"}\n```',
      JSON.stringify({ ...ok, confidence: 2 }), JSON.stringify({ ...ok, extra: 1 }), 'x'.repeat(5001), null]) {
      expect(() => parseAiDetectionResult(raw)).toThrow('The analysis response was invalid');
    }
  });
});
