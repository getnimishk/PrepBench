// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useMemo, useState } from 'react';
import { Box, Button } from '@mui/material';
import type { ExamDetail, SaveAnswerRequest } from '../../types/exam';
import {
  answersWord, answerText, clearUnrecorded, readUnrecorded, unrecordedIn,
} from '../../services/examOutbox';
import { Actions, Detail, Panel, PanelHead } from '../ui/primitives';

/** The answers themselves, by question, in the learner's own words. */
export const UnrecordedList: React.FC<{
  paper: Pick<ExamDetail, 'question_ids_order' | 'questions'>;
  answers: SaveAnswerRequest[];
  /** False when this browser refused to store them: then this screen is their only copy. */
  onDevice?: boolean;
}> = ({ paper, answers, onDevice = true }) => {
  const questions = new Map(paper.questions.map((q) => [q.id, q]));
  const one = answers.length === 1;
  return (
    <>
      <Detail>
        {`${answersWord(answers.length)} picked on this device ${one ? "isn't" : "aren't"} in the score: `
          + `${one ? 'it' : 'they'} didn't reach the server in time, or the server refused ${one ? 'it' : 'them'}. `
          + (onDevice
            ? `${one ? 'It is' : 'They are'} kept on this device only.`
            : `This browser won't store ${one ? 'it' : 'them'}, so note ${one ? 'it' : 'them'} before you leave.`)}
      </Detail>
      <Box component="ul" sx={{ m: 0, mt: '8px', pl: '18px' }}>
        {answers.map((a) => (
          <Box component="li" key={a.question_id} sx={{ mt: '4px', overflowWrap: 'anywhere' }}>
            {`Question ${paper.question_ids_order.indexOf(a.question_id) + 1}: ${answerText(questions.get(a.question_id)!, a.selected_option_ids)}`}
          </Box>
        ))}
      </Box>
    </>
  );
};

/**
 * A submitted paper's answers that only this device has. The score is right without them (the
 * time limit is the server's); this says which they were, until the learner removes them.
 */
export const UnrecordedAnswers: React.FC<{ paper: ExamDetail }> = ({ paper }) => {
  const [removed, setRemoved] = useState(false);
  const answers = useMemo(() => unrecordedIn(readUnrecorded(paper.id), paper), [paper]);
  if (removed || answers.length === 0) return null;
  return (
    <Panel component="section" aria-label="Answers not in the score" sx={{ mt: '20px', maxWidth: 900 }}>
      <PanelHead title="Answers not in the score" />
      <UnrecordedList paper={paper} answers={answers} />
      <Actions sx={{ mt: '14px' }}>
        <Button variant="outlined" onClick={() => { clearUnrecorded(paper.id); setRemoved(true); }}>
          Remove from this device
        </Button>
      </Actions>
    </Panel>
  );
};
