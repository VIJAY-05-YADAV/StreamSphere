from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import List, Optional
from collections import defaultdict

app = FastAPI(title="StreamSphere Recommendation & Media Service", version="1.0.0")

class WatchEvent(BaseModel):
    content_id: str
    category: str
    seconds: int = Field(ge=0, le=86400)

class RecommendRequest(BaseModel):
    history: List[WatchEvent] = []
    catalog: List[dict] = []
    limit: int = Field(default=8, ge=1, le=30)

class MediaMetadataRequest(BaseModel):
    filename: str
    mime_type: str
    size_bytes: int = Field(gt=0, le=2_000_000_000)

@app.get("/health")
def health():
    return {"status":"ok","service":"recommendations"}

@app.post("/recommendations")
def recommendations(payload: RecommendRequest):
    scores = defaultdict(int)
    watched = {event.content_id for event in payload.history}
    for event in payload.history:
        scores[event.category.lower()] += max(1, event.seconds // 30)
    ranked = []
    for item in payload.catalog:
        if item.get("id") in watched:
            continue
        category = str(item.get("category", "")).lower()
        ranked.append((scores[category], item))
    # Cold-start fallback: popularity proxy, then stable title ordering.
    if not payload.history:
        ranked = [(0, item) for item in payload.catalog]
    ranked.sort(key=lambda pair: (-pair[0], str(pair[1].get("title", ""))))
    return {"items":[item for _, item in ranked[:payload.limit]], "strategy":"personalized" if payload.history else "trending_fallback"}

@app.post("/media/validate")
def validate_media(payload: MediaMetadataRequest):
    allowed = {"video/mp4", "video/webm", "video/quicktime"}
    if payload.mime_type not in allowed:
        raise HTTPException(status_code=415, detail="Unsupported media type")
    return {"valid":True,"filename":payload.filename,"size_bytes":payload.size_bytes,"thumbnail":"thumbnail-placeholder","transcoding":"sandbox-adapter"}

@app.post("/analytics/summary")
def analytics(events: List[WatchEvent]):
    total = sum(e.seconds for e in events)
    categories = defaultdict(int)
    for event in events:
        categories[event.category] += event.seconds
    return {"event_count":len(events),"total_watch_seconds":total,"category_seconds":dict(categories)}
