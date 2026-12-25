# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Interactive 3D figures ("scenes") written inside a guide chapter.

A scene is a ```scene fence in a block's Markdown, holding JSON. Every visible word
and every fact of the figure lives there, next to the text it illustrates, so it is
reviewed and tested as chapter text is. The app only holds a layout, by name, that
draws it (`frontend/src/components/guide/scene/`). docs/implementation/STUDY-GUIDE-3D-SCENES.md.
"""
import json
import re
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

_SCENE_FENCE = re.compile(r"^```scene[ \t]*\n(.*?)^```[ \t]*$", re.M | re.S)
_SCENE_OPEN = re.compile(r"^\s*```scene\b", re.M)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SceneFallback(_Strict):
    """The flat figure: shown on a phone first, without WebGL, or when the learner picks it."""
    src: str = Field(pattern=r"^/assets/[^)\s]+$")
    alt: str = Field(min_length=1)


class SceneCamera(_Strict):
    key: str
    label: str


class ScenePart(_Strict):
    id: str
    name: str
    text: str


class SceneStep(_Strict):
    title: str = Field(min_length=1)
    body: str = Field(min_length=1)
    sources: str = Field(pattern=r"§\d+")
    highlight: List[str] = []
    camera: str
    state: Dict[str, Any] = {}


class SceneLegendEntry(_Strict):
    mark: str
    text: str


class SceneGlossaryEntry(_Strict):
    term: str
    text: str


class SceneIllustration(_Strict):
    """The words framing an illustration: a two-part title, a definition, a legend and a glossary."""
    title: List[str] = Field(min_length=2, max_length=2)
    subtitle: str
    definition: str
    legend: List[SceneLegendEntry]
    glossary: List[SceneGlossaryEntry]


class GuideScene(_Strict):
    id: str = Field(pattern=r"^[a-z0-9-]+$")
    layout: str = Field(pattern=r"^[a-z0-9-]+$")
    title: str = Field(min_length=1)
    note: Optional[str] = None
    fallback: SceneFallback
    sources: str = Field(pattern=r"§\d+")
    data: Dict[str, Any]
    captions: Dict[str, str]
    illustration: Optional[SceneIllustration] = None
    cameras: List[SceneCamera] = Field(min_length=1)
    parts: List[ScenePart] = Field(min_length=1)
    steps: List[SceneStep] = Field(min_length=1)

    @model_validator(mode="after")
    def _names_agree(self) -> "GuideScene":
        parts = [p.id for p in self.parts]
        cameras = [c.key for c in self.cameras]
        if len(set(parts)) != len(parts) or len(set(cameras)) != len(cameras):
            raise ValueError("part ids and camera keys must be unique")
        for step in self.steps:
            unknown = [h for h in step.highlight if h not in parts]
            if unknown:
                raise ValueError(f"step {step.title!r} highlights unknown parts {unknown}")
            if step.camera not in cameras:
                raise ValueError(f"step {step.title!r} uses unknown camera {step.camera!r}")
        return self


def scenes_in(md: Optional[str]) -> List[GuideScene]:
    """Every scene in a block's Markdown, checked. A broken one raises ValueError."""
    text = md or ""
    fences = _SCENE_FENCE.findall(text)
    if len(fences) != len(_SCENE_OPEN.findall(text)):
        raise ValueError("a ```scene fence must start its line and be closed by ``` on a line of its own")
    return [GuideScene.model_validate(json.loads(f)) for f in fences]
