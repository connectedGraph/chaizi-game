# -*- coding: utf-8 -*-
"""Shared paths for the offline level pipeline."""
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
CACHE = TOOLS / '.cache'
REVIEW = TOOLS / 'review'
OUT = ROOT / 'packages' / 'data' / 'data'

DICTIONARY = CACHE / 'dictionary.txt'
GRAPHICS = CACHE / 'graphics.txt'
IDS_FILE = CACHE / 'ids.txt'
YIBAI_IDS = CACHE / 'ids_lv1.txt'
