# -*- coding: utf-8 -*-
"""Generate packages/data data files (levels.json, glyphs.json, collection.json)."""
import json, random
import paths
import build_levels as B
import build_data as D

CHAPTERS = [
    ('怀旧老梗', [
        ('鸡你太美', '2019 · 只因你太美'),
        ('奥利给', '2019 · 加油打气口头禅'),
        ('蓝瘦香菇', '2016 · 难受想哭的方言谐音'),
        ('真香定律', '2018 · 王境泽真香名场面'),
    ]),
    ('互联网嘴替', [
        ('疯狂星期四', '肯德基疯狂星期四文案梗'),
        ('雨女无瓜', '2019 · 与你无关的方言谐音'),
        ('耗子尾汁', '2020 · 好自为之的方言谐音'),
        ('不讲武德', '2020 · 马保国语录'),
    ]),
    ('热梗速递', [
        ('尊嘟假嘟', '2023 · 真嘟假嘟谐音'),
        ('泰裤辣', '2023 · 太酷啦谐音'),
        ('显眼包', '2023 · 爱出风头的人'),
        ('绝绝子', '2021 · 夸赞口头禅'),
    ]),
]

EXTRA_DAILY = [
    ('精神内耗', '2022 · 想太多'),
    ('打工人', '2020 · 打工人的自嘲'),
    ('干饭人', '2020 · 干饭人，干饭魂'),
    ('破防了', '2021 · 心理防线被突破'),
    ('我太难了', '2019 · 无奈的感叹'),
    ('整活', '2020 · 搞点节目效果'),
    ('内卷', '2020 · 过度竞争'),
    ('躺平', '2021 · 不再挣扎'),
    ('家人们', '2020 · 直播开场称呼'),
]

# components that are structures rather than everyday characters
RADICALS = set('亻刂冂丷亼氺肀彐耂疋疒衤彳纟艹冫宀冖亠阝辶扌氵犭饣礻攵罒囗厶勹尢尙耒龹㔾乚乂卄丄丩卩廾')

def alt_runs(alt):
    return [list(x) for x in alt] if isinstance(alt[0], tuple) else [list(alt)]

def main():
    levels = []
    chapter_index = []
    glyphs = {}
    collection = {}
    daily_pool = []

    def add_level(phrase, note, chapter):
        ans, hs, _ = D.build_level(phrase)
        answers = []
        for ch, v in ans.items():
            answers.append({'c': ch, 'p': D.pinyin_of(ch), 'a': [alt_runs(a) for a in v['alts']]})
        rng = random.Random(phrase)
        roots = [a for a in answers if a['c'] in phrase]
        others = [a for a in answers if a['c'] not in phrase]
        rng.shuffle(others)
        answers = others + roots
        for ch in phrase:
            if ch not in glyphs:
                g = B.GFX[ch]
                glyphs[ch] = {
                    's': g['strokes'],
                    'm': [[[int(round(x)), int(round(y))] for x, y in m] for m in g['medians']],
                    'n': len(g['strokes']),
                }
        for ch, v in ans.items():
            meta = collection.setdefault(ch, {
                'p': D.pinyin_of(ch),
                'r': 'radical' if ch in RADICALS else 'common',
                'from': v['src'],
                'levels': [],
            })
            if phrase not in meta['levels']:
                meta['levels'].append(phrase)
            g = B.DIC.get(ch, {}).get('definition')
            if g and 'g' not in meta:
                meta['g'] = g[:80]
        lv = {'id': phrase, 'phrase': phrase, 'note': note, 'chapter': chapter, 'chars': list(phrase), 'answers': answers}
        levels.append(lv)
        return lv

    for ci, (cname, items) in enumerate(CHAPTERS, 1):
        ids = []
        for phrase, note in items:
            add_level(phrase, note, cname)
            ids.append(phrase)
        chapter_index.append({'name': cname, 'levels': ids})
    for phrase, note in EXTRA_DAILY:
        add_level(phrase, note, '每日加练')
    for lv in levels:
        daily_pool.append(lv['id'])

    out = {
        'levels.json': {'chapters': chapter_index, 'levels': levels, 'dailyPool': daily_pool},
        'glyphs.json': glyphs,
        'collection.json': collection,
    }
    paths.OUT.mkdir(parents=True, exist_ok=True)
    for name, obj in out.items():
        with open(paths.OUT / name, 'w', encoding='utf-8') as f:
            json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    print('levels', len(levels), 'glyphs', len(glyphs), 'collection', len(collection))
    for lv in levels:
        print('  %-6s %2d answers  %s' % (lv['phrase'], len(lv['answers']), lv['chapter']))

if __name__ == '__main__':
    main()
