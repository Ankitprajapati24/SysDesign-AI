"""The single source of truth for a project's design.

The LLM produces (or edits) a DesignModel. Every structural artifact (SRS,
ERD, SQL, class diagram, use-case diagram) is rendered from it in code, so
the artifacts always agree with each other and never contain Mermaid syntax
errors.
"""
import re
from typing import List, Literal, Optional

from pydantic import AliasChoices, BaseModel, Field, field_validator, model_validator

FieldType = Literal[
    "string", "text", "int", "bigint", "decimal", "float", "bool",
    "date", "datetime", "uuid", "json", "enum",
]
Cardinality = Literal["one_to_one", "one_to_many", "many_to_many"]
Priority = Literal["must", "should", "could"]
ComponentKind = Literal[
    "client", "cdn", "load_balancer", "api_gateway", "service", "worker",
    "cache", "queue", "database", "storage", "search", "external",
]

_KIND_ALIASES = {
    "frontend": "client", "web": "client", "mobile": "client", "app": "client", "browser": "client",
    "lb": "load_balancer", "loadbalancer": "load_balancer", "gateway": "api_gateway",
    "api": "service", "microservice": "service", "backend": "service", "server": "service",
    "job": "worker", "consumer": "worker", "cron": "worker", "scheduler": "worker",
    "redis": "cache", "memcached": "cache",
    "message_queue": "queue", "mq": "queue", "broker": "queue", "stream": "queue",
    "kafka": "queue", "pubsub": "queue", "event_bus": "queue",
    "db": "database", "sql": "database", "nosql": "database", "datastore": "database",
    "object_storage": "storage", "blob": "storage", "s3": "storage", "file_storage": "storage",
    "elasticsearch": "search", "search_index": "search",
    "third_party": "external", "external_service": "external", "saas": "external",
}
# Fallback: technology names the LLM sometimes puts in "kind".
_KIND_KEYWORDS = (
    ("cache", ("redis", "memcache", "cache")),
    ("queue", ("kafka", "rabbit", "sqs", "queue", "kinesis", "nats", "pub_sub", "event")),
    ("search", ("elastic", "opensearch", "solr", "algolia", "search")),
    ("database", ("sql", "postgres", "mongo", "dynamo", "cassandra", "database", "db", "aurora", "spanner")),
    ("storage", ("s3", "blob", "bucket", "storage", "gcs")),
    ("cdn", ("cloudfront", "cdn", "akamai", "fastly")),
    ("load_balancer", ("balancer", "nginx", "haproxy", "elb", "alb")),
    ("api_gateway", ("gateway",)),
    ("client", ("mobile", "browser", "frontend", "web_app", "spa")),
    ("worker", ("worker", "consumer", "cron", "job")),
    ("external", ("third", "external", "stripe", "twilio", "sendgrid", "razorpay", "paypal")),
)

_TYPE_ALIASES = {
    "str": "string", "varchar": "string", "char": "string", "email": "string",
    "integer": "int", "number": "int", "smallint": "int", "long": "bigint",
    "money": "decimal", "numeric": "decimal", "double": "float", "real": "float",
    "boolean": "bool", "timestamp": "datetime", "time": "datetime",
    "jsonb": "json", "object": "json", "array": "json",
}


def to_identifier(name: str) -> str:
    """'Order Item' / 'order-item' -> 'OrderItem'. Always a valid identifier."""
    parts = re.findall(r"[A-Za-z0-9]+", name or "")
    ident = "".join(p[:1].upper() + p[1:] for p in parts) or "Entity"
    return ident if not ident[0].isdigit() else "E" + ident


def to_snake(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9]+", "_", name or "").strip("_")
    s = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", s).lower()
    s = re.sub(r"_+", "_", s) or "field"
    return s if not s[0].isdigit() else "f_" + s


class Actor(BaseModel):
    id: str
    name: str
    description: str = ""


class FunctionalRequirement(BaseModel):
    id: str
    title: str
    description: str
    priority: Priority = "should"
    acceptance_criteria: List[str] = []
    actor_ids: List[str] = []
    benefit: str = ""  # "so that ..." part of an Agile user story


class NonFunctionalRequirement(BaseModel):
    id: str
    category: str
    description: str
    metric: str = ""


class UseCase(BaseModel):
    id: str
    name: str
    actor_ids: List[str] = []
    requirement_ids: List[str] = []


