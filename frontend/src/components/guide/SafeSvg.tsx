// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { sanitizeSvg } from './sanitizeSvg';
import { DiagramError, DiagramFigure } from './DiagramFrame';
import { diagramMaxWidth, diagramMinWidth, extractSvgAlt } from './guideUtils';

export const SafeSvg: React.FC<{ source: string }> = ({ source }) => {
  const result = sanitizeSvg(source);
  if (!result.ok) return <DiagramError what="SVG" reason={result.reason} source={source} />;

  return (
    <DiagramFigure
      src={`data:image/svg+xml;utf8,${encodeURIComponent(source)}`}
      alt={extractSvgAlt(source)}
      minWidth={diagramMinWidth(source)}
      maxWidth={diagramMaxWidth(source)}
    />
  );
};
