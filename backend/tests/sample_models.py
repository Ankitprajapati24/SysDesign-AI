"""Hand-written messy models, like an LLM might produce, used by the tests."""

FOOD_DELIVERY = {
    "title": "Food Delivery \"Express\"",
    "purpose": "Order food from local restaurants.",
    "scope": "Customers, restaurants, riders.",
    "actors": [
        {"id": "A1", "name": "Customer"},
        {"id": "A2", "name": "Restaurant Owner"},
        {"id": "A3", "name": "Delivery Partner (Rider)"},
        {"id": "A1", "name": "Duplicate customer"},
    ],
    "functional_requirements": [
        {"id": "FR-01", "title": "Place order", "description": "Customer places an order.",
         "priority": "must", "acceptance_criteria": ["Order saved", "Payment initiated"], "actor_ids": ["A1"]},
        {"id": "FR-02", "title": "Track order", "description": "Live tracking (GPS).", "actor_ids": ["A1", "A9"]},
        {"id": "FR-03", "title": "Rate restaurant", "description": "1-5 stars."},
    ],
    "non_functional_requirements": [
        {"id": "NFR-01", "category": "Performance", "description": "Fast menu loads", "metric": "p95 < 300 ms"},
    ],
    "use_cases": [
        {"id": "UC-1", "name": "Place Order (with \"coupon\")", "actor_ids": ["A1"], "requirement_ids": ["FR-01", "FR-99"]},
        {"id": "UC-2", "name": "Accept delivery", "actor_ids": ["A3"], "requirement_ids": []},
    ],
    "entities": [
        {"name": "user", "fields": [{"name": "Email Address", "type": "VARCHAR(255)", "unique": True},
                                     {"name": "createdAt", "type": "timestamp"}]},
        {"name": "Order Item", "fields": [{"name": "id", "type": "uuid", "primary_key": True},
                                           {"name": "qty", "type": "integer"}]},
        {"name": "order", "fields": [{"name": "total", "type": "money"},
                                      {"name": "status", "type": "enum"}],
         "operations": ["cancel(reason)", "pay()"]},
        {"name": "Restaurant", "fields": []},
        {"name": "Dish", "fields": [{"name": "restaurant_id", "type": "bigint", "references": "Restaurant"}]},
        {"name": "Tag", "fields": [{"name": "label", "type": "string"}]},
    ],
    "relationships": [
        {"from_entity": "User", "to_entity": "Order", "cardinality": "one_to_many", "label": "places"},
        {"from_entity": "Order", "to_entity": "OrderItem", "cardinality": "one_to_many", "label": "contains"},
        {"from_entity": "Dish", "to_entity": "Tag", "cardinality": "many_to_many", "label": "tagged with"},
        {"from_entity": "Ghost", "to_entity": "Order", "cardinality": "one_to_one"},
    ],
}

# Architecture, with the kind of mistakes an LLM makes.
FOOD_DELIVERY_HLD = {
    "components": [
        {"id": "web", "name": "Customer App", "kind": "mobile", "technology": "React Native"},
        {"id": "lb", "name": "Load Balancer", "kind": "LB", "technology": "NGINX"},
        {"id": "order svc", "name": "Order Service", "kind": "microservice", "technology": "Go <fast>",
         "scaling": "stateless"},
        {"id": "events", "name": "Order Events", "kind": "Kafka"},
        {"id": "notifier", "name": "Notifier", "kind": "consumer"},
        {"id": "db", "name": "Orders \"DB\"", "kind": "PostgreSQL", "entities": ["order", "user", "Ghost"]},
        {"id": "cache", "name": "Menu Cache", "kind": "redis"},
        {"id": "stripe", "name": "Stripe", "kind": "third party"},
        {"id": "lonely", "name": "Search", "kind": "elasticsearch"},
        {"id": "web", "name": "dup"},
    ],
    "connections": [
        {"from_id": "web", "to_id": "lb", "label": "HTTPS"},
        {"from_id": "lb", "to_id": "Order Service", "label": "REST"},
        {"from_id": "order svc", "to_id": "events", "label": "OrderPlaced", "asynchronous": True},
        {"from_id": "events", "to_id": "notifier", "asynchronous": True},
        {"from_id": "ordersvc", "to_id": "db", "label": "SQL"},
        {"from_id": "ordersvc", "to_id": "cache"},
        {"from_id": "ordersvc", "to_id": "stripe", "label": "charge"},
        {"from_id": "ordersvc", "to_id": "nowhere"},
        {"from_id": "web", "to_id": "lb", "label": "dup"},
    ],
    "capacity": [{"metric": "Peak RPS", "value": "~500", "reasoning": "50k DAU x 10 req / 86400 x 10"}],
    "scaling_decisions": [{"concern": "Hot menus", "strategy": "Redis cache", "component_ids": ["cache", "x"]}],
}
