# -*- coding: utf-8 -*-
"""Generate answer tables (stroke subsets) for a phrase.

Pipeline: IDS recursive expansion -> contiguous stroke ranges (ordered by stroke count)
-> glyph-shape verification (dilated F1 >= 0.70) -> manual BLOCK list from review sheets
-> horizontal-stroke rules for 一 / 二 / 三.
"""
import itertools
from pypinyin import lazy_pinyin
import build_levels as B
import verify_glyph as V

GFX, DIC, IDS, YB = B.GFX, B.DIC, B.IDS, B.YB
SRC_RANK = {'cjkvi': 1, 'yibai': 0, 'mkh': 0}
PREFER_BASE = ('cjkvi', 'mkh')
PREFER_ALL = ('cjkvi', 'mkh', 'yibai')

STOP = set('丨丶丿乀乁亅乛丶丿乀乁亅乛㇀㇁㇂㇃㇄㇅㇆㇇㇈㇉㇊㇋㇌㇍㇎㇏㇐㇑㇒㇓㇔㇕㇖㇗㇘㇙㇚㇛')
THRESH = 0.70
# archaic variants that confuse players (丄/丅 = variants of 上/下)
STOP |= set('丄丅')
PY_FIX = {'氺': 'shuǐ', '丷': 'bā'}

# (big char, claimed component) rejected after inspecting rendered stroke subsets
# (tools/contact_sheet.py renders the review images).
BLOCK = {
    # original 6 phrases
    ('奥', '宀'), ('奥', '冖'),
    ('裤', '七'), ('辣', '木'),
    ('尊', '兀'), ('尊', '日'), ('尊', '口'), ('尊', '冂'),
    ('泰', '水'), ('给', '一'),
    # second review round (21-phrase pool)
    ('星', '口'), ('四', '一'), ('四', '囗'),
    ('期', '二'), ('星', '二'), ('狂', '二'), ('耗', '二'), ('尾', '二'),
    ('德', '一'), ('武', '止'), ('武', '上'), ('德', '口'), ('德', '二'),
    ('讲', '二'), ('武', '二'), ('眼', '口'), ('显', '口'), ('显', '二'),
    ('神', '口'), ('精', '二'), ('神', '二'), ('整', '木'), ('整', '上'),
    ('卷', '二'), ('香', '口'), ('律', '二'), ('真', '二'), ('香', '二'), ('定', '二'),
    ('瓜', '厶'),
    # third review round (yi-bai expanded candidates)
    ('瘦', '囗'), ('雨', '冫'), ('德', '囗'),
}

def is_radical_block(ch):
    return 0x2E80 <= ord(ch) <= 0x2FDF

def scount(ch):
    return B.scount(ch) if ch else None

def count_of(node):
    if isinstance(node, str):
        return scount(node)
    cs = [count_of(k) for k in node[1:]]
    if any(c is None for c in cs):
        return None
    return sum(cs)

def _count_known(node):
    if isinstance(node, str):
        return scount(node) or 0
    return sum(_count_known(k) for k in node[1:])

def _expand_node(node, depth, seen):
    """Replace leaves missing from graphics.txt with their own yi-bai IDS when possible."""
    if isinstance(node, str):
        if node in GFX:
            return node
        if depth > 0 and node in YB and node not in seen:
            for s in YB[node]:
                try:
                    n2 = B.parse_ids(s)
                except Exception:
                    continue
                if isinstance(n2, str):
                    continue
                r = _expand_node(n2, depth - 1, seen | {node})
                if _count_known(r) > 0:
                    return r
        return node
    return (node[0],) + tuple(_expand_node(k, depth, seen) for k in node[1:])

def _ser(node):
    if isinstance(node, str):
        return node
    return node[0] + ''.join(_ser(k) for k in node[1:])

_YB_EXP = {}
def yibai_candidates(ch):
    if ch not in _YB_EXP:
        res = []
        for s in YB.get(ch, []):
            try:
                node = B.parse_ids(s)
            except Exception:
                continue
            e = s if isinstance(node, str) else _ser(_expand_node(node, 3, {ch}))
            if e and e not in res:
                res.append(e)
        _YB_EXP[ch] = res
    return _YB_EXP[ch]

