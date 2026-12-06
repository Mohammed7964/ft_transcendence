"""Store agency knowledge in the AI's own pgvector database."""
import asyncio
import logging
import os
import uuid

import psycopg
from pgvector import Vector
from pgvector.psycopg import register_vector_async
from google import genai
from google.genai import types
from app.agency_context import context_agency

logger = logging.getLogger(__name__)


class RAGError(Exception):
    pass


def chunks(text, size=1200, overlap=200):
    """Split text into overlapping pieces so context is not cut off sharply."""
    text = text.strip()
    result = []
    start = 0
    while start < len(text):
        result.append(text[start:start + size])
        if start + size >= len(text):
            break
        start += size - overlap
    return result


def settings():
    database = os.getenv('AI_RAG_DATABASE_URL')
    api_key = os.getenv('GEMINI_API_KEY')
    if not database or not api_key:
        raise RAGError('RAG database or Gemini key is not configured.')
    return database, api_key


async def connect():
    database, _ = settings()
    conn = await psycopg.AsyncConnection.connect(database)
    # Existing knowledge volumes can predate agency isolation. Old rows remain unassigned.
    await conn.execute("ALTER TABLE ai_document_chunks ADD COLUMN IF NOT EXISTS organization_id UUID")
    await conn.execute("CREATE INDEX IF NOT EXISTS ai_chunks_organization_idx ON ai_document_chunks (organization_id)")
    await conn.commit()
    await register_vector_async(conn)
    return conn


async def embed(texts, task_type):
    _, api_key = settings()
    async with genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=30000)).aio as client:
        result = await asyncio.wait_for(client.models.embed_content(
            model='gemini-embedding-001', contents=texts,
            config=types.EmbedContentConfig(task_type=task_type, output_dimensionality=768)), timeout=60)
    vectors = [item.values for item in result.embeddings]
    if len(vectors) != len(texts) or any(len(v) != 768 for v in vectors):
        raise RAGError('Embedding response has an unexpected size.')
    return vectors


async def ingest(title, text, organization_id):
    parts = chunks(text)
    if not parts:
        raise RAGError('Document is empty.')
    vectors = await embed(parts, 'RETRIEVAL_DOCUMENT')
    document_id = str(uuid.uuid4())
    async with await connect() as conn:
        async with conn.cursor() as cur:
            for index, (content, vector) in enumerate(zip(parts, vectors)):
                await cur.execute('INSERT INTO ai_document_chunks (organization_id, document_id, title, chunk_index, content, embedding) VALUES (%s, %s, %s, %s, %s, %s)',
                                  (organization_id, document_id, title, index, content, Vector(vector)))
    return {'document_id': document_id, 'chunks': len(parts)}


async def agency_knowledge_tool():
    """Offer Gemini a search tool only when this agency has indexed passages."""
    if os.getenv('RAG_ENABLED', '').lower() != 'true':
        return None
    organization_id = await context_agency()
    if not organization_id:
        return None
    try:
        database, _ = settings()
        # Ordinary chat only needs an indexed existence check, with no embedding or schema changes.
        async with asyncio.timeout(2):
            async with await psycopg.AsyncConnection.connect(database, autocommit=True) as conn:
                cursor = await conn.execute(
                    'SELECT 1 FROM ai_document_chunks WHERE organization_id = %s LIMIT 1', (organization_id,))
                if await cursor.fetchone() is None:
                    return None
    except (RAGError, psycopg.Error, TimeoutError) as error:
        logger.warning('Agency knowledge unavailable: %s', type(error).__name__)
        return None

    async def search_agency_knowledge(question: str) -> dict:
        """Find the agency's documented answer to a policy question."""
        try:
            return {'sources': await retrieve(question, organization_id)}
        except Exception as error:
            logger.warning('Knowledge search failed: %s', type(error).__name__)
            return {'error': 'Agency knowledge is temporarily unavailable.'}

    return search_agency_knowledge


async def retrieve(question, organization_id):
    vector = (await embed([question], 'RETRIEVAL_QUERY'))[0]
    async with await connect() as conn:
        async with conn.cursor() as cur:
            await cur.execute('SELECT document_id, title, chunk_index, content, 1 - (embedding <=> %s) AS similarity FROM ai_document_chunks WHERE organization_id = %s ORDER BY embedding <=> %s LIMIT 5',
                              (Vector(vector), organization_id, Vector(vector)))
            rows = await cur.fetchall()
    return [{'document_id': str(row[0]), 'title': row[1], 'chunk_index': row[2],
             'content': row[3], 'similarity': float(row[4])} for row in rows if row[4] is not None and row[4] >= 0.4]
