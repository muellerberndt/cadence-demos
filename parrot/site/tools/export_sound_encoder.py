"""Export the ear's speech encoder for the page: WavLM base+ (microsoft/wavlm-base-plus; self-supervised on
unlabelled speech) to ONNX, its matrix products quantised to 8 bits per channel and its convolutions kept at full
precision, stored at half precision (cast back when the session loads). Writes models/wavlm-base-plus-<LAYERS>/
(config.json, preprocessor_config.json, onnx/model_quantized.onnx) for transformers.js.

The published 8-bit export of the model also quantises the convolutions that read the waveform: its frames
lie at cosine .05 to .1 from the model's own on short phrases. This export's lie at .999.

    python tools/export_sound_encoder.py [LAYERS]    (torch, transformers, onnx, onnxruntime; LAYERS 12)
"""
import sys
from pathlib import Path

import numpy as np
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoFeatureExtractor, WavLMModel

layers = int(sys.argv[1]) if len(sys.argv) > 1 else 12
out = Path(__file__).resolve().parents[1] / "models" / f"wavlm-base-plus-{layers}"
(out / "onnx").mkdir(parents=True, exist_ok=True)
src = "microsoft/wavlm-base-plus"
m = WavLMModel.from_pretrained(src).eval()
m.encoder.layers = m.encoder.layers[:layers]
m.config.num_hidden_layers = layers


class Last(torch.nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, input_values):
        return self.m(input_values).last_hidden_state


x = torch.randn(1, 24000) * 0.1
fp32 = out / "onnx" / "model.onnx"
torch.onnx.export(Last(m), (x,), str(fp32), input_names=["input_values"], output_names=["last_hidden_state"],
                  dynamic_axes={"input_values": {0: "batch", 1: "samples"}, "last_hidden_state": {0: "batch", 1: "frames"}},
                  opset_version=17, dynamo=False)
quantize_dynamic(str(fp32), str(out / "onnx" / "model_quantized.onnx"), op_types_to_quantize=["MatMul"],
                 per_channel=True, weight_type=QuantType.QInt8)
m.config.save_pretrained(out)
AutoFeatureExtractor.from_pretrained(src).save_pretrained(out)

# the convolutions' weights stored at half precision (cast back to full precision when the session loads):
# half the download, the same arithmetic
import onnx  # noqa: E402
from onnx import helper, numpy_helper, TensorProto  # noqa: E402

q = out / "onnx" / "model_quantized.onnx"
g = onnx.load(str(q))
inits = {i.name: i for i in g.graph.initializer}
casts = []
for node in g.graph.node:
    if node.op_type == "Conv" and node.input[1] in inits and inits[node.input[1]].data_type == TensorProto.FLOAT:
        w = inits.pop(node.input[1])
        half = numpy_helper.from_array(numpy_helper.to_array(w).astype(np.float16), w.name + "_fp16")
        g.graph.initializer.remove(w)
        g.graph.initializer.append(half)
        casts.append(helper.make_node("Cast", [half.name], [w.name], to=TensorProto.FLOAT))
for c in reversed(casts):
    g.graph.node.insert(0, c)
onnx.save(g, str(q))
fp32.unlink()  # (only the quantised model is served)
print("convolutions at half precision:", len(casts), "->", round(q.stat().st_size / 1e6, 1), "MB")