def candidates(ch):
    out = [('cjkvi', s) for s in IDS.get(ch, [])]
    d = DIC.get(ch, {}).get('decomposition')
    if d:
        out.append(('mkh', d))
    return out

def candidates_all(ch):
    # order matters for ties: baseline sources first, yi-bai last
    return candidates(ch) + [('yibai', s) for s in yibai_candidates(ch)]

def score_decomp(ch, s):
    try:
        n = B.parse_ids(s)
    except Exception:
        return None
    if isinstance(n, str):
        return None
    lv = B.leaves(n)
    if ch in lv:
        return None
    sc = scount(ch)
    sizes = [scount(l) for l in lv]
    if all(x is not None for x in sizes) and sum(sizes) == sc:
        return 100, n
    if any(x is None for x in sizes) and sum(x for x in sizes if x is not None) == sc:
        return 60, n
    if any(x is None for x in sizes) and sum(x for x in sizes if x is not None) < sc:
        return 40, n
    return None

def choose_decomp(ch, prefer=PREFER_BASE, cands=None):
    best = None
    for src, s in (cands or candidates)(ch):
        r = score_decomp(ch, s)
        if not r:
            continue
        score, n = r
        rank = (score, -prefer.index(src) if src in prefer else -9)
        if best is None or rank > best[0]:
            best = (rank, src, s, n)
    if best is None:
        return None
    return best[1], best[2], best[3]

def child_ranges(node, start, count):
    kids = node[1:]
    cs = [count_of(k) for k in kids]
    if all(c is not None for c in cs) and sum(cs) == count:
        out = []; cur = start
        for k, c in zip(kids, cs):
            out.append((k, cur, c)); cur += c
        return out
    unk = [i for i, c in enumerate(cs) if c is None]
    if len(unk) == 1 and unk[0] in (0, len(kids) - 1):
        rem = count - sum(c for c in cs if c is not None)
        if rem > 0:
            vals = [rem if i == unk[0] else cs[i] for i in range(len(kids))]
            out = []; cur = start
            for k, c in zip(kids, vals):
                out.append((k, cur, c)); cur += c
            return out
    return None

SIM_CACHE = {}
def sim(big, idxs, comp):
    key = (big, tuple(idxs), comp)
    if key not in SIM_CACHE:
        SIM_CACHE[key] = V.similarity(big, idxs, comp)
    return SIM_CACHE[key]

def walk(big, node, start, count, depth, trail, src, out, meta, maxdepth=5, cands=None, prefer=PREFER_BASE):
    cr = child_ranges(node, start, count)
    if cr is None:
        return
    for kid, st, c in cr:
        if not isinstance(kid, str):
            walk(big, kid, st, c, depth, trail, src, out, meta, maxdepth, cands, prefer)
            continue
        label = kid
        if not label or label in ('？', '?', '①', '②') or label in trail:
            continue
        if scount(label) is None or scount(label) != c or c <= 0 or label not in GFX:
            continue
        if label in STOP or is_radical_block(label):
            continue
        if (big, label) in BLOCK:
            continue
        s_val = sim(big, range(st, st + c), label)
        meta.setdefault('scores', {})[(label, st, c)] = round(s_val, 2)
        if s_val < THRESH:
            continue
        out.setdefault(label, set()).add((st, c))
        parent_char = trail[-1]
        meta.setdefault('parents', {})[(label, st, c)] = parent_char
        if depth + 1 >= maxdepth:
            continue
        ch_choice = choose_decomp(label, prefer=prefer, cands=cands)
        if ch_choice is None:
            continue
        src2, seq2, n2 = ch_choice
        walk(big, n2, st, c, depth + 1, trail + (label,), src2, out, meta, maxdepth, cands, prefer)

def pinyin_of(ch):
    if ch in PY_FIX:
        return PY_FIX[ch]
    d = DIC.get(ch, {}).get('pinyin')
    if d:
        return d[0]
    r = lazy_pinyin(ch)
    return r[0] if r else ''

