import logging

from fastapi import FastAPI

from app.rag_routes import router as rag_router
from app.whatsapp import router as whatsapp_router

logging.basicConfig(level=logging.INFO)
app = FastAPI(title="AI Real Estate Service", version="0.1.0")
app.include_router(rag_router)
app.include_router(whatsapp_router)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "ai-service"}
