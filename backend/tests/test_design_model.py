from backend.app.services.design_model import DesignModel, normalise, diff_models, traceability_gaps
from backend.app.services.renderers import render_all, render_sql
from backend.tests.sample_models import FOOD_DELIVERY


def _model():
    m, warnings = normalise(DesignModel.model_validate(FOOD_DELIVERY))
    return m, warnings


def test_normalise_repairs_names_keys_and_refs():
    m, warnings = _model()
    names = [e.name for e in m.entities]
    assert names == ["User", "OrderItem", "Order", "Restaurant", "Dish", "Tag"]
    user = m.entities[0]
    assert user.fields[0].name == "id" and user.fields[0].primary_key       # PK invented
    assert {f.name for f in user.fields} >= {"email_address", "created_at"}
    assert next(f for f in user.fields if f.name == "created_at").type == "datetime"
    order = next(e for e in m.entities if e.name == "Order")
    assert any(f.name == "user_id" and f.references == "User" for f in order.fields)  # FK derived
    assert next(f for f in order.fields if f.name == "total").type == "decimal"
    item = next(e for e in m.entities if e.name == "OrderItem")
    assert next(f for f in item.fields if f.name == "order_id").type == "bigint"
    # FK field without relationship gets an edge; unknown entity dropped
    rels = {(r.from_entity, r.to_entity) for r in m.relationships}
    assert ("Restaurant", "Dish") in rels
    assert not any("Ghost" in r for pair in rels for r in pair)
    assert any("Ghost" in w for w in warnings)
    # bad cross-references removed, duplicate actor dropped
    assert len(m.actors) == 3
    assert m.functional_requirements[1].actor_ids == ["A1"]
    assert m.use_cases[0].requirement_ids == ["FR-01"]


def test_sql_has_join_table_and_fks():
    m, _ = _model()
    sql = render_sql(m)
    assert "CREATE TABLE dish_tag (" in sql
    assert 'CREATE TABLE "user" (' in sql and 'CREATE TABLE "order" (' in sql  # reserved words quoted
    assert 'FOREIGN KEY (order_id) REFERENCES "order" (id)' in sql
    assert "id UUID" in sql and "id BIGSERIAL" in sql
    assert sql.count("CREATE TABLE") == 7


def test_render_all_shapes():
    m, _ = _model()
    gaps = traceability_gaps(m)
    out = render_all(m, gaps)
    assert out["erd_mermaid"].startswith("erDiagram")
    assert out["class_diagram_mermaid"].startswith("classDiagram")
    assert out["use_case_diagram_mermaid"].startswith("flowchart LR")
    assert "#quot;coupon#quot;" in out["use_case_diagram_mermaid"]
    srs = out["srs"]
    assert srs["functional_requirements"][0]["acceptance_criteria"] == ["Order saved", "Payment initiated"]
    assert any("FR-02" in g for g in srs["consistency_warnings"])


def test_diff_models():
    m, _ = _model()
    m2 = m.model_copy(deep=True)
    m2.entities = [e for e in m2.entities if e.name != "Tag"]
    m2.entities[0].fields = m2.entities[0].fields[:1]
    changes = diff_models(m, m2)
    assert "Removed entity Tag" in changes
    assert "Removed field User.email_address" in changes


def _hld_model():
    from backend.tests.sample_models import FOOD_DELIVERY_HLD
    m, warnings = normalise(DesignModel.model_validate({**FOOD_DELIVERY, **FOOD_DELIVERY_HLD}))
    return m, warnings


def test_architecture_normalised():
    m, warnings = _hld_model()
    kinds = {c.id: c.kind for c in m.components}
    assert kinds == {"web": "client", "lb": "load_balancer", "ordersvc": "service", "events": "queue",
                     "notifier": "worker", "db": "database", "cache": "cache", "stripe": "external",
                     "lonely": "search"}
    db = next(c for c in m.components if c.id == "db")
    assert db.entities == ["Order", "User"]
    pairs = [(c.from_id, c.to_id) for c in m.connections]
    assert ("lb", "ordersvc") in pairs           # resolved by name
    assert ("ordersvc", "events") in pairs       # resolved by sanitized id
    assert len(pairs) == len(set(pairs)) == 7    # unknown and duplicate dropped
    assert m.scaling_decisions[0].component_ids == ["cache"]
    gaps = traceability_gaps(m)
    assert any("Search is not connected" in g for g in gaps)


def test_architecture_render():
    m, _ = _hld_model()
    out = render_all(m, traceability_gaps(m))
    arch = out["architecture_mermaid"]
    assert arch.startswith("flowchart TB")
    assert 'n_events[/"Order Events"/]' in arch
    assert "n_ordersvc -.->|\"OrderPlaced\"| n_events" in arch
    assert "Go #lt;fast#gt;" in arch and "#quot;DB#quot;" in arch and "<fast>" not in arch
    assert "class n_db,n_cache,n_lonely data" in arch

    assert out["srs"]["architecture"]["components"][1]["kind"] == "load balancer"


def test_old_model_without_hld_still_renders():
    m, _ = _model()
    out = render_all(m, traceability_gaps(m))
    assert out["architecture_mermaid"] == ""
    assert "api_spec" not in out
    assert out["srs"]["architecture"] is None


def test_loose_llm_shapes_are_accepted():
    m = DesignModel.model_validate({
        "title": "T",
        "capacity": {"Daily users": 50000, "Peak RPS": {"value": "~500", "reasoning": "10x"}},
        "scaling_decisions": ["Hot reads: cache in Redis", {"bottleneck": "Writes", "solution": "Queue"}],
        "connections": [{"from": "a", "to": "b", "async": True}],
        "assumptions": "one string",
    })
    assert m.capacity[0].metric == "Daily users" and m.capacity[0].value == "50000"
    assert m.capacity[1].reasoning == "10x"
    assert m.scaling_decisions[0].concern == "Hot reads" and m.scaling_decisions[0].strategy == "cache in Redis"
    assert m.scaling_decisions[1].strategy == "Queue"
    assert m.connections[0].from_id == "a" and m.connections[0].asynchronous
    assert m.assumptions == ["one string"]
