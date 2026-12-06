import asyncio
import json
import logging
import os

import httpx
from google import genai
from google.genai import types

from app.models import ChatMessage, ChatResult
from app.chat_policy import REDIRECT, allowed_question, clearly_off_topic
from app.prompt import system_prompt
from app.rag import agency_knowledge_tool
from app.booking_client import get_availability as fetch_availability
from app.property_client import search_properties as search_backend_properties

logger = logging.getLogger(__name__)


class AIServiceError(Exception):
    """An error we can explain to the chat user without exposing secrets."""


async def chat_with_tools(message: str, history: list[ChatMessage] | None = None, *, photos=None, recent_listings=None) -> ChatResult:
    if clearly_off_topic(message):
        return ChatResult(reply=REDIRECT)
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise AIServiceError("GEMINI_API_KEY is missing from the AI service environment.")

    # This dictionary belongs to one request, so users do not share results.
    properties = {}
    availability = []

    async def search_properties(
        city: str | None = None,
        property_type: str | None = None,
        max_price: int | None = None,
        bedrooms: int | None = None,
    ) -> dict:
        """Search properties by city, type, maximum price and minimum bedrooms."""
        result = await search_backend_properties(city, property_type, max_price, bedrooms)
        if "error" in result:
            return result
        for property_data in result["properties"]:
            properties[property_data["id"]] = property_data
        logger.info("Property search returned %s results", len(result["properties"]))
        result["source"] = "backend"
        return result

    async def get_availability(property_id: str, preferred_date: str) -> dict:
        """Check visit slots for a real property UUID and a YYYY-MM-DD date."""
        result = await fetch_availability(property_id, preferred_date)
        if "error" in result:
            logger.warning("Booking availability lookup failed")
        else:
            availability.append(result)
            logger.info("Availability returned %s slots", len(result["slots"]))
        return result

    tools = [search_properties, get_availability]
    if photos is not None:
        from app.whatsapp_photos import load_property_photos

        async def attach_property_photos(property_id: str, gallery: bool = False) -> dict:
            """Attach the selected listing's cover or its full gallery to this WhatsApp reply."""
            if property_id not in properties and property_id not in (recent_listings or {}):
                return {"error": "Search for the listing first to get its real ID."}
            try:
                images = await load_property_photos(property_id, gallery)
            except (ValueError, httpx.HTTPError):
                return {"error": "Listing photos could not be retrieved."}
            for image_id, title, jpeg in images:
                photos[image_id] = (title, jpeg)
            return {"attached": len(images)}

        tools.append(attach_property_photos)

    contents = [types.Content(role="user" if item.role == "user" else "model",
                              parts=[types.Part.from_text(text=item.content)])
                for item in (history or [])]
    parts = []
    if recent_listings:
        parts.append(types.Part.from_text(text="Previously retrieved listings (ID and title): "
                                         + json.dumps(recent_listings, ensure_ascii=False)))
    parts.append(types.Part.from_text(text=message))
    contents.append(types.Content(role="user", parts=parts))

    try:
        # Close the HTTP connection after the request. Timeout is in milliseconds.
        async with genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=30000)
        ).aio as client:
            if not await allowed_question(client, message, history):
                return ChatResult(reply=REDIRECT)
            knowledge_tool = await agency_knowledge_tool()
            if knowledge_tool is not None:
                tools.append(knowledge_tool)
            response = await asyncio.wait_for(
                client.models.generate_content(
                    model=os.getenv("GEMINI_MODEL", "gemini-flash-latest"),
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt(whatsapp_photos=photos is not None,
                                                        knowledge_available=knowledge_tool is not None),
                        tools=tools,
                        automatic_function_calling=types.AutomaticFunctionCallingConfig(
                            maximum_remote_calls=6
                        ),
                    ),
                ),
                timeout=60,
            )
    except Exception as error:
        # Log only the error type: provider messages can contain request data.
        logger.warning("Gemini request failed: %s", type(error).__name__)
        raise AIServiceError("The AI service is temporarily unavailable. Please try again.") from error

    if not response.text or response.function_calls:
        logger.warning("Gemini did not finish its text answer")
        raise AIServiceError("The AI could not finish its answer. Please try again.")

    return ChatResult(
        reply=response.text,
        properties=list(properties.values()),
        availability=availability,
    )
