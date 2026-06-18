import type { EvidenceDecision, MissingEvidenceItem, NormalizedDataset } from '../../models.ts';
import { id } from './utils.ts';

export function evaluateEvidence(dataset: NormalizedDataset): EvidenceDecision {
  const missingEvidence: MissingEvidenceItem[] = [];
  const checklist: EvidenceDecision['checklist'] = [];

  for (const source of dataset.sources) {
    if (source.required && !source.present) {
      missingEvidence.push({
        type: 'MISSING_SOURCE',
        severity: 'blocker',
        message: `Required source ${source.source}/${source.sheetName} is missing.`,
      });
    }
    if (source.missingColumns.length > 0) {
      missingEvidence.push({
        type: 'MISSING_COLUMN',
        severity: 'blocker',
        message: `${source.sheetName} is missing columns: ${source.missingColumns.join(', ')}.`,
        affectedCount: source.missingColumns.length,
      });
    }
  }
  checklist.push({
    check: 'Source availability and required columns',
    status: missingEvidence.some((i) => i.type === 'MISSING_SOURCE' || i.type === 'MISSING_COLUMN')
      ? 'FAIL'
      : 'PASS',
    detail: 'Teams, OneDrive, Forms, KPI, Rules and Template sheets were mapped to simulated sources.',
  });

  const inProgressCourses = dataset.courses.filter((c) => c.status.toLowerCase() !== 'completed');
  for (const course of inProgressCourses) {
    missingEvidence.push({
      type: 'IN_PROGRESS_COURSE',
      severity: 'blocker',
      courseId: course.courseId,
      message: `Course ${course.courseId} is ${course.status}; final effectiveness conclusion is blocked until completion.`,
    });
  }
  checklist.push({
    check: 'Course status',
    status: inProgressCourses.length > 0 ? 'FAIL' : 'PASS',
    detail:
      inProgressCourses.length > 0
        ? `${inProgressCourses.length} course(s) are not completed.`
        : 'All selected courses are completed.',
  });

  for (const course of dataset.courses) {
    const trainees = dataset.trainees.filter((t) => t.courseId === course.courseId);
    const expectedAttendanceRows = trainees.length * course.totalSessions;
    const actualAttendanceRows = dataset.attendance.filter((a) => a.courseId === course.courseId).length;
    if (expectedAttendanceRows > 0 && actualAttendanceRows < expectedAttendanceRows) {
      missingEvidence.push({
        type: 'MISSING_ATTENDANCE',
        severity: course.status.toLowerCase() === 'completed' ? 'blocker' : 'warning',
        courseId: course.courseId,
        affectedCount: expectedAttendanceRows - actualAttendanceRows,
        message: `Attendance has ${actualAttendanceRows}/${expectedAttendanceRows} expected rows for ${course.courseId}.`,
      });
    }

    const assessmentCount = dataset.assessments.filter((a) => a.courseId === course.courseId).length;
    if (course.status.toLowerCase() === 'completed' && assessmentCount < trainees.length) {
      missingEvidence.push({
        type: 'MISSING_ASSESSMENT',
        severity: 'blocker',
        courseId: course.courseId,
        affectedCount: trainees.length - assessmentCount,
        message: `Assessment has ${assessmentCount}/${trainees.length} trainee rows for ${course.courseId}.`,
      });
    }

    const feedbackCount = dataset.feedback.filter((f) => f.courseId === course.courseId).length;
    if (trainees.length > 0 && feedbackCount / trainees.length < 0.6) {
      missingEvidence.push({
        type: 'INSUFFICIENT_FEEDBACK',
        severity: 'warning',
        courseId: course.courseId,
        affectedCount: feedbackCount,
        message: `Feedback response rate is below 60% for ${course.courseId}.`,
      });
    }
  }

  checklist.push({
    check: 'Attendance completeness',
    status: hasType(missingEvidence, 'MISSING_ATTENDANCE', 'blocker') ? 'FAIL' : hasType(missingEvidence, 'MISSING_ATTENDANCE') ? 'WARN' : 'PASS',
    detail: 'Expected attendance rows are trainee count × total sessions. Late is retained for metrics as partial attendance.',
  });
  checklist.push({
    check: 'Assessment completeness',
    status: hasType(missingEvidence, 'MISSING_ASSESSMENT') ? 'FAIL' : 'PASS',
    detail: 'Completed courses require one assessment/pass-status row per trainee.',
  });
  checklist.push({
    check: 'Feedback completeness',
    status: hasType(missingEvidence, 'INSUFFICIENT_FEEDBACK') ? 'WARN' : 'PASS',
    detail: 'NORM-14 requires at least 60% feedback response rate for valid analysis.',
  });

  const courseIds = new Set(dataset.courses.map((c) => c.courseId));
  const unknownCourseRows = [
    ...dataset.attendance.map((r) => ({ courseId: r.courseId, source: 'attendance' })),
    ...dataset.assessments.map((r) => ({ courseId: r.courseId, source: 'assessment' })),
    ...dataset.feedback.map((r) => ({ courseId: r.courseId, source: 'feedback' })),
    ...dataset.costs.map((r) => ({ courseId: r.courseId, source: 'cost/ROI' })),
  ].filter((r) => !courseIds.has(r.courseId));
  for (const row of unknownCourseRows.slice(0, 20)) {
    missingEvidence.push({
      type: 'CONSISTENCY_ERROR',
      severity: 'blocker',
      courseId: row.courseId,
      message: `Unknown course id ${row.courseId} found in ${row.source}.`,
    });
  }

  for (const assessment of dataset.assessments) {
    const course = dataset.courses.find((c) => c.courseId === assessment.courseId);
    if (!course || assessment.score === null || assessment.passStatus === null) continue;
    const expectedPass = assessment.score >= course.passThresholdScore;
    if (expectedPass !== assessment.passStatus) {
      missingEvidence.push({
        type: 'SCORE_INCONSISTENCY',
        severity: 'blocker',
        courseId: assessment.courseId,
        employeeId: assessment.employeeId,
        message: `Pass_Status conflicts with score/threshold for ${assessment.employeeId} in ${assessment.courseId}.`,
      });
    }
  }

  checklist.push({
    check: 'Consistency: course ID, trainee ID, period',
    status:
      hasType(missingEvidence, 'CONSISTENCY_ERROR') || hasType(missingEvidence, 'SCORE_INCONSISTENCY')
        ? 'FAIL'
        : 'PASS',
    detail: 'Cross-source course IDs and pass-status logic were checked against the catalog.',
  });

  const hasBlocker = missingEvidence.some((item) => item.severity === 'blocker');
  const hasWarning = missingEvidence.some((item) => item.severity === 'warning');
  const status = hasBlocker ? 'BLOCKED' : hasWarning ? 'PARTIAL_PASS' : 'PASS';

  return {
    evidenceId: id('ev'),
    datasetId: dataset.datasetId,
    status,
    generatedAt: new Date().toISOString(),
    missingEvidence,
    checklist,
    canGenerateFinalConclusion: !hasBlocker,
  };
}

function hasType(
  items: MissingEvidenceItem[],
  type: MissingEvidenceItem['type'],
  severity?: MissingEvidenceItem['severity'],
): boolean {
  return items.some((item) => item.type === type && (!severity || item.severity === severity));
}
