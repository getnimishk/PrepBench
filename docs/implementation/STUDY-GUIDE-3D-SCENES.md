# Interactive 3D figures in study guides

Built 2026-12-25 from the learner's approved design (approach C: content in the pack, layout in the app).
First figure: "What is Apache Kafka?" in chapter 2 of the Kafka guide v3.
Second: "Inside a small Kafka cluster" in chapter 4 (`layouts/kafkaCluster.ts`, which extends the first drawing).
The prototype's 12-step version, with two topics and four applications, was left out on purpose: too much for one picture.

## Where things live

| What | Where |
|---|---|
| Every word and fact of a figure | A ` ```scene ` fence (JSON) in the chapter's Markdown, where the figure belongs |
| Its shape and checks | `backend/app/content/scenes.py`, run by `build_content_pack.py` and the pack tests |
| Reading a fence in the app | `frontend/src/components/guide/scene/sceneContent.ts` |
| The card in the chapter | `GuideText.tsx`: the figure's name and "Open the figure" |
| The figure's own page | `pages/GuideFigurePage.tsx`, `/learn/guides/:packId/:chapterId/figures/:sceneId` (2026-12-25, the learner's choice: in the chapter it made scrolling hard) |
| The figure | `SceneFigure.tsx`: 3D or flat, camera buttons, steps, parts list, the figure as text |
| The 3D view (loaded only when shown) | `SceneCanvas.tsx`, `sceneKit.ts`, `layouts/` |

The fence stays inside a block's `md`, so the API and its types don't change.

## Rules

- **No visible text and no facts in a layout.** Labels come from the scene's `captions`, facts from its `data`,
  `parts` and `steps`. Each step cites sections of the pack's research notes.
- A layout's `problem()` names the field it can't draw; `sceneContent.test.ts` runs it over every pack file, and also
  checks that the clickable parts and the scene's `parts` are the same list.
- A figure always has a flat image (`fallback`): shown first below 600px, and whenever 3D can't be drawn.
- Three.js is pinned at 0.170.0 and reached only through the dynamic import in `SceneFigure.tsx`. Never import it, or
  anything in `layouts/`, from a screen.
- Colours come from the tokens; label sizes from `pxToRem`. Reduced motion (the app's setting or the system's) stops all movement.
- The scroll wheel scrolls the page, never the picture: zoom has buttons.

## Adding a figure

1. Put new facts in the research notes first.
2. Write the fence in the chapter. An existing layout may do; otherwise add one in `layouts/` and register it in `layouts/index.ts`.
3. Rebuild the pack and run the pack tests and `npm test`.
4. Look at every step in light, dark, Large text and at 390px. Labels colliding is the usual problem; `square` on a
   camera view sets how far back it stands on a phone. A browser without a graphics card moves the camera slowly, so
   let it settle before judging a screenshot.
