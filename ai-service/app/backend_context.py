"""Request-local backend credentials and CRM identity supplied by a trusted gateway."""
from contextvars import ContextVar
from dataclasses import dataclass
import os

from app.models import CustomerContext


@dataclass(frozen=True)
class BackendIdentity:
    token: str
    customer: CustomerContext | None = None


identity: ContextVar[BackendIdentity | None] = ContextVar('backend_identity', default=None)


def backend_headers():
    current = identity.get()
    token = current.token if current else os.getenv('AI_SERVICE_TOKEN')
    organization = ((current.customer.organization_id if current.customer else None)
                    if current else os.getenv('AI_ORGANIZATION_ID'))
    headers = {'Authorization': f'Bearer {token}'} if token else {}
    if organization:
        headers['X-Organization-Id'] = organization
    return headers
