from django.urls import path
from .serializers import SPEC
from .views import Endpoint

# The contract contains only literal segments and numeric {id} parameters.
urlpatterns = [
    path(
        route.lstrip("/").replace("{id}", "<int:pk>"),
        Endpoint.as_view(routes={m: v["operationId"] for m, v in methods.items()}),
    )
    for route, methods in SPEC["paths"].items()
]
