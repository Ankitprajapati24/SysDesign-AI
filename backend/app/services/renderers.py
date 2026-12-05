"""Render artifacts from a DesignModel.

Everything here is deterministic: the same model always gives the same
output, and identifiers/labels are escaped so the Mermaid always parses.
"""
from typing import Dict, List

from backend.app.services.design_model import DesignModel, Entity, to_snake

_SQL_TYPES = {
    "string": "VARCHAR(255)", "text": "TEXT", "int": "INTEGER", "bigint": "BIGINT",
    "decimal": "NUMERIC(12, 2)", "float": "DOUBLE PRECISION", "bool": "BOOLEAN",
    "date": "DATE", "datetime": "TIMESTAMP", "uuid": "UUID", "json": "JSONB",
    "enum": "VARCHAR(50)",
}
# Mermaid ERD/class attribute types must be a single word.
_DIAGRAM_TYPES = {"decimal": "decimal", "datetime": "datetime", "json": "json"}

_ER_CARDINALITY = {
    "one_to_one": "||--||",
    "one_to_many": "||--o{",
    "many_to_many": "}o--o{",
}
_CLASS_MULTIPLICITY = {
    "one_to_one": ('"1"', '"1"'),
    "one_to_many": ('"1"', '"*"'),
    "many_to_many": ('"*"', '"*"'),
}


def _label(text: str) -> str:
    """Text safe inside a double-quoted Mermaid label."""
    return (text or "").replace('"', "#quot;").replace("\n", " ").strip() or " "


def _plain(text: str) -> str:
    """Unquoted relationship label: keep it to simple words."""
    out = "".join(c if c.isalnum() or c in " _-" else " " for c in (text or ""))
    return " ".join(out.split()) or "has"


# ── SRS ─────────────────────────────────────────────────────────────────────

def _user_story(r, actor_names) -> str:
    who = next((actor_names[x] for x in r.actor_ids if x in actor_names), "user")
    want = r.title[:1].lower() + r.title[1:] if r.title else "use the system"
    story = f"As a {who}, I want to {want}"
    return story + (f", so that {r.benefit.rstrip('.')}." if r.benefit else ".")


def render_srs(m: DesignModel, gaps: List[str], standard: str = "ieee29148") -> Dict:
    """Same shape the frontend SRSView already understands, plus extras.
    `standard` decides the document's section layout (ieee29148, ieee830, agile)."""
    actor_names = {a.id: a.name for a in m.actors}
    return {
        "standard": standard,
        "project_title": m.title,
        "purpose": m.purpose,
        "scope": m.scope,
        "user_classes": [f"{a.name}: {a.description}" if a.description else a.name for a in m.actors],
        "functional_requirements": [
            {
                "id": r.id,
                "title": r.title,
                "description": r.description,
                "priority": r.priority,
                "acceptance_criteria": r.acceptance_criteria,
                "actors": [actor_names[x] for x in r.actor_ids if x in actor_names],
                **({"user_story": _user_story(r, actor_names)} if standard == "agile" else {}),
            }
            for r in m.functional_requirements
        ],
        "non_functional_requirements": [
            {
                "id": r.id,
                "type": r.category,
                "description": r.description + (f" (Target: {r.metric})" if r.metric else ""),
            }
            for r in m.non_functional_requirements
        ],
        "constraints": m.constraints,
        "assumptions": m.assumptions,
        "traceability": [
            {
                "use_case": uc.name,
                "requirements": uc.requirement_ids,
                "actors": [actor_names[x] for x in uc.actor_ids if x in actor_names],
            }
            for uc in m.use_cases
        ],
        "consistency_warnings": gaps,
        "architecture": _srs_architecture(m) if m.components else None,
    }


def _srs_architecture(m: DesignModel) -> Dict:
    names = {c.id: c.name for c in m.components}
    return {
        "components": [
            {"name": c.name, "kind": c.kind.replace("_", " "), "technology": c.technology,
             "responsibility": c.responsibility, "scaling": c.scaling}
            for c in m.components
        ],
        "capacity": [c.model_dump() for c in m.capacity],
        "scaling_decisions": [
            {"concern": d.concern, "strategy": d.strategy,
             "components": [names[x] for x in d.component_ids if x in names]}
            for d in m.scaling_decisions
        ],
    }


