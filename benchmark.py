import time
import torch
import torchvision.models as models
import onnxruntime as ort

dummy_input = torch.randn(1, 3, 224, 224)
pt_model = models.resnet50(weights=models.ResNet50_Weights.DEFAULT).eval()

onnx_path = "resnet50.onnx"
torch.onnx.export(
    pt_model,
    dummy_input,
    onnx_path,
    input_names=["input"],
    output_names=["output"],
    opset_version=14
)

ort_session = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
np_input = dummy_input.numpy()

for _ in range(10):
    with torch.no_grad():
        _ = pt_model(dummy_input)
    _ = ort_session.run(None, {"input": np_input})

runs = 100
t0 = time.perf_counter()
with torch.no_grad():
    for _ in range(runs):
        _ = pt_model(dummy_input)
pt_avg = ((time.perf_counter() - t0) / runs) * 1000

t0 = time.perf_counter()
for _ in range(runs):
    _ = ort_session.run(None, {"input": np_input})
ort_avg = ((time.perf_counter() - t0) / runs) * 1000

print(f"PyTorch FP32 Latency : {pt_avg:.2f} ms")
print(f"ONNX Runtime Latency : {ort_avg:.2f} ms")
print(f"Speedup Factor       : {pt_avg / ort_avg:.2f}x")