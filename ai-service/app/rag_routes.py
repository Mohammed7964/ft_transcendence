import logging
import os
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


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=4000)


@router.post('/documents')
async def add_document(document: Document, organization_id: str = Depends(request_agency)):
    try:
        return await rag.ingest(document.title, document.text, organization_id)
    except Exception as error:
        logger.warning('Document ingestion failed: %s', type(error).__name__)
        raise HTTPException(status_code=503, detail='Document ingestion unavailable.') from error


@router.post('/ask')
async def ask(question: Question, organization_id: str = Depends(request_agency)):
    try:
        return await rag.answer(question.question, organization_id)
    except Exception as error:
        logger.warning('Knowledge lookup failed: %s', type(error).__name__)
        raise HTTPException(status_code=503, detail='Knowledge lookup unavailable.') from error

async def preview_identity(token: str = Depends(agency_token)):
    await agency_from_token(token, owner_only=True)
    handle = identity.set(BackendIdentity(token))
    try:
        yield
    finally:
        identity.reset(handle)


@router.post('/preview', dependencies=[Depends(preview_identity, scope="request")])
async def preview(message: ChatRequest):
    if message.context or message.booking_confirmation:
        raise HTTPException(422, 'The preview accepts messages and conversation history only.')
    if os.getenv('PROPERTY_SOURCE') != 'backend':
        raise HTTPException(503, 'Connect the agency property backend to use the preview.')
    return StreamingResponse(stream_chat(message, darija_only=True), media_type='text/event-stream',
                             headers={'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no'})
