from fastapi import APIRouter

from ..core.config import get_settings
from ..services import analysis

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    s = get_settings()
    return {"status": "ok", "service": "CYBERNEXUS 2.0", "model": analysis.model_status(),
            "limits": {"max_upload_mb": s.max_upload_mb, "max_batch_flows": s.max_batch_flows}}
