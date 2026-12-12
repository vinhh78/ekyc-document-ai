import time
from pathlib import Path
import torch
import torchvision.models as models
import onnxruntime as ort


class ModelBenchmarker:
    """Runs PyTorch FP32 vs ONNX Runtime CPU inference latency benchmark on ResNet-50."""

    def __init__(self, onnx_path="data/resnet50.onnx"):
        self.onnx_path = Path(onnx_path)
        self.onnx_path.parent.mkdir(parents=True, exist_ok=True)
        self.pt_model = None
        self.ort_session = None

    def _ensure_models(self):
        if self.pt_model is None:
            self.pt_model = models.resnet50(
                weights=models.ResNet50_Weights.DEFAULT
            ).eval()

        if not self.onnx_path.exists():
            dummy = torch.randn(1, 3, 224, 224)
            torch.onnx.export(
                self.pt_model,
                dummy,
                str(self.onnx_path),
                input_names=["input"],
                output_names=["output"],
                opset_version=14,
            )

        if self.ort_session is None:
            self.ort_session = ort.InferenceSession(
                str(self.onnx_path),
                providers=["CPUExecutionProvider"],
            )

    def run(self, runs=20):
        runs = max(5, min(int(runs), 100))
        self._ensure_models()

        dummy_input = torch.randn(1, 3, 224, 224)
        np_input = dummy_input.numpy()

        # Warmup
        for _ in range(3):
            with torch.no_grad():
                _ = self.pt_model(dummy_input)
            _ = self.ort_session.run(None, {"input": np_input})

        t0 = time.perf_counter()
        with torch.no_grad():
            for _ in range(runs):
                _ = self.pt_model(dummy_input)
        pt_avg_ms = ((time.perf_counter() - t0) / runs) * 1000.0

        t0 = time.perf_counter()
        for _ in range(runs):
            _ = self.ort_session.run(None, {"input": np_input})
        ort_avg_ms = ((time.perf_counter() - t0) / runs) * 1000.0

        speedup = pt_avg_ms / ort_avg_ms if ort_avg_ms > 0 else 0.0
        return {
            "model": "ResNet-50 (FP32, 224x224)",
            "provider": "CPUExecutionProvider",
            "runs": runs,
            "pytorch_ms": round(pt_avg_ms, 2),
            "onnx_ms": round(ort_avg_ms, 2),
            "pytorch_fps": round(1000.0 / pt_avg_ms, 2) if pt_avg_ms > 0 else 0.0,
            "onnx_fps": round(1000.0 / ort_avg_ms, 2) if ort_avg_ms > 0 else 0.0,
            "speedup": round(speedup, 2),
        }