# ── ERD ─────────────────────────────────────────────────────────────────────

def render_erd(m: DesignModel) -> str:
    lines = ["erDiagram"]
    for e in m.entities:
        lines.append(f"    {e.name} {{")
        for f in e.fields:
            keys = []
            if f.primary_key:
                keys.append("PK")
            if f.references:
                keys.append("FK")
            if f.unique and not f.primary_key:
                keys.append("UK")
            key_str = (" " + ", ".join(keys)) if keys else ""
            lines.append(f"        {_DIAGRAM_TYPES.get(f.type, f.type)} {f.name}{key_str}")
        lines.append("    }")
    for r in m.relationships:
        lines.append(
            f'    {r.from_entity} {_ER_CARDINALITY[r.cardinality]} {r.to_entity} : "{_label(r.label)}"'
        )
    return "\n".join(lines)


# ── SQL (PostgreSQL) ────────────────────────────────────────────────────────

# PostgreSQL reserved words that LLM designs commonly use as table/column
# names ("user", "order", "group"...). They must be double-quoted.
_PG_RESERVED = {
    "all", "analyse", "analyze", "and", "any", "array", "as", "asc", "both", "case",
    "cast", "check", "collate", "column", "constraint", "create", "current_date",
    "current_role", "current_time", "current_timestamp", "current_user", "default",
    "deferrable", "desc", "distinct", "do", "else", "end", "except", "false", "fetch",
    "for", "foreign", "from", "grant", "group", "having", "in", "initially", "intersect",
    "into", "lateral", "leading", "limit", "localtime", "localtimestamp", "not", "null",
    "offset", "on", "only", "or", "order", "placing", "primary", "references", "returning",
    "select", "session_user", "some", "symmetric", "table", "then", "to", "trailing",
    "true", "union", "unique", "user", "using", "variadic", "when", "where", "window", "with",
}


def _q(identifier: str) -> str:
    return f'"{identifier}"' if identifier in _PG_RESERVED else identifier


def _table(entity_name: str) -> str:
    return _q(to_snake(entity_name))


def render_sql(m: DesignModel) -> str:
    by_name = {e.name: e for e in m.entities}
    out = ["-- Generated from the ArcFlow design model (PostgreSQL)", ""]
    fks = []  # (raw table name, raw column name, target entity)

    for e in m.entities:
        cols = []
        pk = next(f for f in e.fields if f.primary_key)
        for f in e.fields:
            col_type = _SQL_TYPES[f.type]
            if f.primary_key and f.type in ("int", "bigint"):
                col_type = "BIGSERIAL" if f.type == "bigint" else "SERIAL"
            parts = [f"    {_q(f.name)} {col_type}"]
            if f.primary_key:
                parts.append("PRIMARY KEY")
            elif not f.nullable:
                parts.append("NOT NULL")
            if f.unique and not f.primary_key:
                parts.append("UNIQUE")
            cols.append(" ".join(parts))
            if f.references and f.references in by_name:
                fks.append((to_snake(e.name), f.name, f.references))
        if e.description:
            out.append(f"-- {e.description}")
        out.append(f"CREATE TABLE {_table(e.name)} (")
        out.append(",\n".join(cols))
        out.append(");")
        out.append("")

    # Many-to-many relationships become join tables.
    for r in m.relationships:
        if r.cardinality != "many_to_many":
            continue
        a, b = by_name[r.from_entity], by_name[r.to_entity]
        ta, tb = to_snake(a.name), to_snake(b.name)
        ca = f"{ta}_id"
        cb = f"{tb}_id" if ta != tb else f"related_{tb}_id"
        join = f"{ta}_{tb}"
        out.append(f"CREATE TABLE {_q(join)} (")
        out.append(f"    {ca} {_fk_sql_type(a)} NOT NULL,")
        out.append(f"    {cb} {_fk_sql_type(b)} NOT NULL,")
        out.append(f"    PRIMARY KEY ({ca}, {cb})")
        out.append(");")
        out.append("")
        fks.append((join, ca, a.name))
        fks.append((join, cb, b.name))

    # FKs last, so table order and circular references never matter.
    for table, col, target in fks:
        target_pk = next(f.name for f in by_name[target].fields if f.primary_key)
        out.append(
            f"ALTER TABLE {_q(table)} ADD CONSTRAINT fk_{table}_{col} "
            f"FOREIGN KEY ({_q(col)}) REFERENCES {_table(target)} ({_q(target_pk)});"
        )
    if fks:
        out.append("")
    for table, col, _ in fks:
        out.append(f"CREATE INDEX idx_{table}_{col} ON {_q(table)} ({_q(col)});")
    return "\n".join(out).rstrip() + "\n"


