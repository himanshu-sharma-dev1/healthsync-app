import { describe, expect, it } from 'vitest';
import { readDocument, suggestFields } from '../clinic/features/intakeDocument';

describe('pre-visit document review', () => {
  it('identifies labeled fields and their lines, preserving the original excerpt', () => {
    const body = 'Subject: Visit letter\nDate issued: 2024-02-29\n\nRef. # 00029\nSample content';
    const result = suggestFields(body);
    expect(result.title).toBe('Visit letter');
    expect(result.documentDate).toBe('2024-02-29');
    expect(result.reference).toBe('00029');
    expect([...result.source].sort()).toEqual([0, 1, 3]);
    expect(result.lines.join('\n')).toBe(body);
  });

  it('leaves ambiguous, impossible and unrelated fields for manual completion', () => {
    const fields = suggestFields(
      'Date: 2024-02-30\nTitle: One\nTitle: Two\nDate of birth: 2020-01-01\nRef: 001\nRef: 002',
    );
    expect(fields).toMatchObject({ title: '', reference: '', documentDate: '' });
    expect(suggestFields('DOB: 2024-02-29').documentDate).toBe('');
    expect(suggestFields('Date: 02/03/04').documentDate).toBe('');
    expect(suggestFields('Date: 03/04/2025').documentDate).toBe('2025-04-03');
  });

  it('rejects oversize, empty and binary documents without silently shortening them', async () => {
    const input = (contents) => ({
      name: 'referral.txt',
      size: contents.length,
      text: async () => contents,
    });
    for (const value of ['', 'x'.repeat(8001), 'Text\0binary']) {
      await expect(readDocument(input(value))).rejects.toThrow();
    }
    await expect(readDocument({ size: 4000000 })).rejects.toThrow('3 MB');
    await expect(readDocument(input('First\r\nSecond'))).resolves.toBe('First\nSecond');
  });
});
