from fastapi import APIRouter

from ..schemas import AnalysisRequest, BatchPredictRequest, BootstrapRequest, FlowIn, TrainRequest
from ..services import analysis

router = APIRouter(tags=["model"])


@router.get("/model/status")
def status():
    return analysis.model_status()


@router.get("/model/metrics")
def metrics():
    return analysis.model_metrics()


@router.post("/model/train")
def train(req: TrainRequest):
    return analysis.train(req.model_dump())


@router.post("/demo/bootstrap")
def bootstrap(req: BootstrapRequest = BootstrapRequest()):
    """Create the synthetic dataset, train the model and analyse it."""
    return analysis.bootstrap(req.force)
