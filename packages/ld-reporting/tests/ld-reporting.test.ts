import { readFile, stat } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { LdReportingSpecialistAgent } from '../src/backend/domain/orchestrator.ts';

describe('ld-reporting pipeline', () => {
  it('generates a report for completed Q1 courses', async () => {
    const agent = new LdReportingSpecialistAgent();
    const report = await agent.ld_generateReport({ scope: { period: '2026-Q1' }, role: 'LND_MANAGER' });
    expect(report.metrics.overall.totalCourses).toBeGreaterThan(0);
    expect(report.metrics.overall.traineeCount).toBeGreaterThan(0);
    expect(report.quality?.status).toBe('PASS');
    expect(report.artifacts?.docxPath).toBeTruthy();
    expect(report.artifacts?.pptxPath).toBeTruthy();
    const docxStats = await stat(report.artifacts?.docxPath ?? '');
    const pptxStats = await stat(report.artifacts?.pptxPath ?? '');
    expect(docxStats.isFile()).toBe(true);
    expect(pptxStats.isFile()).toBe(true);
    expect(docxStats.size).toBeGreaterThan(8_000);
    expect(pptxStats.size).toBeGreaterThan(100_000);
    await expect(countZipEntries(report.artifacts?.docxPath ?? '', 'word/document.xml')).resolves.toBe(1);
    await expect(countZipEntries(report.artifacts?.pptxPath ?? '', String.raw`ppt/slides/slide\d+\.xml`)).resolves.toBeGreaterThanOrEqual(11);
  });

  it('blocks final conclusion for in-progress courses', async () => {
    const agent = new LdReportingSpecialistAgent();
    const report = await agent.ld_generateReport({
      scope: { courseId: 'Leadership_06_2026' },
      role: 'LND_MANAGER',
    });
    expect(report.evidence.status).toBe('BLOCKED');
    expect(report.evidence.canGenerateFinalConclusion).toBe(false);
    expect(report.governance.classification).toBe('Not reportable');
  });

  it('masks learner-level view for BOD', async () => {
    const agent = new LdReportingSpecialistAgent();
    const report = await agent.ld_generateReport({ scope: { period: '2026-Q1' }, role: 'BOD' });
    expect(report.governance.masked).toBe(true);
  });
});

async function countZipEntries(path: string, pattern: string): Promise<number> {
  const text = await readFile(path, 'latin1');
  return new Set([...text.matchAll(new RegExp(pattern, 'g'))].map(([match]) => match)).size;
}