class EntityField(BaseModel):
    name: str
    type: FieldType = "string"
    primary_key: bool = False
    references: Optional[str] = None  # entity name this field is a FK to
    nullable: bool = False
    unique: bool = False

    @field_validator("type", mode="before")
    @classmethod
    def normalise_type(cls, v):
        return _field_type(v)


def _field_type(v) -> str:
    v = str(v or "string").strip().lower()
    v = re.sub(r"\(.*\)$", "", v).strip()  # varchar(255) -> varchar
    return _TYPE_ALIASES.get(v, v if v in FieldType.__args__ else "string")


class Entity(BaseModel):
    name: str
    description: str = ""
    fields: List[EntityField] = Field(default_factory=list)
    operations: List[str] = []  # for the class diagram, e.g. "placeOrder()"


class Relationship(BaseModel):
    # "one User places many Orders": from=User, to=Order, one_to_many
    from_entity: str
    to_entity: str
    cardinality: Cardinality = "one_to_many"
    label: str = "has"


# ── Architecture (HLD) ──────────────────────────────────────────────────────

def _alias(*names):
    """LLMs often rename keys ("from" for "from_id"); accept the usual variants."""
    return Field(validation_alias=AliasChoices(*names))


def _alias_default(default, *names):
    return Field(default=default, validation_alias=AliasChoices(*names))


class ArchComponent(BaseModel):
    id: str = _alias("id", "component_id", "name")
    name: str = _alias("name", "label", "title", "id")
    kind: ComponentKind = _alias_default("service", "kind", "type", "category")
    technology: str = _alias_default("", "technology", "tech", "tech_stack")  # e.g. "PostgreSQL"
    responsibility: str = _alias_default("", "responsibility", "description", "purpose")
    scaling: str = _alias_default("", "scaling", "scaling_strategy", "scalability")
    entities: List[str] = []    # for data stores: entities stored here

    @field_validator("kind", mode="before")
    @classmethod
    def normalise_kind(cls, v):
        v = re.sub(r"[^a-z]+", "_", str(v or "service").lower()).strip("_")
        if v in ComponentKind.__args__:
            return v
        if v in _KIND_ALIASES:
            return _KIND_ALIASES[v]
        for kind, words in _KIND_KEYWORDS:
            if any(w in v for w in words):
                return kind
        return "service"


class ArchConnection(BaseModel):
    from_id: str = _alias("from_id", "from", "source", "from_component", "source_id")
    to_id: str = _alias("to_id", "to", "target", "to_component", "target_id")
    label: str = _alias_default("", "label", "protocol", "description")
    asynchronous: bool = _alias_default(False, "asynchronous", "async", "is_async")


class CapacityEstimate(BaseModel):
    metric: str = _alias("metric", "name", "estimate")              # "Peak write RPS"
    value: str = _alias("value", "estimate_value", "amount")       # "~1,200 req/s"
    reasoning: str = _alias_default("", "reasoning", "calculation", "explanation", "assumption")

    @field_validator("value", mode="before")
    @classmethod
    def as_text(cls, v):
        return str(v)


class ScalingDecision(BaseModel):
    concern: str = _alias("concern", "bottleneck", "problem", "issue", "challenge")
    strategy: str = _alias("strategy", "solution", "decision", "mitigation", "approach")
    component_ids: List[str] = _alias_default([], "component_ids", "components")


def _decision_from_text(text: str) -> dict:
    """"Hot reads: cache in Redis" -> concern / strategy."""
    for sep in (" -> ", ": ", " - "):
        if sep in text:
            concern, strategy = text.split(sep, 1)
            return {"concern": concern.strip(), "strategy": strategy.strip()}
    return {"concern": text.strip(), "strategy": text.strip()}


class DesignModel(BaseModel):
    title: str
    purpose: str = ""
    scope: str = ""
    actors: List[Actor] = []
    functional_requirements: List[FunctionalRequirement] = []
    non_functional_requirements: List[NonFunctionalRequirement] = []
    constraints: List[str] = []
    assumptions: List[str] = []
    use_cases: List[UseCase] = []
    entities: List[Entity] = []
    relationships: List[Relationship] = []
    # Optional so projects saved before these existed still load.
    components: List[ArchComponent] = []
    connections: List[ArchConnection] = []
    capacity: List[CapacityEstimate] = []
    scaling_decisions: List[ScalingDecision] = []

    @model_validator(mode="before")
    @classmethod
    def coerce_loose_shapes(cls, data):
        """Accept the shapes LLMs commonly return instead of lists of objects."""
        if not isinstance(data, dict):
            return data
        data = dict(data)
        cap = data.get("capacity")
        if isinstance(cap, dict):  # {"Peak RPS": "~500"} or {"Peak RPS": {"value": ..}}
            data["capacity"] = [
                {"metric": k, **v} if isinstance(v, dict) else {"metric": k, "value": v}
                for k, v in cap.items()
            ]
        sd = data.get("scaling_decisions")
        if isinstance(sd, dict):
            sd = [{"concern": k, "strategy": v} for k, v in sd.items()]
        if isinstance(sd, list):
            data["scaling_decisions"] = [_decision_from_text(x) if isinstance(x, str) else x for x in sd]
        for key in ("constraints", "assumptions"):
            if isinstance(data.get(key), str):
                data[key] = [data[key]]
        return data


