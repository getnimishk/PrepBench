// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useMemo, useRef, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import type { ExamDetail, SaveAnswerRequest } from '../../types/exam';
import {
  answersWord, answerText, clearDeviceCopies, keptInTabOnly, readKeptAnswers, readUnrecorded, unrecordedIn, unrecordedInTabOnly, withAnswer,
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
  const [asking, setAsking] = useState(false);
  const [removed, setRemoved] = useState(false);
  const gone = useRef<HTMLParagraphElement>(null);
  // Answers still waiting to be sent are here too: once the paper is submitted, from another tab
  // say, nothing can send them. Where a question has both, the one
  // listed as refused is the newer pick (`addUnrecorded`).
  const answers = useMemo(
    () => unrecordedIn(readUnrecorded(paper.id)
      .reduce(withAnswer, readKeptAnswers(paper.id).filter((a) => a.selected_option_ids.length > 0)), paper),
    [paper],
  );
  if (answers.length === 0) return null;
  const one = answers.length === 1;
  return (
    <Panel component="section" aria-label="Answers not in the score" sx={{ mt: '20px', maxWidth: 900 }}>
      <PanelHead title="Answers not in the score" />
      {removed ? (
        <Typography ref={gone} tabIndex={-1} variant="body2" component="p">Removed from this device.</Typography>
      ) : (
        <>
          <UnrecordedList
            paper={paper}
            answers={answers}
            onDevice={!keptInTabOnly(paper.id) && !unrecordedInTabOnly(paper.id)}
          />
          <Actions sx={{ mt: '14px' }}>
            <Button variant="outlined" onClick={() => setAsking(true)}>Remove from this device</Button>
          </Actions>
        </>
      )}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="remove-unrecorded"
        // The button it would give focus back to has gone, so focus goes to what happened.
        slotProps={{ transition: { onExited: () => gone.current?.focus() } }}
      >
        <DialogTitle id="remove-unrecorded">{`Remove ${answersWord(answers.length)} from this device?`}</DialogTitle>
        <DialogContent>
          <Typography>
            {`The server doesn't have ${one ? 'it' : 'them'}, so there is no other copy. This can't be undone. `
              + "It doesn't change the score."}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setAsking(false)}>{one ? 'Keep it' : 'Keep them'}</Button>
          <Button
            variant="contained"
            color="ink"
            onClick={() => { clearDeviceCopies(paper.id); setRemoved(true); setAsking(false); }}
          >
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </Panel>
  );
};
