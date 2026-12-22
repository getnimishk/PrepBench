// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Typography } from '@mui/material';
import { usePrepLink } from '../../../context/usePrepLink';
import { getSubjectCapabilities } from '../../../services/capabilities';
import { isNavKeySupported, type NavKey } from '../../common/navigation';
import { Detail, Panel, Pill } from '../../ui/primitives';
import { SessionAction } from './SessionAction';
import { SittingDialog } from './SittingDialog';
import { SittingHistory } from './SittingHistory';
import type { Read, Step } from '../../../services/domainHome/types';
import type { ExamSitting, Subject } from '../../../types/subject';

/**
 * A certification's own practice: its question bank, its mock exam and Agile Metrics, each
 * by the sidebar's rule for that preparation. Each opens as that preparation (decision 12).
 */
const PRACTICE: { key: NavKey; label: string; path: string }[] = [
  { key: 'bank', label: 'Question bank', path: '/question-bank' },
  { key: 'exam', label: 'Mock exam', path: '/exam-setup' },
  { key: 'agile-sandbox', label: 'Agile Metrics', path: '/chart-sandbox' },
];

function practiceLinks(track: Subject): { label: string; path: string }[] {
  if (track.kind !== 'certification') return [];
  const caps = getSubjectCapabilities(track);
  return PRACTICE.filter(({ key }) => (
    isNavKeySupported(key, caps, track, 'track')
    && (key !== 'exam' || (track.question_count > 0 && track.has_exam_profile))
  ));
}

/** A certification's own verdict, as Home reads it from the readiness engine (D13); never computed here. */
function verdict(track: Subject): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (track.question_count === 0) return { label: 'Verdict: DATA NOT AVAILABLE', tone: 'neutral' };
  if (track.readiness.mock_count === 0) return { label: 'Verdict: NOT MEASURED YET', tone: 'neutral' };
  return track.readiness.state === 'ready'
    ? { label: 'Verdict: READY', tone: 'success' }
    : { label: 'Verdict: NOT READY', tone: 'warning' };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface StepHandlers {
  today: string;
  onExpired: (sessionId: number) => void;
  onSubmitted: (sessionId: number) => void;
  announce: (text: string) => void;
  onSittingSaved: () => void;
}

/** One step of Your path: a preparation as itself (or the Domain's own roadmap), with its one next action. */
export const StepCard: React.FC<{
  step: Step;
  member: Subject | null;
  sittings: Read<ExamSitting[]>;
} & StepHandlers> = ({ step, member, sittings, today, onExpired, onSubmitted, announce, onSittingSaved }) => {
  const prepLink = usePrepLink();
  const [dialog, setDialog] = useState<{ corrects: ExamSitting | null } | null>(null);
  // Focus once the sitting dialog closes (audit M10): after a save, to Record a sitting (a corrected
  // entry loses its own button); after Cancel, back to what opened it. Never the page.
  const opener = useRef<HTMLElement | null>(null);
  const recordButton = useRef<HTMLButtonElement>(null);
  const saved = useRef(false);
  const [refocus, setRefocus] = useState<'none' | 'record' | 'opener'>('none');
  const openDialog = (corrects: ExamSitting | null) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    saved.current = false;
    setDialog({ corrects });
  };
  useEffect(() => {
    if (refocus === 'none') return undefined;
    const frame = requestAnimationFrame(() => {
      const back = opener.current;
      const target = refocus === 'opener' && back && back.isConnected && back !== document.body ? back : recordButton.current;
      target?.focus();
      setRefocus('none');
    });
    return () => cancelAnimationFrame(frame);
  }, [refocus]);
  const titleId = `domain-step-${step.kind}-${step.id}`;
  const lineId = `${titleId}-line`;
  const v = member?.kind === 'certification' ? verdict(member) : null;
  const ink = step.youAreHere;
  const action = step.action;
  return (
    <Panel soft component="article" aria-labelledby={titleId}>
      <Box sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap', mb: '6px' }}>
        <Pill tone={step.kind === 'certification' ? 'accent' : 'neutral'}>
          {step.kind === 'certification' ? 'Certification' : step.kind === 'skill' ? 'Skill' : "The Domain's own roadmap"}
        </Pill>
        {v && <Pill tone={v.tone}>{v.label}</Pill>}
        {step.youAreHere && <Pill tone="success">You are here</Pill>}
      </Box>
      <Typography variant="h6" component="h3" id={titleId}>{step.name}</Typography>
      {member?.kind === 'certification' && (
        <Detail sx={{ mt: '4px' }}>
          {member.question_count === 0
            ? 'No questions loaded'
            : `${plural(member.question_count, 'question', 'questions')} · ${plural(member.readiness.mock_count, 'mock', 'mocks')} sat`}
        </Detail>
      )}
      <Box id={lineId} tabIndex={-1} sx={{ mt: '6px', display: 'grid', gap: '2px', outline: 'none' }}>
        {step.lines.map((l) => <Detail key={l}>{l}</Detail>)}
      </Box>
      <Box sx={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-start', mt: '10px' }}>
        {action && (action.session ? (
          <SessionAction
            sessionId={action.session.id}
            title={action.session.title}
            href={prepLink(action.to, action.prepId)}
            timed={action.session.timed}
            timedOut={action.session.timedOut}
            lineId={lineId}
            label={action.label}
            variant={ink ? 'contained' : 'outlined'}
            color={ink ? 'ink' : undefined}
            onExpired={onExpired}
            onSubmitted={onSubmitted}
            announce={announce}
          />
        ) : (
          <Button
            size="small"
            component={RouterLink}
            to={prepLink(action.to, action.prepId)}
            variant={ink ? 'contained' : 'outlined'}
            color={ink ? 'ink' : undefined}
          >
            {action.label}
          </Button>
        ))}
        {member && (
          <Button size="small" variant="text" component={RouterLink} to={prepLink('/', member.id)}>Open {member.name}</Button>
        )}
      </Box>
      {member && practiceLinks(member).length > 0 && (
        <Box sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap', mt: '8px' }}>
          {practiceLinks(member).map((l) => (
            <Button key={l.path} size="small" variant="outlined" component={RouterLink} to={prepLink(l.path, member.id)}
              aria-label={`${l.label}, opens ${member.name}`}>
              {l.label}
            </Button>
          ))}
        </Box>
      )}
      {member?.kind === 'certification' && (
        <Box sx={{ mt: '10px' }}>
          {sittings === 'failed' ? <Detail>Couldn&apos;t read its recorded sittings.</Detail>
            : sittings !== undefined && (
              <SittingHistory name={member.name} sittings={sittings} onCorrect={openDialog} />
            )}
          <Button ref={recordButton} size="small" variant="text" onClick={() => openDialog(null)} sx={{ mt: '4px' }}>
            Record a sitting
          </Button>
          <SittingDialog
            open={dialog !== null}
            subjectId={member.id}
            name={member.name}
            today={today}
            corrects={dialog?.corrects ?? null}
            onClose={() => { setDialog(null); setRefocus(saved.current ? 'record' : 'opener'); }}
            onSaved={() => { saved.current = true; onSittingSaved(); }}
            disableRestoreFocus
          />
        </Box>
      )}
    </Panel>
  );
};
