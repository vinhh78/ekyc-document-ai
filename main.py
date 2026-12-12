import asyncio
import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from src.card_aligner import CardAligner
from src.ocr_extractor import DocumentExtractor
from src.face_verifier import FaceVerifier
from src.identity_store import IdentityStore
from src.benchmarker import ModelBenchmarker

app = FastAPI(title="eKYC & Document AI System")

aligner = CardAligner()
extractor = DocumentExtractor()
verifier = FaceVerifier(threshold=0.45)
identity_store = IdentityStore()
benchmarker = ModelBenchmarker()

app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
async def serve_ui():
    return FileResponse("static/index.html")


def decode_image(file_bytes):
    nparr = np.frombuffer(file_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid image format")
    return img


@app.post("/api/verify")
async def verify_ekyc(
    card_image: UploadFile = File(...),
    selfie_image: UploadFile = File(...)
):
    card_bgr = decode_image(await card_image.read())
    selfie_bgr = decode_image(await selfie_image.read())

    aligned_card, aligned_b64, contour_found = aligner.align(card_bgr)
    parsed_info, raw_lines = extractor.extract(aligned_card)
    verify_result = verifier.verify(aligned_card, selfie_bgr)

    selfie_emb = verify_result.pop("selfie_embedding", None)
    duplicate_info = identity_store.check_duplicate(
        selfie_emb,
        current_id_number=parsed_info.get("id_number"),
    )

    registered_now = False
    if verify_result.get("matched") and selfie_emb is not None:
        registered_now = identity_store.register(
            id_number=parsed_info.get("id_number"),
            full_name=parsed_info.get("full_name"),
            dob=parsed_info.get("dob"),
            embedding=selfie_emb,
        )
        duplicate_info["total_registered"] = len(identity_store.records)
    duplicate_info["registered_now"] = registered_now

    display_card_b64 = verify_result["annotated_card"] if verify_result["annotated_card"] else aligned_b64

    return {
        "alignment": {
            "image": display_card_b64,
            "contour_detected": contour_found
        },
        "document_ai": {
            "fields": parsed_info,
            "raw_lines": raw_lines
        },
        "ekyc": verify_result,
        "identity_check": duplicate_info,
    }


@app.post("/api/liveness-check")
async def liveness_check(
    image: UploadFile = File(...),
    challenge: str = Form("center"),
):
    frame_bgr = decode_image(await image.read())
    return verifier.check_liveness_pose(frame_bgr, challenge=challenge)


@app.get("/api/identities")
async def list_identities():
    return {
        "total": len(identity_store.records),
        "records": identity_store.list_public(),
    }


@app.delete("/api/identities")
async def clear_identities():
    identity_store.clear()
    return {"cleared": True, "total": 0}


@app.post("/api/benchmark")
async def run_benchmark(runs: int = 20):
    return await asyncio.to_thread(benchmarker.run, runs)



@app.post("/api/liveness-check")
async def liveness_check(
    image: UploadFile = File(...),
    challenge: str = Form("center"),
):
    frame_bgr = decode_image(await image.read())
    return verifier.check_liveness_pose(frame_bgr, challenge=challenge)


@app.get("/api/identities")
async def list_identities():
    return {
        "total": len(identity_store.records),
        "records": identity_store.list_public(),
    }


@app.delete("/api/identities")
async def clear_identities():
    identity_store.clear()
    return {"cleared": True, "total": 0}


@app.post("/api/benchmark")
async def run_benchmark(runs: int = 20):
    return await asyncio.to_thread(benchmarker.run, runs)