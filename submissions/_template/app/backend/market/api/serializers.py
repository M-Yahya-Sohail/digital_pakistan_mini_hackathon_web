"""Use the shared OpenAPI constraints instead of maintaining a second field list."""

import re
from uuid import UUID
import yaml
from django.conf import settings
from django.utils.dateparse import parse_datetime
from django.utils.timezone import is_aware
from rest_framework.serializers import Serializer
from market.services.core import require, MAX

SPEC = yaml.safe_load(
    (settings.BASE_DIR.parent / "contracts/openapi.yaml").read_text(encoding="utf-8")
)
SCHEMAS = SPEC["components"]["schemas"]
OPERATIONS = {
    v["operationId"]: v for methods in SPEC["paths"].values() for v in methods.values()
}


def field(v, schema, query, name):
    msg = f'Check {name.replace("_"," ")}.'

    def check(test):
        require(test, "INVALID", msg)

    if v is None and schema.get("nullable"):
        return None
    kind = schema["type"]
    if kind == "integer":
        if query:
            check(re.fullmatch("[0-9]{1,16}", v))
            v = int(v)
        check(
            type(v) is int
            and schema.get("minimum", 0) <= v <= schema.get("maximum", MAX)
        )
    elif kind == "boolean":
        if query:
            check(v in ("true", "false"))
            v = v == "true"
        check(type(v) is bool)
    elif kind == "string":
        check(isinstance(v, str) and "\0" not in v)
        try:
            v.encode("utf-8")
        except UnicodeError:
            check(False)
        if name != "password":
            v = v.strip()
        check(schema.get("minLength", 1) <= len(v) <= schema.get("maxLength", 512))
        if schema.get("format") == "uuid":
            try:
                parsed = UUID(v)
                check(str(parsed) == v.lower())
                return str(parsed)
            except ValueError:
                check(False)
        if schema.get("format") == "date-time":
            try:
                dt = parse_datetime(v)
                check(dt and is_aware(dt))
                return dt
            except (ValueError, OverflowError):
                check(False)
    else:
        check(False)
    if "enum" in schema:
        check(v in schema["enum"])
    return v


class CommandSerializer(Serializer):
    def to_internal_value(self, data):
        spec = OPERATIONS[self.context["op"]]
        query = self.context["query"]
        if query:
            params = [x for x in spec.get("parameters", []) if x["in"] == "query"]
            fields = {x["name"]: x["schema"] for x in params}
            required = {x["name"] for x in params if x.get("required")}
            require(all(len(data.getlist(k)) == 1 for k in data), "INVALID")
        elif "requestBody" in spec:
            name = spec["requestBody"]["content"]["application/json"]["schema"][
                "$ref"
            ].split("/")[-1]
            fields = SCHEMAS[name]["properties"]
            required = set(SCHEMAS[name]["required"])
        else:
            fields = {}
            required = set()
        require(
            isinstance(data, dict) and required <= set(data) <= set(fields),
            "INVALID",
            "Missing or unexpected fields.",
        )
        return {k: field(v, fields[k], query, k) for k, v in data.items()}
