import { actorFromContext, defineAgentTool } from '@seta/agent-sdk';
import { z } from 'zod';
import {
  FinalizeDecisionSchema,
  LdQnaRequestSchema,
  LdRequestSchema,
  ScopeInputSchema,
} from '../../models.ts';
import { LdReportingSpecialistAgent } from '../domain/orchestrator.ts';

const agent = new LdReportingSpecialistAgent();

export const ldCheckReadinessTool = defineAgentTool({
  id: 'ld_checkReadiness',
  name: 'Check L&D Data Readiness',
  description:
    'Run Data Readiness + Evidence Gate for the L&D training effectiveness mock workbook. Use when user asks whether a course/period can be reported.',
  input: LdRequestSchema,
  output: z.unknown(),
  rbac: 'ld-reporting.readiness.run',
  execute: async (input) => agent.ld_checkReadiness(input),
});

export const ldGenerateReportTool = defineAgentTool({
  id: 'ld_generateReport',
  name: 'Generate L&D Effectiveness Report',
  description:
    'Run the full L&D reporting pipeline: load Excel, normalize, evidence gate, metrics, NORM/RBAC, quality check and PPTX/DOCX artifact generation.',
  input: LdRequestSchema,
  output: z.unknown(),
  rbac: 'ld-reporting.report.generate',
  execute: async (input) => agent.ld_generateReport(input),
});

export const ldAnswerQuestionTool = defineAgentTool({
  id: 'ld_answerQuestion',
  name: 'Answer L&D Report Question',
  description:
    'Answer questions only from validated report artifacts. Do not answer from raw data if no reportId is available.',
  input: LdQnaRequestSchema,
  output: z.unknown(),
  rbac: 'ld-reporting.qna.ask',
  execute: async (input) => agent.ld_answerQuestion(input),
});

export const ldFinalizeReportTool = defineAgentTool({
  id: 'ld_finalizeReport',
  name: 'Finalize L&D Report',
  description:
    'Human review gate for L&D report artifacts. Approve, request revision, or mark draft for regeneration.',
  input: z.object({
    reportId: z.string().min(1),
    scope: ScopeInputSchema.optional(),
    decision: FinalizeDecisionSchema,
    note: z.string().optional(),
  }),
  output: z.unknown(),
  rbac: 'ld-reporting.report.finalize',
  needsApproval: true,
  execute: async (input, ctx) => {
    const actor = actorFromContext(ctx);
    return agent.ld_finalizeReport({
      reportId: input.reportId,
      body: { decision: input.decision, note: input.note },
      actorUserId: actor.user_id,
    });
  },
});

export const ldReportingAgentTools = [
  ldCheckReadinessTool,
  ldGenerateReportTool,
  ldAnswerQuestionTool,
  ldFinalizeReportTool,
];
