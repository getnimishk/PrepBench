// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useRef, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Box, Typography,
  Alert, CircularProgress, Chip, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Paper, TextField, Grid,
} from '@mui/material';
import { UploadCloud, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { validateRoadmapImport, confirmRoadmapImport } from '../../services/api';
import { scopeParams, type Scope } from '../../services/scope';
import { RoadmapImportPreview } from '../../types/roadmap';

import { apiErrorMessage } from '../../services/apiError';

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: (roadmapId: number) => void;
  /** The preparation it is imported in: linked and started there, with the workbook's
   *  progress and the schedule. Null: a roadmap definition only -- no progress, no schedule.
   *  A Track's id, or a Domain's ref (Domains spec §6.3). */
  subjectId?: Scope;
}

/** Whether a row records anything beyond "not started" (the server's own test). */
const carriesProgress = (t: RoadmapImportPreview['topics'][number]) =>
  t.status !== 'not_started' || t.progress_percentage !== 0 || !!t.started_at || !!t.completed_at
  || !!t.evidence_notes?.trim();

/** "2 reference sheets · 1 plan sheet": only the non-zero parts. A preview
 *  resource with no purpose is a reference sheet, as the importer stores it. */
function describeSheetSplit(resources: RoadmapImportPreview['resources']): string {
  const plan = resources.filter((r) => r.purpose === 'plan').length;
  const reference = resources.length - plan;
  const noun = (n: number, kind: string) => `${n} ${kind} sheet${n === 1 ? '' : 's'}`;
  return [reference > 0 && noun(reference, 'reference'), plan > 0 && noun(plan, 'plan')]
    .filter(Boolean).join(' · ');
}