def _fk_sql_type(e: Entity) -> str:
    pk = next(f for f in e.fields if f.primary_key)
    return _SQL_TYPES[pk.type]


# ── Class diagram ───────────────────────────────────────────────────────────

def render_class_diagram(m: DesignModel) -> str:
    lines = ["classDiagram"]
    for e in m.entities:
        lines.append(f"    class {e.name} {{")
        for f in e.fields:
            lines.append(f"        +{_DIAGRAM_TYPES.get(f.type, f.type)} {f.name}")
        for op in e.operations:
            name = "".join(c for c in op.split("(")[0] if c.isalnum() or c == "_")
            if name:
                lines.append(f"        +{name}()")
        lines.append("    }")
    for r in m.relationships:
        left, right = _CLASS_MULTIPLICITY[r.cardinality]
        lines.append(f"    {r.from_entity} {left} --> {right} {r.to_entity} : {_plain(r.label)}")
    return "\n".join(lines)


# ── Use case diagram ────────────────────────────────────────────────────────

def render_use_case_diagram(m: DesignModel) -> str:
    lines = ["flowchart LR"]
    for a in m.actors:
        lines.append(f'    actor_{_node(a.id)}(("{_label(a.name)}"))')
    lines.append(f'    subgraph system["{_label(m.title)}"]')
    for uc in m.use_cases:
        lines.append(f'        uc_{_node(uc.id)}(["{_label(uc.name)}"])')
    lines.append("    end")
    for uc in m.use_cases:
        for aid in uc.actor_ids:
            lines.append(f"    actor_{_node(aid)} --- uc_{_node(uc.id)}")
    return "\n".join(lines)


def render_dfd_context(m: DesignModel) -> str:
    """DFD Level 0 (context diagram): the whole system as one process, with the
    external entities (actors and third-party services) and the data flowing
    between them. Drawn from the model, so it is always consistent and free."""
    lines = ["flowchart LR", f'    sys(("0 {_label(m.title)} System"))']
    for a in m.actors:
        names = [uc.name for uc in m.use_cases if a.id in uc.actor_ids][:3]
        inbound = ", ".join(names) if names else "requests"
        lines.append(f'    ent_{_node(a.id)}["{_label(a.name)}"]')
        lines.append(f'    ent_{_node(a.id)} -->|"{_label(inbound)}"| sys')
        lines.append(f'    sys -->|"{_label(a.name)} responses"| ent_{_node(a.id)}')
    externals = [c for c in m.components if c.kind == "external"]
    ext_ids = {c.id for c in externals}
    for c in externals:
        lines.append(f'    ext_{_node(c.id)}["{_label(c.name)}"]')
        labels = [x.label for x in m.connections if c.id in (x.from_id, x.to_id) and x.label][:2]
        flow = ", ".join(labels) if labels else "data"
        outward = any(x.to_id == c.id and x.from_id not in ext_ids for x in m.connections)
        if outward or not labels:
            lines.append(f'    sys -->|"{_label(flow)}"| ext_{_node(c.id)}')
        if any(x.from_id == c.id for x in m.connections):
            lines.append(f'    ext_{_node(c.id)} -->|"{_label(flow)} result"| sys')
    return "\n".join(lines)


