// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { Readiness, Subject } from '../../types/subject';
import { pct } from '../../services/readinessText';
import { dayMonth } from '../../services/format';
import { BigFigure, Detail, Metric, MetricRow, Panel, Sub } from '../ui/primitives';
import { usePb } from '../../theme/usePb';

/**
 * Trend chart: qualifying mock exam scores drawn against the pass mark line.
 */
const TrendChart: React.FC<{ scores: number[]; passMark: number | null }> = ({
  scores, passMark,
}) => {
  const theme = useTheme();
  const pb = usePb();
  if (scores.length < 2) return null;

  const W = 460;
  const H = 116;
  const padX = 26;
  const padTop = 18;
  const padBottom = 26;

  const values = passMark != null ? [...scores, passMark] : scores;
  const lo = Math.max(0, Math.min(...values) - 8);
  const hi = Math.min(100, Math.max(...values) + 8);
  const span = hi - lo || 1;

  const x = (i: number) => padX + (i * (W - padX * 2)) / (scores.length - 1);
  const y = (v: number) => padTop + (1 - (v - lo) / span) * (H - padTop - padBottom);

  const line = scores.map((s, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(s)}`).join(' ');
  const area = `${line} L ${x(scores.length - 1)} ${H - padBottom} L ${x(0)} ${H - padBottom} Z`;
  const accent = theme.palette.primary.main;
  const textScale = theme.typography.fontSize / 14;

  return (
    <Box sx={{ width: '100%', minWidth: 0, mt: (t) => t.typography.pxToRem(17) }}>
      <Box
        component="svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={
          `Your last ${scores.length} ${scores.length === 1 ? 'mock' : 'mocks'}: ${scores.map((s) => `${Math.round(s)}%`).join(', ')}.`
          + (passMark != null ? ` The pass mark is ${Math.round(passMark)}%.` : '')
        }
        sx={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
      >
        <defs>
          <linearGradient id="prepbench-trend" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.16" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>

        {passMark != null && (
          <>
            <line
              x1={padX - 10} y1={y(passMark)} x2={W - padX + 10} y2={y(passMark)}
              stroke={pb.rule} strokeWidth="1"
              strokeDasharray="4 4"
            />
            <text
              x={padX - 10} y={y(passMark) - 7} textAnchor="start"
              fontSize={Math.round(11 * textScale)} fontWeight="600"
              fill={theme.palette.text.secondary}
            >
              {Math.round(passMark)}% to pass
            </text>
          </>
        )}

        <path d={area} fill="url(#prepbench-trend)" />
        <path d={line} fill="none" stroke={accent} strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" />

        {scores.map((s, i) => {
          const under = passMark != null && s < passMark;
          return (
            <g key={i}>
              <circle
                cx={x(i)} cy={y(s)} r={i === scores.length - 1 ? 5.5 : 4}
                fill={under ? theme.palette.background.paper : accent}
                stroke={accent} strokeWidth="2.5"
              />
              <text
                x={x(i)} y={H - 8} textAnchor="middle"
                fontSize={Math.round(12 * textScale)} fontWeight={i === scores.length - 1 ? 700 : 500}
                fill={i === scores.length - 1
                  ? theme.palette.text.primary : theme.palette.text.secondary}
              >
                {Math.round(s)}%
              </text>
            </g>
          );
        })}
      </Box>
    </Box>
  );
};

/**
 * Current Evidence component: displays the latest qualifying mock score,
 * mock count, and trend against pass mark.
 */
export const CurrentEvidence: React.FC<{ subject: Subject; topicsProgressed: number | null }> = ({
  subject, topicsProgressed,
}) => {
  const r: Readiness = subject.readiness;
  const passMark = r.pass_mark ?? null;
  const scores = r.recent_scores ?? [];
  const latest = scores.length > 0 ? scores[scores.length - 1] : null;
  const weakest = r.weakest_domain ? r.domains.find((d) => d.domain === r.weakest_domain) : null;
  const last = dayMonth(r.latest_taken_at);
  const moved = r.points_per_mock != null && r.points_per_mock !== 0
    ? `${r.points_per_mock > 0 ? '+' : ''}${r.points_per_mock} a mock`
    : null;

  return (
    <Panel component="section" aria-labelledby="home-evidence">
      <Typography variant="overline" component="h2" id="home-evidence" sx={{ display: 'block', color: 'pb.faint' }}>
        Current evidence
      </Typography>

      {r.mock_count === 0 ? (
        <>
          <BigFigure>—</BigFigure>
          <Sub sx={{ mb: 0 }}>
            Readiness is read from full mocks under exam conditions, and none has been sat yet.
            Drills and review are practice; they do not move it.
          </Sub>
        </>
      ) : (
        <>
          <BigFigure detail={[passMark != null ? `· ${pct(passMark)} to pass` : null, moved ? `· ${moved}` : null].filter(Boolean).join(' ') || undefined}>
            {latest != null ? pct(latest) : '—'}
          </BigFigure>
          <MetricRow>
            <Metric value={`${r.mock_count} ${r.mock_count === 1 ? 'mock' : 'mocks'}`} label={last ? `evidence · last sat ${last}` : 'evidence'} />
            {weakest && weakest.score_pct != null && (
              <Metric
                value={pct(weakest.score_pct)}
                label={`${r.blockers.some((b) => b.kind === 'weak_domain' && b.domain === weakest.domain) ? 'under the floor' : 'lowest area'} · ${weakest.domain}`}
              />
            )}
            {topicsProgressed != null && <Metric value={topicsProgressed} label="topics progressed" />}
          </MetricRow>
          <Detail sx={{ mt: (t) => t.typography.pxToRem(14), fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'text.secondary' }}>
            Your last {scores.length} mock{scores.length === 1 ? '' : 's'}
          </Detail>
          {scores.length >= 2 ? (
            <TrendChart scores={scores} passMark={passMark} />
          ) : (
            <Detail sx={{ mt: (t) => t.typography.pxToRem(14) }}>
              One paper is a reading, not a direction. The shape of your progress appears from the second mock.
            </Detail>
          )}
          {r.most_improved && (
            <Detail sx={{ mt: (t) => t.typography.pxToRem(10) }}>
              {r.most_improved.domain} went from {pct(r.most_improved.before_pct)} to {pct(r.most_improved.after_pct)} between your last two mocks.
            </Detail>
          )}
          <Detail sx={{ mt: (t) => t.typography.pxToRem(10) }}>
            Broad assessments measure certification readiness; focused practice repairs gaps.
          </Detail>
        </>
      )}
    </Panel>
  );
};
