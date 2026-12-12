# eKYC Identity Verification & Document AI Pipeline

An end-to-end Computer Vision and Document AI system that performs perspective card alignment, Vietnamese OCR field extraction, and ONNX-accelerated biometric face verification.

## Architecture Pipeline

```text
[Raw Card & Selfie]
       │
       ├──► OpenCV Canny Edge + 4-Point Perspective Warp (856x540)
       │         │
       │         ├──► PaddleOCR (vi) + Regex Parser ──► Structured JSON Fields
       │         │
       │         └──► InsightFace (ONNX Runtime) ─────┐
       │                                              ├──► Cosine Similarity ──► Match Decision
       └──────────► InsightFace (ONNX Runtime) ───────┘