def _node(raw_id: str) -> str:
    return "".join(c if c.isalnum() else "_" for c in raw_id)


# ── Architecture (HLD) diagram ──────────────────────────────────────────────

# (tier id, tier title, component kinds) top to bottom.
_TIERS = (
    ("clients", "Clients", ("client",)),
    ("edge", "Edge", ("cdn", "load_balancer", "api_gateway")),
    ("services", "Services", ("service", "worker")),
    ("messaging", "Async Messaging", ("queue",)),
    ("data", "Data", ("cache", "database", "search", "storage")),
    ("external", "External Services", ("external",)),
)
_SHAPES = {
    "client": ('(["', '"])'), "cdn": ('{{"', '"}}'), "load_balancer": ('{{"', '"}}'),
    "api_gateway": ('{{"', '"}}'), "service": ('["', '"]'), "worker": ('[["', '"]]'),
    "queue": ('[/"', '"/]'), "cache": ('[("', '")]'), "database": ('[("', '")]'),
    "search": ('[("', '")]'), "storage": ('[("', '")]'), "external": ('["', '"]'),
}
_CLASS_STYLES = {
    "client": "fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e",
    "edge": "fill:#ede9fe,stroke:#7c3aed,color:#3b0764",
    "service": "fill:#dcfce7,stroke:#16a34a,color:#14532d",
    "queue": "fill:#fef3c7,stroke:#d97706,color:#78350f",
    "data": "fill:#fee2e2,stroke:#dc2626,color:#7f1d1d",
    "external": "fill:#f1f5f9,stroke:#64748b,color:#1e293b,stroke-dasharray:4 3",
}
_KIND_CLASS = {
    "client": "client", "cdn": "edge", "load_balancer": "edge", "api_gateway": "edge",
    "service": "service", "worker": "service", "queue": "queue", "cache": "data",
    "database": "data", "search": "data", "storage": "data", "external": "external",
}


def _arch_text(text: str) -> str:
    """Text safe inside a quoted flowchart label (no HTML from the model)."""
    t = (text or "").replace("\n", " ").strip()
    for a, b in (("#", "#35;"), ('"', "#quot;"), ("<", "#lt;"), (">", "#gt;")):
        t = t.replace(a, b)
    return t


def render_architecture(m: DesignModel) -> str:
    if not m.components:
        return ""
    lines = ["flowchart TB"]
    for tier_id, title, kinds in _TIERS:
        members = [c for c in m.components if c.kind in kinds]
        if not members:
            continue
        lines.append(f'    subgraph tier_{tier_id}["{title}"]')
        lines.append("        direction LR")
        for c in members:
            open_, close = _SHAPES[c.kind]
            label = _arch_text(c.name) or "Component"
            if c.technology:
                label += f"<br/>{_arch_text(c.technology)}"
            lines.append(f"        n_{_node(c.id)}{open_}{label}{close}")
        lines.append("    end")
    for c in m.connections:
        arrow = "-.->" if c.asynchronous else "-->"
        label = _arch_text(c.label)
        edge = f'{arrow}|"{label}"|' if label else arrow
        lines.append(f"    n_{_node(c.from_id)} {edge} n_{_node(c.to_id)}")
    for cls, style in _CLASS_STYLES.items():
        lines.append(f"    classDef {cls} {style}")
    for cls in _CLASS_STYLES:
        ids = [f"n_{_node(c.id)}" for c in m.components if _KIND_CLASS[c.kind] == cls]
        if ids:
            lines.append(f"    class {','.join(ids)} {cls}")
    return "\n".join(lines)


def render_all(m: DesignModel, gaps: List[str], standard: str = "ieee29148") -> Dict:
    return {
        "srs": render_srs(m, gaps, standard),
        "dfd_level0_mermaid": render_dfd_context(m),
        "erd_mermaid": render_erd(m),
        "sql_schema": render_sql(m),
        "class_diagram_mermaid": render_class_diagram(m),
        "use_case_diagram_mermaid": render_use_case_diagram(m),
        "architecture_mermaid": render_architecture(m),
    }
