import os
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

import httpx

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
        async def reply(message, history):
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
