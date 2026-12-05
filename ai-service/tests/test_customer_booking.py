import os
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException

from app.backend_context import BackendIdentity, identity
from app.booking_confirmation import confirm_booking
from app.models import BookingConfirmation, CustomerContext

HTTP_CLIENT = httpx.AsyncClient

ORG = '11111111-1111-4111-8111-111111111111'
LEAD = '22222222-2222-4222-8222-222222222222'
CONTACT = '33333333-3333-4333-8333-333333333333'
PROPERTY = '44444444-4444-4444-8444-444444444444'
AGENT = '55555555-5555-4555-8555-555555555555'
CONTEXT = {'organization_id': ORG, 'lead_id': LEAD, 'contact_id': CONTACT}
CONFIRM = {'property_id': PROPERTY, 'agent_id': AGENT, 'starts_at': '2026-11-20T10:00:00Z', 'confirmed_by_customer': True}
SLOT = {'starts_at': CONFIRM['starts_at'], 'ends_at': '2026-11-20T10:30:00Z', 'agent_id': AGENT, 'agent_name': 'Test Agent'}
RESULT = {'visit_id': LEAD, 'status': 'confirmed', 'starts_at': CONFIRM['starts_at']}


class CustomerBookingTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {'BOOKING_ENABLED': 'true'}))
        handle = identity.set(BackendIdentity('session-token', CustomerContext(**CONTEXT)))
        self.addCleanup(identity.reset, handle)

    def backend_client(self):
        def handler(request):
            self.assertEqual(request.headers['Authorization'], 'Bearer session-token')
            if request.url.path == '/properties/' + PROPERTY:
                return httpx.Response(200, json={'status': 'available'})
            raise AssertionError('Unexpected request ' + str(request.url))
        return HTTP_CLIENT(transport=httpx.MockTransport(handler))

    async def test_customer_confirmation_uses_trusted_ids(self):
        with patch('app.booking_confirmation.httpx.AsyncClient', side_effect=lambda **kw: self.backend_client()), \
             patch('app.booking_confirmation.get_availability', new=AsyncMock(return_value={'slots': [SLOT]})), \
             patch('app.booking_confirmation.create_visit', new=AsyncMock(return_value=RESULT)) as create:
            result = await confirm_booking(BookingConfirmation(**CONFIRM))
        self.assertEqual(result.booking, RESULT)
        body = create.await_args.args[0]
        self.assertEqual((body['lead_id'], body['contact_id'], body['duration_minutes']), (LEAD, CONTACT, 30))
        self.assertNotIn('confirmed_by_customer', body)

    async def test_stale_or_wrong_duration_slot_never_books(self):
        for slots in ([], [{**SLOT, 'ends_at': '2026-11-20T11:00:00Z'}]):
            with patch('app.booking_confirmation.httpx.AsyncClient', side_effect=lambda **kwargs: self.backend_client()), \
                 patch('app.booking_confirmation.get_availability', new=AsyncMock(return_value={'slots': slots})), \
                 patch('app.booking_confirmation.create_visit', new=AsyncMock()) as create:
                with self.assertRaises(HTTPException) as error:
                    await confirm_booking(BookingConfirmation(**CONFIRM), expected_end=SLOT['ends_at'])
                self.assertEqual(error.exception.status_code, 409)
                create.assert_not_awaited()

    async def test_configured_durations_reach_the_booking_api(self):
        for duration, end in [(60, '11:00'), (120, '12:00'), (150, '12:30')]:
            slot = {**SLOT, 'ends_at': f'2026-11-20T{end}:00Z'}
            with self.subTest(duration=duration), \
                 patch('app.booking_confirmation.httpx.AsyncClient', side_effect=lambda **kwargs: self.backend_client()), \
                 patch('app.booking_confirmation.get_availability', new=AsyncMock(return_value={'slots': [slot]})), \
                 patch('app.booking_confirmation.create_visit', new=AsyncMock(return_value=RESULT)) as create:
                await confirm_booking(BookingConfirmation(**CONFIRM), expected_end=slot['ends_at'])
                self.assertEqual(create.call_args.args[0]['duration_minutes'], duration)

    async def test_complete_confirmation_against_demo_backend(self):
        from app import mock_backend
        mock_backend.booked.clear()
        self.addCleanup(mock_backend.booked.clear)

        def backend(**kwargs):
            return HTTP_CLIENT(transport=httpx.ASGITransport(app=mock_backend.app), base_url='http://mock')

        def customer(lead_id):
            return BackendIdentity('session-token', CustomerContext(
                organization_id=mock_backend.ORGANIZATION_ID, lead_id=lead_id, contact_id=CONTACT))

        identity.set(customer(LEAD))
        booking = BookingConfirmation(property_id=mock_backend.PROPERTY_ID, agent_id=mock_backend.AGENT_ID,
                                      starts_at=mock_backend.SLOT, confirmed_by_customer=True)
        with patch('app.booking_client.httpx.AsyncClient', side_effect=backend):
            first = (await confirm_booking(booking)).booking
            self.assertEqual(first['status'], 'demo')
            with self.assertRaises(HTTPException) as conflict:
                await confirm_booking(booking)
            self.assertEqual(conflict.exception.status_code, 409)
            change = BookingConfirmation(**{**booking.model_dump(), 'visit_id': first['visit_id'],
                                            'starts_at': mock_backend.END})
            identity.set(customer(CONTACT))
            with self.assertRaises(HTTPException) as denied:
                await confirm_booking(change)
            self.assertEqual(denied.exception.status_code, 409)
            identity.set(customer(LEAD))
            self.assertEqual((await confirm_booking(change)).booking['visit_id'], first['visit_id'])
            self.assertEqual(len(mock_backend.booked), 1)
            self.assertEqual((await confirm_booking(booking)).booking['status'], 'demo')
