"""Search the public web with Exa and return pages with relevant highlights."""
import logging
import os

from exa_py import AsyncExa

logger = logging.getLogger(__name__)


class WebSearchError(Exception):
    """An error we can explain to the agent without exposing secrets."""


async def search_web(query: str, num_results: int = 5) -> list[dict]:
    """Fetch web pages for a plain-language query, each with Exa highlights."""
    query = (query or "").strip()
    if not query:
        raise WebSearchError("A web search query is required.")
    api_key = os.getenv("EXA_API_KEY")
    if not api_key:
        raise WebSearchError("EXA_API_KEY is missing from the AI service environment.")
    try:
        async with AsyncExa(api_key) as exa:
            response = await exa.search(query, num_results=num_results,
                                        contents={"highlights": True})
    except Exception as error:
        logger.warning("Exa web search failed: %s", type(error).__name__)
        raise WebSearchError("Web search is unavailable. Please try again later.") from error
    results = [{"title": result.title or result.url, "url": result.url,
                "published_date": result.published_date,
                "highlights": result.highlights or []}
               for result in response.results]
    logger.info("Exa web search returned %s results", len(results))
    return results
