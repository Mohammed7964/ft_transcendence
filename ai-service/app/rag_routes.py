import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.protection import check_rate_limit
from app.agency_context import agency_from_token, agency_token, request_agency
from app.backend_context import BackendIdentity, identity
from app.models import ChatRequest
from app.stream_chat import stream_chat
from app import rag

logger = logging.getLogger(__name__)
router = APIRouter(prefix='/knowledge', dependencies=[Depends(check_rate_limit)])


class Document(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=50000)


@router.post('/documents')
async def add_document(document: Document, organization_id: str = Depends(request_agency)):
    try:
        return await rag.ingest(document.title, document.text, organization_id)
    except Exception as error:
        logger.warning('Document ingestion failed: %s', type(error).__name__)
        raise HTTPException(status_code=503, detail='Document ingestion unavailable.') from error


async def preview_identity(token: str = Depends(agency_token)):
    organization_id = await agency_from_token(token, purpose='preview')
    handle = identity.set(BackendIdentity(token, organization_id=organization_id))
    try:
        yield
    finally:
        identity.reset(handle)


@router.post('/preview', dependencies=[Depends(preview_identity, scope="request")])
async def preview(message: ChatRequest):
    return StreamingResponse(stream_chat(message, darija_only=True), media_type='text/event-stream',
                             headers={'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no'})
