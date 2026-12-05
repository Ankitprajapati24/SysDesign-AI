"""What to generate: which documents and diagrams, which DFD levels, and
which SRS standard. Chosen by the user before generating and stored with the
project, so later chat edits keep the same selection."""
from typing import Dict, List, Literal, Tuple

from pydantic import BaseModel, field_validator, model_validator

ArtifactChoice = Literal["srs", "architecture", "erd", "sql", "class", "usecase",
                         "sequence", "flowchart", "activity", "dfd"]
ALL_CHOICES: Tuple[str, ...] = ("srs", "architecture", "erd", "sql", "class", "usecase",
                                "sequence", "flowchart", "activity", "dfd")
SrsStandard = Literal["ieee29148", "ieee830", "agile"]

# Rendered in code from the design model (no AI cost).
CODE_RENDERED: Dict[str, str] = {
    "srs": "srs",
    "architecture": "architecture_mermaid",
    "erd": "erd_mermaid",
    "sql": "sql_schema",
    "class": "class_diagram_mermaid",
    "usecase": "use_case_diagram_mermaid",
}
# Written by the AI, with the keyword each must start with.
AI_DIAGRAMS: Dict[str, Tuple[str, Tuple[str, ...]]] = {
    "sequence": ("sequence_diagram_mermaid", ("sequenceDiagram",)),
    "flowchart": ("flowchart_mermaid", ("flowchart", "graph")),
    "activity": ("activity_diagram_mermaid", ("flowchart", "graph")),
}
DFD_KEYS = {0: "dfd_level0_mermaid", 1: "dfd_mermaid", 2: "dfd_level2_mermaid"}
ALWAYS_KEPT = ("design_model", "generation_options")


class GenerationOptions(BaseModel):
    artifacts: List[ArtifactChoice] = list(ALL_CHOICES)
    dfd_levels: List[Literal[0, 1, 2]] = [0, 1]
    srs_standard: SrsStandard = "ieee29148"

    @field_validator("artifacts", "dfd_levels")
    @classmethod
    def dedupe(cls, v):
        return sorted(set(v), key=lambda x: ALL_CHOICES.index(x) if isinstance(x, str) else x)

    @model_validator(mode="after")
    def check(self):
        if not self.artifacts:
            raise ValueError("Choose at least one document or diagram to generate")
        if "dfd" in self.artifacts and not self.dfd_levels:
            raise ValueError("Choose at least one DFD level")
        return self

    def ai_diagrams(self) -> Dict[str, Tuple[str, ...]]:
        """artifact key -> allowed first keyword, for the diagrams the AI must write."""
        out = {AI_DIAGRAMS[a][0]: AI_DIAGRAMS[a][1] for a in self.artifacts if a in AI_DIAGRAMS}
        if "dfd" in self.artifacts:
            for level in (1, 2):  # level 0 is drawn in code
                if level in self.dfd_levels:
                    out[DFD_KEYS[level]] = ("flowchart", "graph")
        return out

    def kept_keys(self) -> set:
        keys = set(ALWAYS_KEPT)
        for a in self.artifacts:
            if a in CODE_RENDERED:
                keys.add(CODE_RENDERED[a])
            elif a in AI_DIAGRAMS:
                keys.add(AI_DIAGRAMS[a][0])
        if "dfd" in self.artifacts:
            keys.update(DFD_KEYS[level] for level in self.dfd_levels)
        return keys


# Projects created before options existed: everything, with the single
# (level 1) DFD they already have.
LEGACY = GenerationOptions(dfd_levels=[1])


def from_artifacts(artifacts: dict) -> GenerationOptions:
    raw = artifacts.get("generation_options")
    if isinstance(raw, dict):
        try:
            return GenerationOptions.model_validate(raw)
        except ValueError:
            pass
    return LEGACY
