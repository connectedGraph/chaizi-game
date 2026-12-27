# -*- coding: utf-8 -*-
"""Load the open datasets (make-me-a-hanzi + cjkvi-ids) and parse IDS strings."""
import json, re
import paths

GFX = {}
DIC = {}
IDS = {}

for _line in open(paths.DICTIONARY, encoding='utf-8'):
    if _line.strip():
        _o = json.loads(_line); DIC[_o['character']] = _o
for _line in open(paths.GRAPHICS, encoding='utf-8'):
    if _line.strip():
        _o = json.loads(_line); GFX[_o['character']] = _o
for _line in open(paths.IDS_FILE, encoding='utf-8'):
    if _line.startswith('#') or not _line.strip():
        continue
    _p = _line.rstrip('\n').split('\t')
    if len(_p) < 3:
        continue
    IDS.setdefault(_p[1], []).append(_p[2])
    if len(_p) > 3 and _p[3]:
        IDS[_p[1]].append(_p[3])

IDC2 = set('⿰⿱⿴⿵⿶⿷⿸⿹⿺⿻')
IDC3 = set('⿲⿳')
ALL_IDC = IDC2 | IDC3

def parse_ids(s):
    """Parse an IDS string (annotations in [] stripped) into nested tuples; leaves are chars."""
    s = re.sub(r'\[[^\]]*\]', '', s).strip()
    pos = [0]
    def rec():
        if pos[0] >= len(s):
            raise ValueError('eof')
        c = s[pos[0]]; pos[0] += 1
        if c in IDC2:
            return (c, rec(), rec())
        if c in IDC3:
            return (c, rec(), rec(), rec())
        return c
    node = rec()
    if pos[0] != len(s):
        raise ValueError('trailing: ' + s[pos[0]:])
    return node

def scount(ch):
    return len(GFX[ch]['strokes']) if ch in GFX else None

def leaves(node):
    if isinstance(node, str):
        return [node]
    return [x for c in node[1:] for x in leaves(c)]

YB = {}
for _line in open(paths.YIBAI_IDS, encoding='utf-8'):
    if not _line.strip():
        continue
    _p = _line.rstrip('\n').split('\t')
    if len(_p) < 2:
        continue
    for _col in _p[1:]:
        for _entry in _col.split(';'):
            _s = re.sub(r'\([^)]*\)', '', _entry).strip()
            if not _s or '#' in _s:
                continue
            _toks = []; _i = 0
            while _i < len(_s):
                _c = _s[_i]
                if _c in '. {}':
                    _i += 1; continue
                _toks.append(_c); _i += 1
                while _i < len(_s) and 'a' <= _s[_i] <= 'z':
                    _i += 1
            _seq = ''.join(_toks)
            if len(_seq) <= 1:
                continue
            try:
                parse_ids(_seq)
            except Exception:
                continue
            YB.setdefault(_p[0], []).append(_seq)

