from functools import wraps
from importlib.resources import files

from django.core.exceptions import PermissionDenied
from django.http import FileResponse, Http404, HttpResponseRedirect
from django.shortcuts import render
from django.views.decorators.http import require_safe
from ninja.openapi.docs import Swagger

SWAGGER_ASSETS = {
    "favicon.png",
    "favicon.svg",
    "swagger-ui-bundle.js",
    "swagger-ui-init.js",
    "swagger-ui.css",
}


class StaffSwagger(Swagger):
    template = "pension/swagger.html"


def staff_only(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if request.user.is_active and request.user.is_staff:
            return view(request, *args, **kwargs)
        if request.resolver_match and request.resolver_match.url_name == "openapi-view":
            if not request.user.is_authenticated:
                return HttpResponseRedirect("/profile?from=swagger")
            return render(request, "pension/swagger_denied.html", status=403)
        raise PermissionDenied("Документация API доступна сотрудникам после входа.")

    return require_safe(wrapped)


@staff_only
def asset(request, filename):
    if filename not in SWAGGER_ASSETS:
        raise Http404
    resource = files("ninja").joinpath("static", "ninja", filename)
    return FileResponse(resource.open("rb"), filename=filename)