def normalise(model: DesignModel) -> tuple[DesignModel, List[str]]:
    """Repair the model so it is internally consistent.

    Returns the repaired model and a list of human-readable warnings for
    anything that had to be dropped or invented. Never raises.
    """
    warnings: List[str] = []
    m = model.model_copy(deep=True)

    # Entities: unique identifier names, unique snake_case fields, one PK.
    seen = {}
    entities = []
    for e in m.entities:
        e.name = to_identifier(e.name)
        if e.name in seen:
            warnings.append(f"Merged duplicate entity {e.name}")
            continue
        fields, names = [], set()
        for f in e.fields:
            f.name = to_snake(f.name)
            if f.name in names:
                continue
            names.add(f.name)
            fields.append(f)
        pks = [f for f in fields if f.primary_key]
        for extra in pks[1:]:
            extra.primary_key = False  # keep FKs to this entity valid
            warnings.append(f"{e.name}: kept {pks[0].name} as the only primary key")
        if not pks:
            if "id" in names:
                next(f for f in fields if f.name == "id").primary_key = True
            else:
                fields.insert(0, EntityField(name="id", type="bigint", primary_key=True))
        e.fields = fields
        seen[e.name] = e
        entities.append(e)
    m.entities = entities

    def resolve(name: Optional[str]) -> Optional[str]:
        if not name:
            return None
        ident = to_identifier(name)
        return ident if ident in seen else None

    # Field-level foreign keys must point at a real entity.
    for e in m.entities:
        for f in e.fields:
            if f.references is not None:
                target = resolve(f.references)
                if target is None:
                    warnings.append(f"{e.name}.{f.name} referenced unknown entity {f.references}")
                f.references = target

    # Relationships: both ends must exist; derive missing FK columns.
    rels = []
    for r in m.relationships:
        a, b = resolve(r.from_entity), resolve(r.to_entity)
        if not a or not b:
            warnings.append(f"Dropped relationship {r.from_entity} -> {r.to_entity} (unknown entity)")
            continue
        r.from_entity, r.to_entity = a, b
        rels.append(r)
        if r.cardinality in ("one_to_many", "one_to_one") and a != b:
            child = seen[b]
            if not any(f.references == a for f in child.fields):
                col = to_snake(a) + "_id"
                if any(f.name == col for f in child.fields):
                    next(f for f in child.fields if f.name == col).references = a
                else:
                    child.fields.append(EntityField(
                        name=col, type=_pk_type(seen[a]), references=a,
                        unique=r.cardinality == "one_to_one",
                    ))
    m.relationships = rels

    # A FK field without a matching relationship still deserves an edge.
    linked = {(r.from_entity, r.to_entity) for r in m.relationships}
    for e in m.entities:
        for f in e.fields:
            if f.references and (f.references, e.name) not in linked and f.references != e.name:
                m.relationships.append(Relationship(
                    from_entity=f.references, to_entity=e.name,
                    cardinality="one_to_one" if f.unique else "one_to_many",
                ))
                linked.add((f.references, e.name))

    # Actors / requirements / use cases: unique ids, valid cross-references.
    m.actors = _dedupe(m.actors, "actor", warnings)
    m.functional_requirements = _dedupe(m.functional_requirements, "requirement", warnings)
    m.non_functional_requirements = _dedupe(m.non_functional_requirements, "NFR", warnings)
    m.use_cases = _dedupe(m.use_cases, "use case", warnings)
    actor_ids = {a.id for a in m.actors}
    fr_ids = {r.id for r in m.functional_requirements}
    for r in m.functional_requirements:
        r.actor_ids = [x for x in r.actor_ids if x in actor_ids]
    for uc in m.use_cases:
        uc.actor_ids = [x for x in uc.actor_ids if x in actor_ids]
        uc.requirement_ids = [x for x in uc.requirement_ids if x in fr_ids]

    _normalise_architecture(m, warnings)
    return m, warnings


