# Voz.AI: text encoder FLUX.3 Image Klein dari file GGUF Qwen3-VL-4B (hanya bagian teks).
#
# FLUX.3 memakai Qwen3-VL-4B sebagai text encoder, tapi hanya bagian bahasanya. File GGUF teks (misal
# Qwen3-VL-4B-Instruct-Q4_K_M.gguf dari unsloth) tidak membawa menara penglihatan, sehingga ComfyUI mengenalinya
# sebagai Qwen3-4B biasa dan memasangnya ke text encoder yang salah (keluaran 2560, padahal FLUX.3 butuh 20480).
# Node ini memuat GGUF lewat ComfyUI-GGUF, menandainya sebagai Qwen3-VL-4B, lalu ComfyUI memasang text encoder FLUX.3.
# Bobot penglihatan yang tidak ada memang tidak dipakai FLUX.3.

import torch

import comfy.sd
import folder_paths
import nodes

_TANDA = "vozai.flux3_te"
_deteksi_asli = comfy.sd.detect_te_model


def _deteksi(sd):
    if _TANDA in sd:
        return comfy.sd.TEModel.QWEN3VL_4B
    return _deteksi_asli(sd)


_deteksi.vozai = True
if not getattr(comfy.sd.detect_te_model, "vozai", False):
    comfy.sd.detect_te_model = _deteksi


class CLIPLoaderGGUFFlux3:
    @classmethod
    def INPUT_TYPES(cls):
        try:
            files = folder_paths.get_filename_list("clip_gguf")
        except Exception:
            files = []
        return {"required": {"clip_name": (sorted(files),)}}

    RETURN_TYPES = ("CLIP",)
    FUNCTION = "load_clip"
    CATEGORY = "bootleg"
    TITLE = "CLIPLoader FLUX.3 (GGUF Qwen3-VL)"

    def load_clip(self, clip_name):
        dasar = nodes.NODE_CLASS_MAPPINGS.get("CLIPLoaderGGUF")
        if dasar is None:
            raise RuntimeError("Node ComfyUI-GGUF belum terpasang.")
        loader = dasar()
        path = folder_paths.get_full_path("clip", clip_name)
        data = loader.load_data([path])
        data[0][_TANDA] = torch.zeros(1)
        return (loader.load_patcher([path], comfy.sd.CLIPType.FLUX3, data),)


NODE_CLASS_MAPPINGS = {"CLIPLoaderGGUFFlux3": CLIPLoaderGGUFFlux3}
NODE_DISPLAY_NAME_MAPPINGS = {"CLIPLoaderGGUFFlux3": "CLIPLoader FLUX.3 (GGUF Qwen3-VL)"}
