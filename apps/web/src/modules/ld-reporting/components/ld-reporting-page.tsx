import { Button, PageChrome } from '@seta/shared-ui';
import { Download, FileSearch, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ldReportingClient,
  type LdReport,
  type LdRequestPayload,
  type LdRole,
  type QnaAnswer,
  type ReadinessResult,
} from '../api-client';
import { AskReportCard } from './ask-report-card';
import { ExportArtifactsCard } from './export-artifacts-card';
import { GovernanceAccessCard } from './governance-access-card';
import { PerformanceOverview } from './performance-overview';
import { ReadinessEvidenceCard } from './readiness-evidence-card';
import { ReportDraftCard } from './report-draft-card';
import { ReportScopeCard } from './report-scope-card';
import { ReviewApprovalCard } from './review-approval-card';
import {
  evidenceLabel,
  evidenceTone,
  reportStatusLabel,
  reportTone,
  roleLabel,
} from './display-utils';
import { StatusBadge } from './status-badge';
import { WorkflowStepper } from './workflow-stepper';

export function LdReportingPage() {
  const [period, setPeriod] = useState('2026-Q1');
  const [courseId, setCourseId] = useState('');
  const [team, setTeam] = useState('');
  const [role, setRole] = useState<LdRole>('LND_MANAGER');
  const [readiness, setReadiness] = useState<ReadinessResult | null>(null);
  const [report, setReport] = useState<LdReport | null>(null);
  const [question, setQuestion] = useState('Which course has the highest risk?');
  const [answer, setAnswer] = useState<QnaAnswer | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const payload = useMemo<LdRequestPayload>(
    () => ({
      scope: {
        period: period.trim() || undefined,
        courseId: courseId.trim() || undefined,
        team: team.trim() || undefined,
        reportType: 'full',
      },
      role,
    }),
    [period, courseId, team, role],
  );

  const scopeSelected = Boolean(payload.scope.period || payload.scope.courseId || payload.scope.team);
  const evidence = report?.evidence ?? readiness?.evidence;

  async function runReadiness() {
    setLoading('readiness');
    setNotice(null);
    try {
      const result = await ldReportingClient.checkReadiness(payload);
      setReadiness(result);
    } catch (error) {
      setNotice(userFriendlyError(error, 'Unable to check readiness. Please try again.'));
    } finally {
      setLoading(null);
    }
  }

  async function generateReport() {
    setLoading('report');
    setNotice(null);
    try {
      const result = await ldReportingClient.generateReport(payload);
      setReport(result);
      setReadiness({
        datasetId: result.datasetId ?? '',
        evidence: result.evidence,
        sourceReadiness: readiness?.sourceReadiness ?? [],
      });
      if (result.llm && !result.llm.enabled) {
        setNotice('AI narrative unavailable. Showing validated deterministic report content.');
      }
    } catch (error) {
      setNotice(userFriendlyError(error, 'Unable to generate the draft report. Please try again.'));
    } finally {
      setLoading(null);
    }
  }

  async function askQuestion() {
    setLoading('qna');
    setNotice(null);
    try {
      const result = await ldReportingClient.ask(report?.reportId, question, role);
      setAnswer(result);
    } catch (error) {
      setNotice(userFriendlyError(error, 'Unable to answer from the report right now.'));
    } finally {
      setLoading(null);
    }
  }

  async function finalize(decision: 'approve' | 'revise' | 'regenerate') {
    if (!report) return;
    setLoading(decision);
    setNotice(null);
    try {
      const result = await ldReportingClient.finalize(
        report.reportId,
        decision,
        `Human selected ${decision} from the L&D reporting workspace.`,
      );
      setReport(result);
    } catch (error) {
      setNotice(userFriendlyError(error, 'Unable to update the review decision. Please try again.'));
    } finally {
      setLoading(null);
    }
  }

  return (
    <PageChrome breadcrumb={['L&D Reporting']} title="Training Effectiveness Agent">
      <div className="min-h-full bg-slate-50">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-6 p-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
              <div className="max-w-3xl">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  L&D Reporting Workspace
                </div>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
                  Training Effectiveness Agent
                </h1>
                <p className="mt-2 text-base leading-7 text-slate-600">
                  Generate evidence-based L&D reports from attendance, assessment, feedback, cost and
                  NORM data.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <StatusBadge tone={evidenceTone(evidence?.status)}>
                    Evidence: {evidenceLabel(evidence?.status)}
                  </StatusBadge>
                  <StatusBadge tone={reportTone(report?.status)}>
                    Report: {reportStatusLabel(report?.status)}
                  </StatusBadge>
                  <StatusBadge tone="info">Role view: {roleLabel(role)}</StatusBadge>
                  {report?.llm && !report.llm.enabled && (
                    <StatusBadge tone="warning">Fallback mode active</StatusBadge>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 xl:justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={runReadiness}
                  disabled={loading !== null}
                  className="h-10 bg-white"
                >
                  <FileSearch className="size-4" />
                  {loading === 'readiness' ? 'Checking...' : 'Check readiness'}
                </Button>
                <Button
                  type="button"
                  size="lg"
                  onClick={generateReport}
                  disabled={loading !== null}
                  className="h-10 bg-slate-950 text-white hover:bg-slate-800"
                >
                  <Sparkles className="size-4" />
                  {loading === 'report' ? 'Generating...' : 'Generate draft'}
                </Button>
                {report ? (
                  <Button asChild variant="secondary" size="lg" className="h-10 bg-white">
                    <a href={`/api/ld-reporting/reports/${report.reportId}/download/pptx`}>
                      <Download className="size-4" />
                      Export
                    </a>
                  </Button>
                ) : (
                  <Button variant="secondary" size="lg" className="h-10 bg-white" disabled>
                    <Download className="size-4" />
                    Export
                  </Button>
                )}
                <Button
                  type="button"
                  size="lg"
                  onClick={() => finalize('approve')}
                  disabled={!report || report.status === 'FINAL' || loading !== null}
                  className="h-10 bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  Finalize
                </Button>
              </div>
            </div>
          </section>

          {notice && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 shadow-sm">
              {notice}
            </div>
          )}

          <WorkflowStepper readiness={readiness} report={report} scopeSelected={scopeSelected} />

          <ReportScopeCard
            period={period}
            courseId={courseId}
            team={team}
            role={role}
            readiness={readiness}
            report={report}
            loading={loading}
            onPeriodChange={setPeriod}
            onCourseIdChange={setCourseId}
            onTeamChange={setTeam}
            onRoleChange={setRole}
            onCheckReadiness={runReadiness}
            onGenerateReport={generateReport}
          />

          <PerformanceOverview report={report} />

          <div className="grid gap-6 xl:grid-cols-2">
            <ReadinessEvidenceCard readiness={readiness} report={report} />
            <GovernanceAccessCard report={report} />
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(360px,0.95fr)]">
            <ReportDraftCard report={report} />
            <div className="space-y-6">
              <AskReportCard
                report={report}
                question={question}
                answer={answer}
                loading={loading}
                onQuestionChange={setQuestion}
                onAsk={askQuestion}
              />
              <ReviewApprovalCard report={report} loading={loading} onFinalize={finalize} />
              <ExportArtifactsCard report={report} />
            </div>
          </div>
        </div>
      </div>
    </PageChrome>
  );
}

function userFriendlyError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/quota|api key|openai|401|429|insufficient/i.test(message)) {
    return 'AI narrative unavailable. Showing validated deterministic workflow where possible.';
  }
  return fallback;
}
