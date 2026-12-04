"""Route WAHA messages to the agency that owns the session."""
import asyncio
import base64
import hmac
import logging
import os
import re
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, HTTPException, Request

from app.backend_context import BackendIdentity, identity
from app.booking_client import upcoming_visits
from app.booking_confirmation import confirm_booking
from app.conversations import whatsapp_conversation, get_messages, save_exchange, bind_customer
from app.gemini_service import chat_with_tools
from app.models import ChatMessage, CustomerContext, BookingConfirmation
from app.whatsapp_voice import AUDIO_TYPES, RECORD_AGAIN, VoiceNoteError, download_audio, transcribe_audio
from app.whatsapp_booking import COPY, interpret_reply
from app.whatsapp_state import get_slots, save_slots, get_reply, save_reply, pending_photos, mark_photo_sent, recent_listings, remember_listings

logger = logging.getLogger(__name__)
router = APIRouter(prefix='/whatsapp')
# Run one AI worker. Messages from the same customer are handled in order.
locks = {}


async def send_text(session, chat_id, text):
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(os.environ['WAHA_URL'].rstrip('/') + '/api/sendText',
            headers={'X-Api-Key': os.environ['WAHA_API_KEY']},
            json={'session': session, 'chatId': chat_id, 'text': text})
        response.raise_for_status()


async def send_photo(session, chat_id, image_id, title, jpeg):
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(os.environ['WAHA_URL'].rstrip('/') + '/api/sendImage',
            headers={'X-Api-Key': os.environ['WAHA_API_KEY']},
            json={'session': session, 'chatId': chat_id, 'caption': title,
                  'file': {'mimetype': 'image/jpeg', 'filename': image_id + '.jpg',
                           'data': base64.b64encode(jpeg).decode('ascii')}})
        response.raise_for_status()


async def customer_identity(session, chat_id, name):
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(os.environ['BACKEND_URL'].rstrip('/') + '/internal/ai/whatsapp/context',
            headers={'X-AI-Gateway-Token': os.environ['AI_GATEWAY_TOKEN']},
            json={'session': session, 'chat_id': chat_id, 'name': name[:150]})
        response.raise_for_status()
    data = response.json()
    return BackendIdentity(data['backend_token'], CustomerContext(**data['context']))


async def phone_chat_id(session, chat_id):
    # WhatsApp sometimes sends a hidden @lid ID instead of the phone number.
    if chat_id.endswith('@lid'):
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(os.environ['WAHA_URL'].rstrip('/') +
                f'/api/{session}/lids/{chat_id.split("@")[0]}',
                headers={'X-Api-Key': os.environ['WAHA_API_KEY']})
            response.raise_for_status()
        chat_id = response.json().get('pn') or ''
    if not re.fullmatch(r'\d{7,20}@c\.us', chat_id):
        raise ValueError('Could not resolve customer phone number')
    return chat_id


