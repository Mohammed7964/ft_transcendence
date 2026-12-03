"""Prepare photos from the agency's protected listing gallery for WhatsApp."""
import asyncio
import io
import os
from uuid import UUID

import httpx
from PIL import Image, ImageOps

from app.backend_context import identity


def as_jpeg(content):
    with Image.open(io.BytesIO(content), formats=('JPEG', 'PNG', 'WEBP')) as image:
        if image.width * image.height > 40_000_000:
            raise ValueError('Image is too large')
        image.thumbnail((1600, 1600))
        oriented = ImageOps.exif_transpose(image).convert('RGBA')
        result = Image.new('RGB', oriented.size, 'white')
        result.paste(oriented, mask=oriented.getchannel('A'))
        output = io.BytesIO()
        result.save(output, format='JPEG', quality=85)
        return output.getvalue()


async def load_property_photos(property_id, gallery):
    current = identity.get()
    if not current or not current.customer:
        return []
    property_id = str(UUID(property_id))
    base = os.environ['BACKEND_URL'].rstrip('/') + '/properties/' + property_id
    headers = {'Authorization': 'Bearer ' + current.token}
    async with httpx.AsyncClient(timeout=15, headers=headers) as client:
        response = await client.get(base)
        if response.status_code == 404:
            return []
        response.raise_for_status()
        listing = response.json()
        if listing.get('status') != 'available' or listing.get('organization_id') != current.customer.organization_id:
            return []
        photos = []
        for item in listing.get('property_images', []):
            if not item.get('image_url', '').lower().endswith(('.jpg', '.jpeg', '.png', '.webp')):
                continue
            image_id = str(UUID(item['id']))
            # The stored filename only identifies the type. Always fetch from our protected route.
            file = await client.get(f'{base}/images/{image_id}/file')
            if file.status_code == 404:
                continue
            file.raise_for_status()
            if file.headers.get('content-type', '').split(';')[0] not in ('image/jpeg', 'image/png', 'image/webp'):
                continue
            try:
                jpeg = await asyncio.to_thread(as_jpeg, file.content)
            except (OSError, ValueError, Image.DecompressionBombError):
                continue
            photos.append((image_id, listing['title'], jpeg))
            if not gallery:
                break
        return photos