export const RoadmapImportModal: React.FC<Props> = ({ open, onClose, onImported, subjectId = null }) => {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<RoadmapImportPreview | null>(null);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState('');
  const [weeklyHours, setWeeklyHours] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setError(null);
    setStartDate('');
    setWeeklyHours('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setPreview(null);
    setError(null);
    setValidating(true);
    try {
      setPreview(await validateRoadmapImport(selected));
    } catch (err) {
      setError(
        apiErrorMessage(err, 'Could not read this file. Supported formats are .xlsx, .json, .md, and .csv.')
      );
    } finally {
      setValidating(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setImporting(true);
    setError(null);
    try {
      const result = await confirmRoadmapImport({
        title: preview.title,
        description: preview.description,
        source_filename: preview.source_filename,
        topics: preview.topics,
        resources: preview.resources,
        sheets: preview.sheets,
        ...(subjectId != null ? {
          ...scopeParams(subjectId),
          start_date: startDate || null,
          weekly_hours_budget: weeklyHours ? Number(weeklyHours) : null,
        } : {}),
      });
      reset();
      onImported(result.roadmap_id);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to import this roadmap.'));
    } finally {
      setImporting(false);
    }
  };

  const sheetSplit = preview ? describeSheetSplit(preview.resources) : '';
  // With no preparation there is nowhere for progress to go: the server refuses it,
  // so say so before the learner presses Import.
  const progressRows = preview ? preview.topics.filter(carriesProgress).length : 0;
  const progressNeedsPreparation = subjectId == null && progressRows > 0;
  // A plan sheet's hours and dates belong to one preparation too; with none, it is kept as a reference sheet.
  const planSheets = preview ? preview.resources.filter((r) => r.purpose === 'plan').length : 0;
  const plansBecomeReference = subjectId == null && planSheets > 0;
  const totalHours = preview
    ? preview.topics.reduce((sum, t) => sum + (t.estimated_hours || 0), 0)
    : 0;

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
        <UploadCloud size={22} /> Import Roadmap
      </DialogTitle>

      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <Box sx={{ mb: 2 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xlsm,.json,.md,.markdown,.csv"
            onChange={handleFileChange}
            style={{ display: 'none' }}
            data-testid="roadmap-file-input"
          />
          <Button variant="outlined" onClick={() => fileInputRef.current?.click()} disabled={validating}>
            {file ? 'Choose a different file' : 'Choose file'}
          </Button>
          {file && <Typography variant="body2" sx={{ mt: 1 }}>{file.name}</Typography>}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            Accepts .xlsx, .json, .md, and .csv. A spreadsheet needs a table with Phase and Topic
            columns; extra sheets are kept alongside the roadmap, and reference sheets also
            appear in the Study Library.
          </Typography>
        </Box>

        {validating && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 2 }}>
            <CircularProgress aria-hidden size={18} /> <Typography variant="body2">Reading file…</Typography>
          </Box>
        )}

        {preview && (
          <>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
              <Chip icon={<CheckCircle2 size={14} />} color="success"
                    label={`${preview.topics.length} topics`} />
              <Chip label={`${preview.phases.length} phases`} variant="outlined" />
              {sheetSplit && <Chip label={sheetSplit} variant="outlined" />}
              {totalHours > 0 && <Chip label={`${totalHours}h estimated`} variant="outlined" />}
            </Box>

            {/* Warnings are shown, never swallowed -- they are how the user
                finds out a summary row was dropped or a progress sheet could
                not be read. */}
            {preview.warnings.map((warning, index) => (
              <Alert key={index} severity="warning" icon={<AlertTriangle size={18} />} sx={{ mb: 1 }}>
                {warning}
              </Alert>
            ))}
            {preview.ignored_sheets.length > 0 && (
              <Alert severity="info" sx={{ mb: 1 }}>
                Ignored sheet(s): {preview.ignored_sheets.join(', ')}
              </Alert>
            )}

            {progressNeedsPreparation && (
              <Alert severity="info" sx={{ mb: 1 }}>
                This workbook records progress on {progressRows} topic{progressRows === 1 ? '' : 's'}. Progress belongs
                to one preparation: choose it in the header first, then import.
              </Alert>
            )}
            {plansBecomeReference && (
              <Alert severity="info" sx={{ mb: 1 }}>
                {planSheets === 1 ? 'Its plan sheet' : `Its ${planSheets} plan sheets`} will be kept as reference
                {planSheets === 1 ? ' sheet' : ' sheets'}, because a plan belongs to one preparation. To keep it as a plan,
                choose that preparation in the header first.
              </Alert>
            )}

            {subjectId != null && (
            <Grid container spacing={2} sx={{ mt: 0.5, mb: 2 }}>
              <Grid
                size={{
                  xs: 12,
                  sm: 6
                }}>
                <TextField
                  fullWidth type="date" label="Start date (optional)"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  helperText="Needed for the schedule view"
                  slotProps={{
                    inputLabel: { shrink: true }
                  }}
                />
              </Grid>
              <Grid
                size={{
                  xs: 12,
                  sm: 6
                }}>
                <TextField
                  fullWidth type="number" label="Study hours per week (optional)"
                  value={weeklyHours}
                  onChange={(e) => setWeeklyHours(e.target.value)}
                  helperText="Used to project the timeline"
                  slotProps={{
                    htmlInput: { min: 1, step: 1 }
                  }}
                />
              </Grid>
            </Grid>
            )}

            <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 700, mb: 1 }}>
              Preview
            </Typography>
            <TableContainer
              component={Paper} variant="outlined" sx={{ maxHeight: 300 }}
              tabIndex={0} role="region" aria-label="Preview of the topics to import"
            >
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Phase</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Topic</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Hours</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {preview.topics.map((topic, index) => (
                    <TableRow key={index}>
                      <TableCell>{topic.phase_name}</TableCell>
                      <TableCell>{topic.title}</TableCell>
                      <TableCell>{topic.estimated_hours ?? '—'}</TableCell>
                      <TableCell>{topic.status.replace('_', ' ')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={handleClose} disabled={importing}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={!preview || preview.topics.length === 0 || importing || progressNeedsPreparation}
          startIcon={importing ? <CircularProgress aria-hidden size={16} color="inherit" /> : undefined}
        >
          {importing ? 'Importing…' : 'Import Roadmap'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