def _normalise_architecture(m: DesignModel, warnings: List[str]) -> None:
    m.components = _dedupe(m.components, "component", warnings)
    ids = {c.id for c in m.components}
    by_name = {c.name.strip().lower(): c.id for c in m.components}
    entity_names = {e.name for e in m.entities}

    def resolve_component(ref: str) -> Optional[str]:
        if ref in ids:
            return ref
        clean = re.sub(r"[^A-Za-z0-9_-]", "", ref or "")
        return clean if clean in ids else by_name.get((ref or "").strip().lower())

    for c in m.components:
        c.entities = [e for e in (to_identifier(x) for x in c.entities) if e in entity_names]

    conns, seen = [], set()
    for c in m.connections:
        a, b = resolve_component(c.from_id), resolve_component(c.to_id)
        if not a or not b or a == b:
            warnings.append(f"Dropped connection {c.from_id} -> {c.to_id} (unknown component)")
            continue
        if (a, b) in seen:
            continue
        seen.add((a, b))
        c.from_id, c.to_id = a, b
        conns.append(c)
    m.connections = conns

    for d in m.scaling_decisions:
        d.component_ids = [x for x in (resolve_component(i) for i in d.component_ids) if x]


def _pk_type(entity: Entity) -> str:
    pk = next((f for f in entity.fields if f.primary_key), None)
    return pk.type if pk else "bigint"


def _dedupe(items, kind, warnings):
    out, ids = [], set()
    for it in items:
        it.id = re.sub(r"[^A-Za-z0-9_-]", "", it.id) or f"{kind[:2].upper()}{len(out) + 1}"
        if it.id in ids:
            warnings.append(f"Dropped duplicate {kind} id {it.id}")
            continue
        ids.add(it.id)
        out.append(it)
    return out


def traceability_gaps(m: DesignModel) -> List[str]:
    """Consistency checks shown to the user, e.g. a requirement no use case covers."""
    gaps = []
    covered = {rid for uc in m.use_cases for rid in uc.requirement_ids}
    for r in m.functional_requirements:
        if r.id not in covered:
            gaps.append(f"{r.id} ({r.title}) is not covered by any use case")
    for a in m.actors:
        if not any(a.id in uc.actor_ids for uc in m.use_cases):
            gaps.append(f"Actor {a.name} has no use case")
    related = {r.from_entity for r in m.relationships} | {r.to_entity for r in m.relationships}
    for e in m.entities:
        if len(m.entities) > 1 and e.name not in related:
            gaps.append(f"Entity {e.name} is not related to any other entity")

    if m.components:
        connected = {c.from_id for c in m.connections} | {c.to_id for c in m.connections}
        for c in m.components:
            if len(m.components) > 1 and c.id not in connected:
                gaps.append(f"Component {c.name} is not connected to anything")
        if m.entities and not any(c.kind == "database" for c in m.components):
            gaps.append("The architecture has no database component for the data model")
    return gaps


def diff_models(old: DesignModel, new: DesignModel) -> List[str]:
    """Short human-readable summary of what changed between two versions."""
    changes = []

    def compare(label, old_items, new_items, key):
        o = {key(x): x for x in old_items}
        n = {key(x): x for x in new_items}
        for k in n.keys() - o.keys():
            changes.append(f"Added {label} {k}")
        for k in o.keys() - n.keys():
            changes.append(f"Removed {label} {k}")
        return o, n

    o, n = compare("entity", old.entities, new.entities, lambda e: e.name)
    for name in o.keys() & n.keys():
        of = {f.name for f in o[name].fields}
        nf = {f.name for f in n[name].fields}
        for f in sorted(nf - of):
            changes.append(f"Added field {name}.{f}")
        for f in sorted(of - nf):
            changes.append(f"Removed field {name}.{f}")
    compare("requirement", old.functional_requirements, new.functional_requirements,
            lambda r: f"{r.id} ({r.title})")
    compare("use case", old.use_cases, new.use_cases, lambda u: u.name)
    compare("actor", old.actors, new.actors, lambda a: a.name)
    compare("relationship", old.relationships, new.relationships,
            lambda r: f"{r.from_entity} {r.label} {r.to_entity}")
    compare("component", old.components, new.components,
            lambda c: f"{c.name}" + (f" ({c.technology})" if c.technology else ""))
    return changes
