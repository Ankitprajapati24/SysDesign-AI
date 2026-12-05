"""Generate options: choose documents/diagrams, DFD levels and SRS standard."""
import json
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.app.core import rate_limit
from backend.app.services import design_pipeline
from backend.app.services.design_model import DesignModel
from backend.app.services.renderers import _label, render_dfd_context
from backend.main import app
from backend.tests.sample_models import FOOD_DELIVERY, FOOD_DELIVERY_HLD

client = TestClient(app)

DIAGRAMS = {
    "sequence_diagram_mermaid": "sequenceDiagram\n  A->>B: hi",
    "flowchart_mermaid": "flowchart TD\n  a --> b",
    "activity_diagram_mermaid": "flowchart TD\n  a --> b",
    "dfd_mermaid": "flowchart LR\n  a --> b",
    "dfd_level2_mermaid": "flowchart LR\n  p11((\"1.1 Check\")) --> p12((\"1.2 Pay\"))",
}


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear()
    yield


@pytest.fixture
def fake_ai(monkeypatch):
    """Fake AI that answers with only the diagrams the prompt asked for, and records prompts."""
    prompts = []

    def answer(prompt):
        prompts.append(prompt)
        model = {**FOOD_DELIVERY, **FOOD_DELIVERY_HLD}
        if '"benefit"' in prompt:
            model = json.loads(json.dumps(model))
            for fr in model["functional_requirements"]:
                fr["benefit"] = "I save time"
        out = {"model": model}
        out.update({k: v for k, v in DIAGRAMS.items() if f'"{k}":' in prompt})
        return json.dumps(out)
    monkeypatch.setattr(design_pipeline, "PROVIDERS", (("Fake", answer),))
    return prompts


def _user():
    email = f"g{uuid.uuid4().hex[:8]}@example.com"
    client.post("/api/auth/register", json={"email": email, "password": "password123"})
    t = client.post("/api/auth/login", json={"email": email, "password": "password123"}).json()
    return {"Authorization": f"Bearer {t['access_token']}"}


def _generate(h, options=None):
    body = {"description": "A food delivery app"}
    if options is not None:
        body["options"] = options
    return client.post("/api/generate", json=body, headers=h)


def test_default_generates_everything_with_dfd_levels_0_and_1(fake_ai):
    r = _generate(_user())
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    for key in ("srs", "architecture_mermaid", "erd_mermaid", "sql_schema", "class_diagram_mermaid",
                "use_case_diagram_mermaid", "sequence_diagram_mermaid", "flowchart_mermaid",
                "activity_diagram_mermaid", "dfd_level0_mermaid", "dfd_mermaid"):
        assert key in data, key
    assert "dfd_level2_mermaid" not in data
    assert data["srs"]["standard"] == "ieee29148"
    assert data["generation_options"]["dfd_levels"] == [0, 1]


def test_only_chosen_artifacts_and_only_chosen_ai_diagrams(fake_ai):
    r = _generate(_user(), {"artifacts": ["srs", "dfd"], "dfd_levels": [0, 2]})
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert set(data) == {"srs", "dfd_level0_mermaid", "dfd_level2_mermaid", "design_model", "generation_options"}
    # the AI was asked only for the level-2 DFD (level 0 is drawn in code)
    schema = fake_ai[-1].split("Rules for")[0]  # the JSON structure the AI must return
    assert '"dfd_level2_mermaid":' in schema
    for key in ("sequence_diagram_mermaid", "flowchart_mermaid", "activity_diagram_mermaid", "dfd_mermaid"):
        assert f'"{key}":' not in schema


def test_saved_project_and_chat_edit_keep_the_selection(fake_ai):
    h = _user()
    pid = _generate(h, {"artifacts": ["srs", "erd", "sequence"]}).json()["Project ID"]
    r = client.post(f"/api/projects/{pid}/edit", json={"instruction": "add a wallet"}, headers=h)
    assert r.status_code == 200, r.text
    assert set(r.json()["data"]) == {"srs", "erd_mermaid", "sequence_diagram_mermaid", "design_model", "generation_options"}
    assert '"flowchart_mermaid":' not in fake_ai[-1]
    types = {a["artifact_type"] for a in client.get(f"/api/projects/{pid}", headers=h).json()["artifacts"]}
    assert "generation_options" in types and "flowchart_mermaid" not in types


def test_agile_standard_writes_user_stories(fake_ai):
    r = _generate(_user(), {"artifacts": ["srs"], "srs_standard": "agile"})
    srs = r.json()["data"]["srs"]
    assert srs["standard"] == "agile"
    story = srs["functional_requirements"][0]["user_story"]
    assert story.startswith("As a ") and "I want to" in story and story.endswith("so that I save time.")


def test_ieee830_standard_is_recorded(fake_ai):
    r = _generate(_user(), {"artifacts": ["srs"], "srs_standard": "ieee830"})
    srs = r.json()["data"]["srs"]
    assert srs["standard"] == "ieee830" and "user_story" not in srs["functional_requirements"][0]


@pytest.mark.parametrize("options", [
    {"artifacts": []},
    {"artifacts": ["dfd"], "dfd_levels": []},
    {"artifacts": ["srs"], "srs_standard": "iso9000"},
    {"artifacts": ["pdf"]},
])
def test_invalid_options_are_rejected_before_any_ai_call(fake_ai, options):
    assert _generate(_user(), options).status_code == 422
    assert fake_ai == []


def test_context_diagram_is_drawn_from_the_model():
    m = DesignModel.model_validate({**FOOD_DELIVERY, **FOOD_DELIVERY_HLD})
    code = render_dfd_context(m)
    assert code.startswith("flowchart LR") and f'(("0 {_label(m.title)} System"))' in code
    for actor in m.actors:
        assert actor.name in code
    for c in m.components:
        if c.kind == "external":
            assert c.name in code


def test_spaced_shape_brackets_are_tidied():
    from backend.app.services.design_pipeline import tidy_mermaid
    raw = 'flowchart LR\n  p1(( "1.0 Do" )) -->|"rows ( x )"| d1[( "D1 Books" )]'
    assert tidy_mermaid(raw) == 'flowchart LR\n  p1(("1.0 Do")) -->|"rows ( x )"| d1[("D1 Books")]'
    assert tidy_mermaid('sequenceDiagram\n  A->>B: x( "y" )') == 'sequenceDiagram\n  A->>B: x( "y" )'
