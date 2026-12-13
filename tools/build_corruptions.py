"""Render each domain's example image at every corruption severity of the main experiment.

    PYTHONPATH=~/Repository/deepbench/src ~/Repository/deepbench/.venv/bin/python tools/build_corruptions.py

Reads the severity grid from data/curves.json (run tools/build_data.py first) and applies DeepBench's
own corruption functions (deepbench.augmentation.image_methods), as the benchmark does: the image is
resized to the 224 x 224 model input with area interpolation first, then corrupted. Randomized
corruptions (noise, rain, shadow, clouds, perspective) are seeded per image, so a rebuild is stable.
Writes assets/corruptions/<domain>/<corruption>_<index>.jpg.
"""

import json
import os
import time

import cv2
import numpy as np

from deepbench.augmentation.image_methods.brightness import Brightness
from deepbench.augmentation.image_methods.cloud_generator import CloudGenerator
from deepbench.augmentation.image_methods.contrast import Contrast
from deepbench.augmentation.image_methods.gaussian_blur import GaussianBlur
from deepbench.augmentation.image_methods.gaussian_noise import GaussianNoise
from deepbench.augmentation.image_methods.global_colour_shift import GlobalColourShift
from deepbench.augmentation.image_methods.grid_distortion import GridDistortion
from deepbench.augmentation.image_methods.grid_elastic_deform import GridElasticDeformation
from deepbench.augmentation.image_methods.image_flip import ImageFlip
from deepbench.augmentation.image_methods.image_rotation import ImageRotation
from deepbench.augmentation.image_methods.motion_blur import MotionBlur
from deepbench.augmentation.image_methods.perspective_transform import PerspectiveTransformation
from deepbench.augmentation.image_methods.rain import Rain
from deepbench.augmentation.image_methods.salt_pepper_noise import SaltPepperNoise
from deepbench.augmentation.image_methods.shadow import Shadow

ROOT = os.path.join(os.path.dirname(__file__), "..")
CLASSES = {c.__name__: c for c in [
    Brightness, CloudGenerator, Contrast, GaussianBlur, GaussianNoise, GlobalColourShift,
    GridDistortion, GridElasticDeformation, ImageRotation, MotionBlur, PerspectiveTransformation,
    Rain, SaltPepperNoise, Shadow]}
FLIP = {0: None, 1: "horizontal", 2: "vertical"}  # paper/analysis.py: 1 horizontal, 2 vertical


def corrupt(img, key, value):
    if value == 0:
        return img
    if key == "Flip":
        return ImageFlip.apply(img, FLIP[value])
    return CLASSES[key].apply(img, value)


def main():
    with open(os.path.join(ROOT, "data", "curves.json")) as f:
        curves = json.load(f)
    jobs = [(d["key"], c["key"], i, v) for d in curves["domains"] for c in d["corruptions"]
            for i, v in enumerate(c["values"])]
    t0 = time.time()
    for n, (dom, key, i, value) in enumerate(jobs, 1):
        src = cv2.imread(os.path.join(ROOT, "assets", "img", "domains", f"{dom}_1.jpg"))
        rgb = cv2.resize(cv2.cvtColor(src, cv2.COLOR_BGR2RGB), (224, 224), interpolation=cv2.INTER_AREA)
        np.random.seed(i)
        out = np.ascontiguousarray(corrupt(rgb, key, value)).astype(np.uint8)
        path = os.path.join(ROOT, "assets", "corruptions", dom, f"{key}_{i}.jpg")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        cv2.imwrite(path, cv2.cvtColor(out, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 80])
        if n % 100 == 0 or n == len(jobs):
            el = time.time() - t0
            print(f"  {n}/{len(jobs)} images, {el:.0f}s, ETA {el / n * (len(jobs) - n):.0f}s", flush=True)
    print(f"done: {len(jobs)} images for {len(curves['domains'])} domains")


if __name__ == "__main__":
    main()
