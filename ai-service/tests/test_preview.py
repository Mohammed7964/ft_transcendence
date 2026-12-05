import os
import unittest
from unittest.mock import patch

import httpx

from app.backend_context import backend_headers
from app.main import app
from app.stream_chat import event


class PreviewTests(unittest.IsolatedAsyncioTestCase):
    async def test_owner_stream_uses_verified_session_and_rejects_staff(self):
        role = 'staff'
        def profile(request):
            self.assertEqual(request.url.path, '/users/me')
            self.assertEqual(request.headers['Authorization'], 'Bearer demo-owner')
            return httpx.Response(200, json={'role': role, 'organization_id': '00000000-0000-4000-8000-000000000001'})

        async def stream(message, *, darija_only):
            self.assertTrue(darija_only)
            self.assertEqual(backend_headers()['Authorization'], 'Bearer demo-owner')
            self.assertEqual(message.history[0].content, 'Hello')
            yield event('text', {'text': 'First '})
            yield event('text', {'text': 'part'})
            yield event('done', {})

        client_type = httpx.AsyncClient
        async with client_type(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
            with patch('app.agency_context.httpx.AsyncClient', side_effect=lambda **kw: client_type(transport=httpx.MockTransport(profile), **kw)), patch.dict(os.environ, {'PROPERTY_SOURCE': 'backend'}), patch('app.rag_routes.stream_chat', stream):
                data = {'message': 'Which properties?', 'history': [{'role': 'user', 'content': 'Hello'}]}
                headers = {'Authorization': 'Bearer demo-owner'}
                self.assertEqual((await client.post('/knowledge/preview', json=data)).status_code, 401)
                self.assertEqual((await client.post('/knowledge/preview', json=data, headers=headers)).status_code, 403)
                role = 'owner'
                for field in ('booking_confirmation', 'context'):
                    rejected = await client.post('/knowledge/preview', json={**data, field: {}}, headers=headers)
                    self.assertEqual(rejected.status_code, 422)
                response = await client.post('/knowledge/preview', json=data, headers=headers)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.text.count('event: text'), 2)
                self.assertIn('event: done', response.text)
