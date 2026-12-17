import importlib.util
from pathlib import Path
from fastapi import APIRouter

router = APIRouter()


def _load_subrouter(filename: str) -> APIRouter:
    file_path = Path(__file__).resolve().parent / "routers" / filename
    spec = importlib.util.spec_from_file_location(
        f"korean_exam_{filename[:-3]}", file_path
    )
    if spec is None or spec.loader is None:
        raise RuntimeError(f"서브 라우터 파일을 찾을 수 없습니다: {file_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.router


router.include_router(_load_subrouter("admin_bank.py"))
router.include_router(_load_subrouter("papers.py"))
router.include_router(_load_subrouter("attempts.py"))