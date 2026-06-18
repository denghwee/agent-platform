import { readFile } from 'node:fs/promises';
import type { RouteBuildDeps, SessionEnv } from '@seta/core';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  LdFinalizeRequestSchema,
  LdQnaRequestSchema,
  LdRequestSchema,
  type LdRole,
} from '../../models.ts';
import { LdReportingSpecialistAgent } from '../domain/orchestrator.ts';

const reportIdParamSchema = z.object({ id: z.string().min(1) });

export function buildLdReportingRoutes(_deps: RouteBuildDeps): Hono<SessionEnv> {
  const app = new Hono<SessionEnv>();
  const agent = new LdReportingSpecialistAgent();

  app.post('/api/ld-reporting/readiness', async (c) => {
    const body = LdRequestSchema.parse(await c.req.json().catch(() => ({})));
    const role = body.role ?? resolveRole(c.get('user'));
    const result = await agent.ld_checkReadiness({ ...body, role });
    return c.json(result);
  });

  app.post('/api/ld-reporting/reports', async (c) => {
    const body = LdRequestSchema.parse(await c.req.json().catch(() => ({})));
    const role = body.role ?? resolveRole(c.get('user'));
    const report = await agent.ld_generateReport({ ...body, role });
    return c.json(report, report.quality?.status === 'FAIL' ? 422 : 201);
  });

  app.get('/api/ld-reporting/reports/:id', async (c) => {
    const { id } = reportIdParamSchema.parse(c.req.param());
    const report = await agent.getReport(id);
    if (!report) return c.json({ error: 'NOT_FOUND', message: `Report not found: ${id}` }, 404);
    return c.json(report);
  });

  app.post('/api/ld-reporting/reports/:id/finalize', async (c) => {
    const { id } = reportIdParamSchema.parse(c.req.param());
    const body = LdFinalizeRequestSchema.parse(await c.req.json());
    const report = await agent.ld_finalizeReport({
      reportId: id,
      body,
      actorUserId: c.get('user').user_id,
    });
    return c.json(report);
  });

  app.post('/api/ld-reporting/qna', async (c) => {
    const body = LdQnaRequestSchema.parse(await c.req.json());
    const role = body.role ?? resolveRole(c.get('user'));
    const answer = await agent.ld_answerQuestion({ ...body, role });
    return c.json(answer);
  });

  app.get('/api/ld-reporting/reports/:id/download/pptx', async (c) => downloadArtifact(c, 'pptx'));
  app.get('/api/ld-reporting/reports/:id/download/docx', async (c) => downloadArtifact(c, 'docx'));

  async function downloadArtifact(c: Context<SessionEnv>, kind: 'pptx' | 'docx') {
    const { id } = reportIdParamSchema.parse(c.req.param());
    const report = await agent.getReport(id);
    if (!report) return c.json({ error: 'NOT_FOUND', message: `Report not found: ${id}` }, 404);
    const path = kind === 'pptx' ? report.artifacts?.pptxPath : report.artifacts?.docxPath;
    if (!path) return c.json({ error: 'ARTIFACT_NOT_FOUND', message: `${kind} artifact not generated.` }, 404);
    const file = await readFile(path);
    const mediaType =
      kind === 'pptx'
        ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    return new Response(new Uint8Array(file), {
      status: 200,
      headers: {
        'content-type': mediaType,
        'content-disposition': `attachment; filename="${id}.${kind}"`,
      },
    });
  }

  return app;
}

function resolveRole(session: SessionEnv['Variables']['user']): LdRole {
  const roles = new Set(session.role_summary.roles);
  if (session.permissions.has('ld-reporting.sensitive.read') || roles.has('ld-reporting.manager')) {
    return 'LND_MANAGER';
  }
  if (roles.has('ld-reporting.bod')) return 'BOD';
  if (roles.has('ld-reporting.team_manager')) return 'TEAM_MANAGER';
  // POC default: allow demo users to run the flow even before seed roles are added.
  return 'LND_MANAGER';
}
