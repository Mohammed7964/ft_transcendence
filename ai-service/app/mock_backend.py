"""A separate, in-memory fake backend for learning and integration tests.

Run only for local development; it does not create real visits or properties.
"""
import asyncio
import uuid
from datetime import datetime, timedelta
from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel

app = FastAPI(title='AI demo backend (not real bookings)')
PROPERTY_ID = '11111111-1111-4111-8111-111111111111'
AGENT_ID = '22222222-2222-4222-8222-222222222222'
ORGANIZATION_ID = '33333333-3333-4333-8333-333333333333'
SLOT = '2026-11-10T10:00:00+01:00'
END = '2026-11-10T10:30:00+01:00'
SLOTS = {datetime.fromisoformat(SLOT), datetime.fromisoformat(END)}
booked = {}
lock = asyncio.Lock()


class Search(BaseModel):
    city: str | None = None
    property_type: str | None = None
    max_price: int | None = None
    min_bedrooms: int | None = None
    limit: int = 5


class AvailabilityRequest(BaseModel):
    property_id: str
    preferred_date: str
    timezone: str = 'Africa/Casablanca'


class VisitRequest(BaseModel):
    lead_id: uuid.UUID
    contact_id: uuid.UUID
    property_id: uuid.UUID
    agent_id: uuid.UUID
    starts_at: datetime
    customer_notes: str | None = None


@app.post('/internal/ai/properties/search')
async def search(filters: Search):
    prop = {'id': PROPERTY_ID, 'title': 'Demo villa', 'city': 'Marrakech', 'price': 1800000,
            'property_type': 'villa', 'bedrooms': 3, 'status': 'available', 'images': []}
    matches = (not filters.city or filters.city.lower() == 'marrakech') and (not filters.property_type or filters.property_type.lower() == 'villa')
    matches = matches and (filters.max_price is None or filters.max_price >= prop['price'])
    matches = matches and (filters.min_bedrooms is None or filters.min_bedrooms <= prop['bedrooms'])
    results = [prop] if matches and filters.limit > 0 else []
    return {'results': results, 'total': len(results), 'demo': True}


@app.get('/properties')
async def list_properties(response: Response, city: str | None = None,
                          property_type: str | None = None, maxPrice: int | None = None,
                          bedrooms: int | None = None, limit: int = 5,
                          status: str = 'available'):
    response.headers['X-AI-Demo'] = 'true'
    result = await search(Search(city=city, property_type=property_type,
                                 max_price=maxPrice, min_bedrooms=bedrooms, limit=limit))
    return result['results'] if status == 'available' else []


@app.get('/users/me')
async def demo_profile():
    return {'id': AGENT_ID, 'organization_id': ORGANIZATION_ID}


@app.get('/properties/{property_id}')
async def demo_property(property_id: str, response: Response):
    if property_id != PROPERTY_ID:
        raise HTTPException(404, 'Demo property not found')
    response.headers['X-AI-Demo'] = 'true'
    return (await search(Search()))['results'][0]


@app.post('/internal/ai/availability')
async def availability(request: AvailabilityRequest):
    if request.property_id != PROPERTY_ID:
        raise HTTPException(404, 'Demo property not found')
    slots = []
    for start in sorted(SLOTS):
        if start.date().isoformat() == request.preferred_date and all(v['startAt'] != start for v in booked.values()):
            slots.append({'starts_at': start, 'ends_at': start + timedelta(minutes=30),
                          'agent_id': AGENT_ID, 'agent_name': 'Demo agent'})
    return {'property_id': PROPERTY_ID, 'date': request.preferred_date, 'slots': slots, 'demo': True}


def check_slot(start, visit_id=None):
    if start not in SLOTS:
        raise HTTPException(404, 'Demo slot not found')
    if any(v['startAt'] == start and v['id'] != visit_id for v in booked.values()):
        raise HTTPException(409, 'Demo slot unavailable')


@app.post('/internal/ai/visits')
async def visit(request: VisitRequest):
    if str(request.property_id) != PROPERTY_ID or str(request.agent_id) != AGENT_ID:
        raise HTTPException(404, 'Demo slot not found')
    async with lock:
        check_slot(request.starts_at)
        visit_id = str(uuid.uuid4())
        end = request.starts_at + timedelta(minutes=30)
        booked[visit_id] = {'id': visit_id, 'leadId': str(request.lead_id), 'property_id': PROPERTY_ID,
                            'userId': AGENT_ID, 'status': 'demo', 'startAt': request.starts_at, 'endAt': end}
    return {'visit_id': visit_id, 'status': 'demo', 'property_id': PROPERTY_ID,
            'agent': {'id': AGENT_ID, 'name': 'Demo agent'}, 'starts_at': request.starts_at, 'ends_at': end}


@app.get('/internal/ai/leads/{lead_id}/properties/{property_id}/upcoming-visits')
async def upcoming_visits(lead_id: uuid.UUID, property_id: uuid.UUID):
    return [v for v in booked.values() if v['leadId'] == str(lead_id) and v['property_id'] == str(property_id)]


class RescheduleRequest(BaseModel):
    starts_at: datetime


@app.patch('/internal/ai/visits/{visit_id}/reschedule')
async def reschedule(visit_id: str, request: RescheduleRequest):
    async with lock:
        if visit_id not in booked:
            raise HTTPException(404, 'Demo visit not found')
        check_slot(request.starts_at, visit_id)
        booked[visit_id].update(startAt=request.starts_at, endAt=request.starts_at + timedelta(minutes=30))
        return booked[visit_id]
