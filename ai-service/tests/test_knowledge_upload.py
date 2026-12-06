from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

import httpx
from fastapi import FastAPI

from app import rag
from app.agency_context import request_agency
from app.rag_routes import router


class KnowledgeUploadTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app = FastAPI()
        self.app.include_router(router)
        async def verified_agency():
            return 'agency-a'

        self.app.dependency_overrides[request_agency] = verified_agency
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url='http://test')
        self.addAsyncCleanup(self.client.aclose)
        self.ingest = self.enterContext(patch.object(rag, 'ingest'))
        self.ingest.return_value = {'document_id': 'doc-1', 'chunks': 1}

    async def test_upload_indexes_utf8_text_for_verified_agency(self):
        response = await self.client.post('/knowledge/documents/upload',
            data={'organization_id': 'agency-b'},
            files={'file': ('Visites.TXT', '  Visites à midi.  '.encode('utf-8-sig'))})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), self.ingest.return_value)
        self.ingest.assert_awaited_once_with('Visites', 'Visites à midi.', 'agency-a')

    async def test_invalid_files_do_not_reach_index(self):
        for name, content, status in [('file.pdf', b'text', 422), ('empty.txt', b'  ', 422),
                                      ('bad.txt', b'\xff', 422), ('long.txt', b'x' * 50001, 422),
                                      ('large.txt', b'x' * 200001, 413)]:
            with self.subTest(name=name):
                response = await self.client.post('/knowledge/documents/upload', files={'file': (name, content)})
                self.assertEqual(response.status_code, status)
        self.ingest.assert_not_awaited()

    async def test_missing_credentials(self):
        self.app.dependency_overrides.clear()
        response = await self.client.post('/knowledge/documents/upload', files={'file': ('agency.txt', b'text')})
        self.assertEqual(response.status_code, 401)
        self.ingest.assert_not_awaited()

    async def test_ingestion_failure_is_reported(self):
        self.ingest.side_effect = rag.RAGError('unavailable')
        response = await self.client.post('/knowledge/documents/upload', files={'file': ('agency.txt', b'text')})
        self.assertEqual(response.status_code, 503)
