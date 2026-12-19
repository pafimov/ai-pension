import json
import re

import pytest
from django.contrib.auth.models import User

pytestmark = pytest.mark.django_db

DOCS = "/api/v1/docs"
SCHEMA = "/api/v1/openapi.json"
BUNDLE = "/api/v1/docs/assets/ninja/swagger-ui-bundle.js"
LOGIN = "/profile?from=swagger"


@pytest.mark.parametrize(
    ("account", "page_status"), [("guest", 302), ("regular", 403), ("inactive-staff", 302)]
)
def test_api_docs_require_active_staff(client, account, page_status):
    if account != "guest":
        client.force_login(
            User.objects.create_user(
                username=account,
                is_active=account == "regular",
                is_staff=account == "inactive-staff",
            )
        )

    page = client.get(DOCS)
    assert page.status_code == page_status
    assert page["Cache-Control"] == "no-store, private"
    if page_status == 302:
        assert page["Location"] == LOGIN
    else:
        assert f'href="{LOGIN}"' in page.content.decode()

    for path in (SCHEMA, BUNDLE):
        response = client.get(path)
        assert response.status_code == 403
        assert response["Cache-Control"] == "no-store, private"


def test_staff_swagger_shows_the_live_schema(client):
    client.force_login(User.objects.create_user(username="staff", is_staff=True))

    page = client.get(DOCS)
    assert page.status_code == 200
    assert page["Cache-Control"] == "no-store, private"
    html = page.content.decode()
    settings = json.loads(
        re.search(r'<script[^>]+id="swagger-settings">(.*?)</script>', html, re.S)[1]
    )
    assert settings["url"] == SCHEMA
    assert settings["supportedSubmitMethods"] == []
    assert settings["validatorUrl"] is None

    assets = re.findall(r'(?:src|href)="(/api/v1/docs/assets/[^\"]+)"', html)
    assert BUNDLE in assets
    for path in assets:
        asset = client.get(path)
        assert asset.status_code == 200
        assert b"".join(asset.streaming_content)
    assert client.get("/api/v1/docs/assets/ninja/unknown.js").status_code == 404

    schema = client.get(settings["url"])
    assert schema.status_code == 200
    assert schema["Cache-Control"] == "no-store, private"
    document = schema.json()
    goal = document["paths"]["/api/v1/goal"]
    assert goal["get"]["operationId"] == "getGoal"
    assert goal["put"]["operationId"] == "saveGoal"
    assert "GoalState" in document["components"]["schemas"]
    assert not any(path.startswith("/api/v1/goals") for path in document["paths"])
    for path in document["paths"].values():
        for method in {"get", "post", "put", "patch", "delete"} & path.keys():
            operation = path[method]
            assert operation["summary"]
            assert operation["description"]
            assert all(response["description"] for response in operation["responses"].values())
