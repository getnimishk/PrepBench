// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Box, Button, Typography } from '@mui/material';
import { MessageSquareQuote } from 'lucide-react';
import { usePreparation } from '../context/PreparationContext';
import { EmptyState, ErrorState, LoadingState } from '../components/common/States';
import { Explanation } from '../components/common/Explanation';
import { Actions, Detail, Note, PageHead, Panel, PanelHead, Pill } from '../components/ui/primitives';
import { getInterviewQuestions } from '../services/api';
import { apiErrorMessage } from '../services/apiError';
import { getSubjectCapabilities } from '../services/capabilities';
import { shortDate } from '../services/portfolio';
import { parseSayItSource, ROLES } from '../services/scenarios/scenarioAttempts';
import type { InterviewQuestion } from '../types/interviewQuestion';

/**
 * A Domain's Say-it answers (Domains spec §6.10, decision 19): every answer saved
 * from a scenario while the Domain was the context, with its scenario, role, guide
 * version and date. Read-only: an answer is changed where it was written, in the
 * scenario. A Domain has no interview rounds of its own, so this links to its
 * preparations that have an Interview hub. Its answers never appear in the shared
 * library or in a preparation's.
 */

type State =
  | { status: 'loading' }
  | { status: 'ready'; items: InterviewQuestion[] }
  | { status: 'error'; message: string };

export const DomainSayItPage: React.FC = () => {
  const { domain, preparations, selectContext, loading } = usePreparation();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [reload, setReload] = useState(0);
  const seq = useRef(0);
  const domainId = domain?.id ?? null;

  useEffect(() => {
    if (domainId === null) return;
    // Only the latest Domain's answer is applied: one that arrives late for the
    // Domain chosen before is dropped (testing rule 5).
    const mine = ++seq.current;
    setState({ status: 'loading' });
    getInterviewQuestions({ learning_domain_id: domainId, limit: 500 })
      .then((res) => { if (mine === seq.current) setState({ status: 'ready', items: res.items }); })
      .catch((err) => {
        if (mine === seq.current) setState({ status: 'error', message: apiErrorMessage(err, 'Your answers did not load.') });
      });
  }, [domainId, reload]);

  const retry = useCallback(() => setReload((n) => n + 1), []);

  if (loading) return <LoadingState label="Loading your preparation…" />;

  if (!domain) {
    return (
      <Box>
        <PageHead eyebrow="Interview" title="Say-it answers" sub="A Domain's saved scenario answers." />
        <Note>
          Say-it answers here belong to a Domain. Choose a Domain in the header to read the answers saved in it.
          A preparation keeps its own answers in its Interview hub.
        </Note>
      </Box>
    );
  }

  const withHub = domain.tracks
    .map((t) => preparations.find((p) => p.id === t.id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p) && getSubjectCapabilities(p).interview);

  return (
    <Box>
      <PageHead
        eyebrow={`${domain.name} · Interview`}
        title="Say-it answers"
        sub={`The answers you saved from scenarios while working in ${domain.name}. To change one, open its scenario. They stay this Domain's: they are not in the shared library or any preparation's.`}
        actions={<Button variant="outlined" component={RouterLink} to="/scenarios">Open the scenarios</Button>}
      />

      {withHub.length > 0 && (
        <Panel component="section" aria-labelledby="sayit-hubs" soft sx={{ mb: '18px' }}>
          <PanelHead title="Rehearse out loud" titleId="sayit-hubs">
            <Detail>A Domain has no interview rounds. These preparations in it do, with their own saved answers.</Detail>
          </PanelHead>
          <Actions>
            {withHub.map((p) => (
              <Button
                key={p.id}
                variant="outlined"
                onClick={() => {
                  selectContext({ kind: 'track', id: p.id });
                  navigate('/interview');
                }}
              >
                Open {p.name}’s Interview hub
              </Button>
            ))}
          </Actions>
        </Panel>
      )}

      <Panel component="section" aria-labelledby="sayit-list">
        <PanelHead title="Saved answers" titleId="sayit-list" />
        {state.status === 'loading' ? (
          <LoadingState label="Loading your answers…" />
        ) : state.status === 'error' ? (
          <ErrorState what="Your answers did not load." saved="nothing_to_save" detail={state.message} onRetry={retry} />
        ) : state.items.length === 0 ? (
          <EmptyState
            icon={<MessageSquareQuote size={28} />}
            title="No answers saved yet"
            why={`An answer appears here when you write the Say-it step of a scenario while ${domain.name} is chosen.`}
          />
        ) : (
          <Box component="ul" aria-label="Saved answers" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: '10px' }}>
            {state.items.map((q) => <AnswerCard key={q.id} question={q} />)}
          </Box>
        )}
      </Panel>
    </Box>
  );
};

const AnswerCard: React.FC<{ question: InterviewQuestion }> = ({ question }) => {
  const source = parseSayItSource(question.source_ref);
  const role = source ? ROLES.find((r) => r.id === source.role) : undefined;
  const titleId = `sayit-${question.id}`;
  return (
    <Box
      component="li" aria-labelledby={titleId}
      sx={{ border: '1px solid', borderColor: 'pb.line', borderRadius: '10px', p: '14px 16px', bgcolor: 'pb.surface' }}
    >
      <Box sx={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', mb: '6px' }}>
        {role && <Pill tone="neutral">{role.label}</Pill>}
        {source && <Pill tone="neutral">{`${source.packId} v${source.version}`}</Pill>}
        <Typography variant="caption" color="text.secondary">{shortDate(question.created_at)}</Typography>
      </Box>
      <Typography id={titleId} component="h3" sx={{ fontWeight: 700, fontSize: (t) => t.typography.pxToRem(15), mb: '6px' }}>
        {question.question_text}
      </Typography>
      {question.prepared_answer?.trim()
        ? <Explanation text={question.prepared_answer} variant="body2" />
        : <Detail>No answer written.</Detail>}
      {source && (
        <Box sx={{ mt: '8px' }}>
          <Button size="small" component={RouterLink} to={`/scenarios/${source.packId}/${source.scenarioId}`}>
            Open the scenario
          </Button>
        </Box>
      )}
    </Box>
  );
};

export default DomainSayItPage;