def stroke_features(g):
    """Classify simple horizontal strokes from medians (x grows, little vertical drift)."""
    res = []
    for i, pts in enumerate(g['medians']):
        x0, y0 = pts[0]; x1, y1 = pts[-1]
        dx, dy = x1 - x0, y1 - y0
        pl = sum(((pts[k+1][0]-pts[k][0])**2 + (pts[k+1][1]-pts[k][1])**2) ** 0.5 for k in range(len(pts)-1))
        simple_h = dx > 0 and abs(dy) <= 0.22 * abs(dx) and pl <= 1.25 * abs(dx) and dx >= 40
        res.append({'dx': round(dx, 1), 'dy': round(dy, 1), 'len': round(pl, 1), 'h': simple_h})
    return res

def _collect(phrase, cands_fn, prefer, maxdepth=5):
    chars = list(phrase)
    answers = {}
    for ci, ch in enumerate(chars):
        n = scount(ch)
        if n is None:
            raise ValueError('no stroke data for %r in phrase %r' % (ch, phrase))
        answers.setdefault(ch, {'alts': set(), 'src': '本字'})
        answers[ch]['alts'].add((ci, 0, n))
        cands = []
        for src, s in cands_fn(ch):
            r = score_decomp(ch, s)
            if not r:
                continue
            score, node = r
            out = {}; meta = {}
            walk(ch, node, 0, n, 0, (ch,), src, out, meta, maxdepth, cands=cands_fn, prefer=prefer)
            cands.append((len(out), SRC_RANK.get(src, 0), src, s, out, meta))
        if not cands:
            continue
        cands.sort(key=lambda t: (t[0], t[1]), reverse=True)
        cnt, _, src, s, out, meta = cands[0]
        for label, ranges in out.items():
            for (st, c) in ranges:
                parent = meta['parents'][(label, st, c)]
                answers.setdefault(label, {'alts': set(), 'src': '%s>%s' % (parent, label)})
                answers[label]['alts'].add((ci, st, c))
    hstrokes = []
    for ci, ch in enumerate(chars):
        hs = [i for i, f in enumerate(stroke_features(GFX[ch])) if f['h']]
        hstrokes.append(hs)
        for i in hs:
            answers.setdefault('一', {'alts': set(), 'src': '笔画'})['alts'].add((ci, i, 1))
        for k in (2, 3):
            for combo in itertools.combinations(hs, k):
                key = '二' if k == 2 else '三'
                answers.setdefault(key, {'alts': set(), 'src': '笔画'})['alts'].add(tuple((ci, i, 1) for i in combo))
    return answers, hstrokes

def build_level(phrase, maxdepth=5):
    """Return (answers, horizontal_strokes_per_char, details).

    Two passes are merged: the baseline sources (cjkvi + makemeahanzi) keep the
    existing table, and the yi-bai IDS pass (with variant-leaf expansion) adds
    the components it can verify. answers: {label: {'alts': set, 'src': str}}
    where an alt is (ci, st, c) or a tuple of them.
    """
    base, hstrokes = _collect(phrase, candidates, PREFER_BASE, maxdepth)
    full, _ = _collect(phrase, candidates_all, PREFER_ALL, maxdepth)
    answers = base
    for label, v in full.items():
        if label not in answers:
            answers[label] = {'alts': set(v['alts']), 'src': v['src']}
        else:
            answers[label]['alts'] |= v['alts']
    details = []
    for label, v in answers.items():
        for alt in v['alts']:
            runs = alt if isinstance(alt[0], tuple) else (alt,)
            for (ci, st, c) in runs:
                details.append({'label': label, 'ci': ci, 'st': st, 'c': c, 'src': v['src']})
    return answers, hstrokes, details

if __name__ == '__main__':
    import sys
    for ph in sys.argv[1:] or ['鸡你太美']:
        ans, hs, _ = build_level(ph)
        print(ph, len(ans), ' '.join(ans.keys()))
