"""Pagination helpers.

The project reuses DRF's default PageNumberPagination (page_size 20,
configured in settings.REST_FRAMEWORK). This module exists so views can
import a named class without duplicating the configuration.
"""
from rest_framework.pagination import PageNumberPagination


class DefaultPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100
