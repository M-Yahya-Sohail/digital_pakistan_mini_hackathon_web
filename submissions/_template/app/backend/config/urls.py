from django.conf import settings
from django.contrib.auth.views import LoginView, LogoutView
from django.urls import path, include, re_path
from django.http import FileResponse, HttpResponse
from django.views.decorators.http import require_safe
from django.views.decorators.cache import never_cache
from market import views
from market.api.views import error


@never_cache
@require_safe
def react(request):
    entry = settings.REACT / "index.html"
    if not entry.is_file():
        return HttpResponse(
            "Build frontend with npm run build, or run npm run live from frontend.",
            status=503,
        )
    return FileResponse(entry.open("rb"), content_type="text/html")


urlpatterns = [
    path("api/", include("market.api.urls")),
    re_path(r"^api(?:/.*)?$", lambda request: error("MISSING")),
]
if settings.DEMO:
    urlpatterns += [
        path("legacy/login/", LoginView.as_view()),
        path("legacy/logout/", LogoutView.as_view()),
        path("legacy/", views.dashboard),
        path("legacy/orders/<int:pk>/pledges/", views.pledge),
    ]
urlpatterns += [re_path(r"^(?!assets/|static/|legacy/).*$", react)]