def local_time(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00')).astimezone(ZoneInfo('Africa/Casablanca'))


def slot_label(slot):
    start = local_time(slot['starts_at'])
    end = local_time(slot['ends_at'])
    label = f"{start:%d/%m/%Y %H:%M}–{end:%H:%M}"
    return f"{slot['title']} · {label}" if slot.get('title') else label


async def reply_to_message(conversation_id, message, photos):
    slots, selected, _ = get_slots(conversation_id)
    history = [ChatMessage(**item) for item in get_messages(conversation_id)[-20:]]
    if slots:
        reply = await interpret_reply(message, history, selected)
        copy = COPY[reply.language]
        if reply.intent == 'decline' and selected is not None:
            save_slots(conversation_id, slots)
            return copy['declined']
        if reply.intent == 'select':
            number = (reply.slot_number or 0) - 1
            if not 0 <= number < len(slots):
                return copy['select']
            slot = slots[number]
            try:
                existing = await upcoming_visits(slot['property_id'])
            except HTTPException:
                save_slots(conversation_id, slots)
                return copy['error']
            if len(existing) > 1 or (existing and existing[0]['userId'] != slot['agent_id']):
                save_slots(conversation_id, slots)
                return copy['agency']
            slot['visit_id'] = existing[0]['id'] if existing else None
            save_slots(conversation_id, slots, number)
            if existing:
                old = local_time(existing[0]['startAt'])
                return copy['move'].format(old=f'{old:%d/%m/%Y %H:%M}', slot=slot_label(slot))
            return copy['book'].format(slot=slot_label(slot))
        if reply.intent == 'confirm':
            if selected is None:
                return copy['select']
            slot = slots[selected]
            # Consume the selection before calling the backend so a retry cannot book again.
            save_slots(conversation_id, [])
            try:
                result = await confirm_booking(BookingConfirmation(
                    property_id=slot['property_id'], agent_id=slot['agent_id'],
                    starts_at=slot['starts_at'], visit_id=slot.get('visit_id'), confirmed_by_customer=True),
                    expected_end=slot['ends_at'])
            except HTTPException as error:
                return copy['unavailable'] if error.status_code in (404, 409) else copy['error']
            if result.booking and result.booking['status'] == 'demo':
                return copy['demo']
            return copy['moved' if slot.get('visit_id') else 'confirmed'].format(slot=slot_label(slot))
        if selected is not None:
            save_slots(conversation_id, slots)
    result = await chat_with_tools(message, history, photos=photos, recent_listings=recent_listings(conversation_id))
    offered = []
    titles = {p.id: p.title for p in result.properties}
    if titles and result.property_source == "backend":
        remember_listings(conversation_id, titles)
    for available in result.availability:
        for slot in available.slots:
            offered.append({**slot.model_dump(mode='json'), 'property_id': available.property_id,
                            'title': titles.get(available.property_id)})
    if offered:
        offered = offered[:10]
        save_slots(conversation_id, offered)
        options = '\n'.join(f'{i}. {slot_label(slot)}' for i, slot in enumerate(offered, 1))
        return result.reply + '\n\n' + options
    return result.reply


@router.post('/webhook')
async def webhook(request: Request):
    secret = os.getenv('WAHA_WEBHOOK_SECRET')
    if not secret:
        raise HTTPException(503, 'WhatsApp is not configured')
    if not hmac.compare_digest(request.headers.get('X-Webhook-Secret', ''), secret):
        raise HTTPException(401, 'Invalid webhook secret')
    data = await request.json()
    session = data.get('session')
    if data.get('event') != 'message' or not isinstance(session, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', session):
        return {'status': 'ignored'}
    payload = data.get('payload') or {}
    chat_id = payload.get('from', '')
    if payload.get('fromMe') or not re.fullmatch(r'\d{7,20}@(c\.us|lid)', chat_id):
        return {'status': 'ignored'}
    message = payload.get('body') or ''
    media = payload.get('media')
    mime = str(media.get('mimetype') or '').split(';')[0].strip().lower() if isinstance(media, dict) else ''
    voice = mime.startswith('audio/')
    if not voice:
        if payload.get('hasMedia') or media or not isinstance(message, str) or not message.strip():
            return {'status': 'ignored'}
        if len(message) > 4000:
            raise HTTPException(422, 'Message is too long')
    message_id = payload.get('id')
    if not isinstance(message_id, str) or not message_id:
        raise HTTPException(422, 'WhatsApp message ID is required')
    message_id = session + ':' + message_id
    async with locks.setdefault(chat_id, asyncio.Lock()):
        saved = get_reply(message_id)
        if saved and saved[1]:
            return {'status': 'duplicate'}
        if saved:
            reply = saved[0]
        else:
            try:
                phone_id = await phone_chat_id(session, chat_id)
                customer = await customer_identity(session, phone_id, str((payload.get('_data') or {}).get('notifyName') or ''))
                handle = identity.set(customer)
                try:
                    conversation_id = whatsapp_conversation(session, phone_id)
                    if not bind_customer(conversation_id, customer.customer):
                        raise ValueError('WhatsApp customer context changed')
                    photos = {}
                    try:
                        if voice:
                            if mime not in AUDIO_TYPES:
                                raise VoiceNoteError(RECORD_AGAIN)
                            audio = await download_audio(session, media)
                            message = await transcribe_audio(audio, mime)
                    except VoiceNoteError as error:
                        reply = str(error)
                    else:
                        reply = await reply_to_message(conversation_id, message, photos)
                        save_exchange(conversation_id, message, reply)
                        if voice:
                            reply = f'سمعتك قلتي «{message}»\n\n{reply}'
                finally:
                    identity.reset(handle)
            except Exception as error:
                logger.warning('WhatsApp processing failed: %s', type(error).__name__)
                raise HTTPException(503, 'Could not process WhatsApp message') from error
            # Save before sending. A failed send can retry the reply, not the booking.
            save_reply(message_id, reply, photos=photos)
        try:
            for image_id, title, jpeg in pending_photos(message_id):
                await send_photo(session, chat_id, image_id, title, jpeg)
                mark_photo_sent(message_id, image_id)
            await send_text(session, chat_id, reply)
        except httpx.HTTPError as error:
            raise HTTPException(503, 'Could not deliver WhatsApp reply') from error
        save_reply(message_id, reply, sent=True)
        return {'status': 'replied'}
