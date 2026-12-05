import base64
import io
import json
import os
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from PIL import Image

from app.main import app
from app.backend_context import BackendIdentity, identity
from app.models import ChatResult, CustomerContext, Availability
from app.whatsapp_booking import BookingReply
from app.whatsapp_state import get_slots, save_slots
from app.conversations import whatsapp_conversation

ORG = '11111111-1111-4111-8111-111111111111'
PROPERTY = '22222222-2222-4222-8222-222222222222'
AGENT = '33333333-3333-4333-8333-333333333333'
CUSTOMER = CustomerContext(organization_id=ORG, lead_id=PROPERTY, contact_id=AGENT)
CHAT = '212600000001@c.us'


class WhatsAppFlowTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'AI_DATABASE_PATH': self.tmp.name + '/test.db',
            'WAHA_WEBHOOK_SECRET': 'secret', 'WAHA_SESSION': 'default'})
        self.env.start()
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test')
        self.customer = patch('app.whatsapp.customer_identity', new=AsyncMock(return_value=BackendIdentity('jwt', CUSTOMER)))
        self.customer.start()
        self.sender = patch('app.whatsapp.send_text', new=AsyncMock())
        self.send = self.sender.start()
        replies = {
            '1': BookingReply(intent='select', language='en', slot_number=1),
            'confirmit': BookingReply(intent='confirm', language='en'),
            'oui je confirme': BookingReply(intent='confirm', language='fr'),
            'yes if it is tomorrow': BookingReply(intent='other', language='en'),
        }
        self.interpreter = patch('app.whatsapp.interpret_reply', new=AsyncMock(
            side_effect=lambda message, *_: replies[message]))
        self.interpreter.start()
        self.addCleanup(self.interpreter.stop)

    async def asyncTearDown(self):
        await self.client.aclose()
        self.customer.stop()
        self.sender.stop()
        self.env.stop()
        self.tmp.cleanup()

    async def message(self, text, message_id):
        return await self.client.post('/whatsapp/webhook', headers={'X-Webhook-Secret': 'secret'}, json={
            'event': 'message', 'session': 'default',
            'payload': {'from': CHAT, 'id': message_id, 'body': text}})

    async def test_voice_note_uses_agency_chat_and_retries_delivery_only(self):
        transcript = 'واش عندكم شي شقة فالرباط؟'
        def media_response(request):
            self.assertEqual(str(request.url), 'http://waha/api/files/default/note.oga')
            self.assertEqual(request.headers['X-Api-Key'], 'gateway-key')
            return httpx.Response(200, content=b'test audio')
        downloader = httpx.AsyncClient(transport=httpx.MockTransport(media_response))
        payload = {'event': 'message', 'session': 'default', 'payload': {
            'id': 'voice-1', 'from': CHAT, 'body': '', 'hasMedia': True,
            'media': {'url': 'http://localhost:3000/api/files/default/note.oga', 'mimetype': 'audio/ogg; codecs=opus'}}}
        async def answer(message, history, **kwargs):
            self.assertEqual(message, transcript)
            self.assertEqual(identity.get().customer, CUSTOMER)
            return ChatResult(reply='نعم، عندنا شقة فالرباط.')
        self.send.side_effect = [httpx.ReadTimeout('timeout'), None]
        with patch.dict(os.environ, {'WAHA_URL': 'http://waha', 'WAHA_API_KEY': 'gateway-key'}), \
             patch('app.whatsapp_voice.httpx.AsyncClient', return_value=downloader), \
             patch('app.whatsapp.transcribe_audio', new=AsyncMock(return_value=transcript)) as transcribe, \
             patch('app.whatsapp.chat_with_tools', new=AsyncMock(side_effect=answer)) as chat:
            for status in (503, 200, 200):
                response = await self.client.post('/whatsapp/webhook', headers={'X-Webhook-Secret': 'secret'}, json=payload)
                self.assertEqual(response.status_code, status)
            self.assertEqual(response.json()['status'], 'duplicate')
            transcribe.assert_awaited_once_with(b'test audio', 'audio/ogg')
            chat.assert_awaited_once()
            self.assertIn(transcript, self.send.call_args.args[2])

    async def test_missing_voice_recording_requests_another_note(self):
        payload = {'event': 'message', 'session': 'default', 'payload': {
            'id': 'voice-missing', 'from': CHAT, 'hasMedia': True, 'media': {'mimetype': 'audio/ogg', 'url': None}}}
        with patch('app.whatsapp.chat_with_tools', new=AsyncMock()) as chat:
            response = await self.client.post('/whatsapp/webhook', headers={'X-Webhook-Secret': 'secret'}, json=payload)
        self.assertEqual(response.json()['status'], 'replied')
        self.assertIn('ڤوكال', self.send.call_args.args[2])
        chat.assert_not_awaited()

    async def test_offer_select_confirm_and_ignore_duplicate(self):
        available = Availability(property_id=PROPERTY, date='2026-12-01', slots=[{
            'starts_at': '2026-12-01T10:00:00Z', 'ends_at': '2026-12-01T10:30:00Z',
            'agent_id': AGENT, 'agent_name': 'Test Agent'}])
        with patch('app.whatsapp.chat_with_tools', new=AsyncMock(return_value=ChatResult(reply='Here is a visit.', availability=[available]))):
            response = await self.message('I want to visit', 'first')
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn('1. ', self.send.call_args.args[2])
        with patch('app.whatsapp.upcoming_visits', new=AsyncMock(return_value=[])):
            response = await self.message('1', 'second')
        self.assertEqual(response.status_code, 200)
        conversation = whatsapp_conversation('default', CHAT)
        self.assertIn('Confirm your visit for', self.send.call_args.args[2])
        async def confirm(data, *, expected_end):
            self.assertEqual(expected_end, available.slots[0].model_dump(mode='json')['ends_at'])
            self.assertEqual(identity.get().customer, CUSTOMER)
            self.assertEqual(data.property_id, PROPERTY)
            return ChatResult(reply='Your visit is confirmed.', booking={'status': 'confirmed'})
        with patch('app.whatsapp.confirm_booking', new=AsyncMock(side_effect=confirm)) as booking:
            response = await self.message('confirmit', 'third')
            self.assertEqual(response.status_code, 200, response.text)
            duplicate = await self.message('confirmit', 'third')
            self.assertEqual(duplicate.json()['status'], 'duplicate')
            booking.assert_awaited_once()
        self.assertIsNone(identity.get())
        self.assertEqual(get_slots(conversation)[0], [])

    async def test_long_saved_reply_allows_followup(self):
        long_reply = 'دار' * 1400
        with patch('app.whatsapp.chat_with_tools', new=AsyncMock(
            side_effect=[ChatResult(reply=long_reply), ChatResult(reply='Here are the details.')]
        )) as chat:
            self.assertEqual((await self.message('Find a house', 'first')).status_code, 200)
            self.assertEqual((await self.message('Tell me more', 'second')).status_code, 200)
        history = chat.await_args.args[1]
        self.assertEqual([turn.content for turn in history], ['Find a house', long_reply[:4000]])

    async def test_changing_a_slot_confirms_the_existing_visit(self):
        conversation = whatsapp_conversation('default', CHAT)
        save_slots(conversation, [{'property_id': PROPERTY, 'agent_id': AGENT,
                                   'starts_at': '2027-01-11T11:00:00Z', 'ends_at': '2027-01-11T13:00:00Z',
                                   'title': 'Villa'}])
        previous = {'id': ORG, 'userId': AGENT, 'startAt': '2027-01-10T11:00:00Z'}
        with patch('app.whatsapp.upcoming_visits', new=AsyncMock(return_value=[previous])):
            await self.message('1', 'select')
        self.assertIn('Move your visit', self.send.call_args.args[2])
        self.assertIn('10/01/2027', self.send.call_args.args[2])
        with patch('app.whatsapp.confirm_booking', new=AsyncMock(return_value=ChatResult(reply='Moved'))) as confirm:
            await self.message('oui je confirme', 'confirm')
        self.assertIn('Visite déplacée', self.send.call_args.args[2])
        self.assertEqual(confirm.await_args.args[0].visit_id, previous['id'])

    async def test_conditional_reply_leaves_the_visit_unbooked(self):
        conversation = whatsapp_conversation('default', CHAT)
        save_slots(conversation, [{'property_id': PROPERTY}], 0)
        with patch('app.whatsapp.chat_with_tools', new=AsyncMock(return_value=ChatResult(reply='Which time?'))), \
             patch('app.whatsapp.confirm_booking', new=AsyncMock()) as booking:
            self.assertEqual((await self.message('yes if it is tomorrow', 'conditional')).status_code, 200)
            booking.assert_not_awaited()
        self.assertIsNone(get_slots(conversation)[1])

    async def test_failed_send_retries_reply_without_reprocessing(self):
        self.send.side_effect = [httpx.ReadTimeout('send timeout'), None]
        with patch('app.whatsapp.chat_with_tools', new=AsyncMock(return_value=ChatResult(reply='Hello'))) as model:
            self.assertEqual((await self.message('Hello', 'retry')).status_code, 503)
            self.assertEqual((await self.message('Hello', 'retry')).status_code, 200)
            model.assert_awaited_once()

    async def test_same_customer_is_isolated_across_agency_sessions(self):
        second_org = '44444444-4444-4444-8444-444444444444'
        second_customer = CustomerContext(organization_id=second_org, lead_id=PROPERTY, contact_id=AGENT)
        async def agency_context(session, chat_id, name):
            return BackendIdentity('jwt-' + session, CUSTOMER if session == 'agency_one' else second_customer)
        seen = []
        async def reply(message, history, *, photos, recent_listings):
            seen.append((identity.get().customer.organization_id, len(history)))
            return ChatResult(reply='Hello')
        with patch('app.whatsapp.customer_identity', new=AsyncMock(side_effect=agency_context)), \
             patch('app.whatsapp.chat_with_tools', new=AsyncMock(side_effect=reply)):
            for session in ('agency_one', 'agency_two'):
                response = await self.client.post('/whatsapp/webhook', headers={'X-Webhook-Secret': 'secret'}, json={
                    'event': 'message', 'session': session,
                    'payload': {'from': CHAT, 'id': 'same-id', 'body': 'Hello'}})
                self.assertEqual(response.json()['status'], 'replied')
        self.assertEqual(seen, [(ORG, 0), (second_org, 0)])
        self.assertEqual(self.send.await_count, 2)

    async def test_listing_photos_followup_and_partial_delivery_retry(self):
        listing = {'id': PROPERTY, 'title': 'Villa Atlas', 'city': 'Rabat', 'price': 100000,
                   'property_type': 'villa', 'organization_id': ORG, 'status': 'available'}
        images = [
            {'id': AGENT, 'image_url': 'floor-plan.pdf'},
            {'id': CUSTOMER.lead_id, 'image_url': 'front.png'},
            {'id': ORG, 'image_url': 'garden.webp'},
        ]
        sent = []
        fail_once = [True]
        def handle(request):
            if request.url.host == 'backend':
                self.assertEqual(request.headers['Authorization'], 'Bearer jwt')
                if request.url.path == '/properties':
                    return httpx.Response(200, json=[listing])
                if request.url.path == '/properties/' + PROPERTY:
                    return httpx.Response(200, json={**listing, 'property_images': images})
                image_id = request.url.path.split('/')[-2]
                self.assertIn(image_id, [CUSTOMER.lead_id, ORG])
                fmt = 'PNG' if image_id == CUSTOMER.lead_id else 'WEBP'
                data = io.BytesIO()
                Image.new('RGBA', (12, 12), (255, 0, 0, 128)).save(data, format=fmt)
                return httpx.Response(200, content=data.getvalue(), headers={'Content-Type': 'image/' + fmt.lower()})
            self.assertEqual(str(request.url), 'http://waha/api/sendImage')
            self.assertNotIn('Authorization', request.headers)
            self.assertEqual(request.headers['X-Api-Key'], 'waha-key')
            body = json.loads(request.content)
            self.assertEqual((body['session'], body['chatId'], body['caption']), ('default', CHAT, 'Villa Atlas'))
            self.assertEqual(body['file']['mimetype'], 'image/jpeg')
            with Image.open(io.BytesIO(base64.b64decode(body['file']['data']))) as decoded:
                self.assertEqual(decoded.format, 'JPEG')
            filename = body['file']['filename']
            if filename == ORG + '.jpg' and fail_once:
                fail_once.pop()
                return httpx.Response(503)
            sent.append(filename)
            return httpx.Response(201)

        model_calls = []
        class Model:
            async def generate_content(self, *, contents, config, **kwargs):
                if not config.tools:
                    return SimpleNamespace(text='ALLOW')
                message = contents[-1].parts[-1].text
                model_calls.append(message)
                if message == 'Tell me about Villa Atlas':
                    await config.tools[0](city='Rabat')
                attach = next(tool for tool in config.tools if tool.__name__ == 'attach_property_photos')
                outcome = await attach(PROPERTY, gallery=message == 'Send its pictures')
                return SimpleNamespace(text=f"{outcome['attached']} photos", function_calls=None)

        client_type = httpx.AsyncClient
        provider = AsyncMock()
        provider.aio.__aenter__.return_value = SimpleNamespace(models=Model())
        def http_client(**kwargs):
            return client_type(transport=httpx.MockTransport(handle), **kwargs)
        with patch.dict(os.environ, {'PROPERTY_SOURCE': 'backend', 'GEMINI_API_KEY': 'test',
                                    'BACKEND_URL': 'http://backend', 'WAHA_URL': 'http://waha', 'WAHA_API_KEY': 'waha-key'}), \
             patch('app.gemini_service.genai.Client', return_value=provider), \
             patch('httpx.AsyncClient', side_effect=http_client):
            first = await self.message('Tell me about Villa Atlas', 'cover')
            self.assertEqual(first.json(), {'status': 'replied'})
            self.assertEqual((await self.message('Send its pictures', 'gallery')).status_code, 503)
            self.assertEqual((await self.message('Send its pictures', 'gallery')).json(), {'status': 'replied'})
            self.assertEqual((await self.message('Send its pictures', 'gallery')).json(), {'status': 'duplicate'})
            images[:] = images[:1]
            self.assertEqual((await self.message('Send its pictures', 'empty')).status_code, 200)
        self.assertEqual(model_calls, ['Tell me about Villa Atlas', 'Send its pictures', 'Send its pictures'])
        self.assertEqual(sent, [CUSTOMER.lead_id + '.jpg', CUSTOMER.lead_id + '.jpg', ORG + '.jpg'])
        self.assertEqual([call.args[2] for call in self.send.await_args_list], ['1 photos', '2 photos', '0 photos'])

    async def test_missing_message_id_is_rejected(self):
        response = await self.message('Hello', '')
        self.assertEqual(response.status_code, 422)

    async def test_self_group_and_media_are_ignored(self):
        for extra in ({'fromMe': True}, {'from': '123@g.us'}, {'hasMedia': True}):
            response = await self.client.post('/whatsapp/webhook', headers={'X-Webhook-Secret': 'secret'}, json={
                'event': 'message', 'session': 'default', 'payload': {'from': CHAT, 'id': 'ignore', 'body': 'Hello', **extra}})
            self.assertEqual(response.json()['status'], 'ignored')
        self.send.assert_not_awaited()

    async def test_hidden_whatsapp_id_resolves_to_real_phone(self):
        from app.whatsapp import phone_chat_id
        def handle(request):
            self.assertEqual(request.url.path, '/api/default/lids/123456789012')
            return httpx.Response(200, json={'pn': CHAT})
        client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
        with patch.dict(os.environ, {'WAHA_URL': 'http://waha:3000', 'WAHA_API_KEY': 'test'}), \
             patch('app.whatsapp.httpx.AsyncClient', return_value=client):
            self.assertEqual(await phone_chat_id('default', '123456789012@lid'), CHAT)
