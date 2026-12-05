"""Small per-process rate limit for the knowledge API."""
import os
import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request

requests = defaultdict(deque)


async def check_rate_limit(request: Request):
    # Development limit per client process; use a shared store for multiple workers.
    try:
        limit = max(1, int(os.getenv('AI_REQUESTS_PER_MINUTE', '30')))
    except ValueError:
        limit = 30
    key = request.client.host if request.client else 'unknown'
    now = time.monotonic()
    recent = requests[key]
    while recent and recent[0] <= now - 60:
        recent.popleft()
    if len(recent) >= limit:
        raise HTTPException(status_code=429, detail='Too many requests; try again later')
    recent.append(now)
