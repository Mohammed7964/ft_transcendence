"""Request-local backend credentials and CRM identity supplied by a trusted gateway."""
from contextvars import ContextVar
from dataclasses import dataclass

from app.models import CustomerContext


@dataclass(frozen=True)
class BackendIdentity:
    token: str
    customer: CustomerContext | None = None
    organization_id: str | None = None


identity: ContextVar[BackendIdentity | None] = ContextVar('backend_identity', default=None)


def backend_headers():
    current = identity.get()
    if not current:
        return {}
    headers = {'Authorization': 'Bearer ' + current.token}
    if current.customer:
        headers['X-Organization-Id'] = current.customer.organization_id
    return headers
