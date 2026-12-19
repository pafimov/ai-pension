"""Detect structural breaks in the two published OpenAPI documents."""

import argparse
import json
import re
import subprocess
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ("contracts/openapi.json", "docs/product/plan/openapi-service.yaml")
METHODS = {"get", "put", "post", "delete", "options", "head", "patch", "trace"}


def operations(document):
    result = {}
    for path, methods in document["paths"].items():
        for method in METHODS.intersection(methods):
            operation = methods[method]
            result[f"{method.upper()} {path}"] = {
                "security": document.get("security"),
                **operation,
                "parameters": methods.get("parameters", []) + operation.get("parameters", []),
            }
    return result


def compare(old, new):
    errors = set()
    review = set()
    references = set()

    def compare_schema(before, after, label, request):
        if "$ref" in before and before["$ref"] == after.get("$ref"):
            ref = before["$ref"]
            if not ref.startswith("#/components/schemas/"):
                errors.add(f"{label}: unsupported reference {ref}")
                return
            if (request, ref) in references:
                return
            references.add((request, ref))
            name = ref.split("/")[-1]
            before = old["components"]["schemas"][name]
            after = new["components"]["schemas"].get(name, {})
        for key in ("type", "format", "const", "enum", "$ref"):
            if before.get(key) != after.get(key):
                errors.add(f"{label}: changed {key}")
        for key in (
            "pattern",
            "minLength",
            "maxLength",
            "minimum",
            "maximum",
            "exclusiveMinimum",
            "exclusiveMaximum",
            "multipleOf",
            "minProperties",
            "maxProperties",
            "uniqueItems",
            "minItems",
            "maxItems",
            "additionalProperties",
        ):
            if before.get(key) != after.get(key):
                review.add(f"{label}: changed {key}")
        old_required = set(before.get("required", []))
        new_required = set(after.get("required", []))
        if request:
            for field in new_required - old_required:
                errors.add(f"{label}: new required field {field}")
        else:
            for field in old_required - new_required:
                errors.add(f"{label}: no longer guarantees field {field}")
        for field, schema in before.get("properties", {}).items():
            if field not in after.get("properties", {}):
                errors.add(f"{label}: removed field {field}")
            else:
                compare_schema(schema, after["properties"][field], f"{label}.{field}", request)
        if "items" in before:
            compare_schema(before["items"], after.get("items", {}), label + "[]", request)
        for key in ("anyOf", "oneOf", "allOf"):
            left, right = before.get(key, []), after.get(key, [])
            if len(left) != len(right):
                errors.add(f"{label}: changed {key}")
            else:
                for a, b in zip(left, right, strict=True):
                    compare_schema(a, b, label, request)

    def compare_content(before, after, label, request=False):
        if before.get("$ref") != after.get("$ref"):
            errors.add(f"{label}: changed reference")
        for mime, description in before.get("content", {}).items():
            if "/" not in mime:  # Older service documents placed examples beside media types.
                continue
            if mime not in after.get("content", {}):
                errors.add(f"{label}: removed {mime}")
            else:
                compare_schema(
                    description["schema"], after["content"][mime]["schema"], label, request
                )

    for section in ("schemas", "responses", "securitySchemes"):
        before = old.get("components", {}).get(section, {})
        after = new.get("components", {}).get(section, {})
        for name in before.keys() - after.keys():
            errors.add(f"removed {section}/{name}")
        for name in before.keys() & after.keys():
            if section == "responses":
                compare_content(before[name], after[name], name)
            if section == "securitySchemes":
                for key in ("type", "name", "in", "scheme"):
                    if before[name].get(key) != after[name].get(key):
                        errors.add(f"{name}: changed security scheme {key}")

    current = operations(new)
    for label, before in operations(old).items():
        if label not in current:
            errors.add(f"removed operation {label}")
            continue
        references.clear()
        after = current[label]
        for key in ("operationId", "security"):
            if before.get(key) != after.get(key):
                errors.add(f"{label}: changed {key}")
        left, right = (
            {(p["in"], p["name"]): p for p in op.get("parameters", [])} for op in (before, after)
        )
        for key in left.keys() - right.keys():
            errors.add(f"{label}: removed parameter {key}")
        for key, parameter in right.items():
            if parameter.get("required") and not left.get(key, {}).get("required"):
                errors.add(f"{label}: new required parameter {key}")
            if key in left:
                compare_schema(left[key]["schema"], parameter["schema"], f"{label} {key}", True)
        body, updated = before.get("requestBody", {}), after.get("requestBody", {})
        if updated.get("required") and not body.get("required"):
            errors.add(f"{label}: request body now required")
        compare_content(body, updated, f"{label} request", True)
        for status, response in before["responses"].items():
            if status not in after["responses"]:
                errors.add(f"{label}: removed response {status}")
            else:
                compare_content(response, after["responses"][status], f"{label} {status}")

    return sorted(errors), sorted(review)


def main(base):
    if not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", base):
        raise SystemExit("BASE_SHA must be a full Git commit ID")
    failed = False
    for name in CONTRACTS:
        load = json.loads if name.endswith(".json") else yaml.safe_load
        previous = subprocess.check_output(["git", "show", f"{base}:{name}"], cwd=ROOT)
        errors, review = compare(load(previous), load((ROOT / name).read_bytes()))
        print(f"{name} vs {base}")
        for message in review:
            print(f"Review constraints: {message}")
        for message in errors:
            print(f"Incompatible API: {message}")
            failed = True
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    main(parser.parse_args().base)
