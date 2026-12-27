# 数据来源与许可

`packages/data/data/*.json` 由 `tools/` 管线从以下上游数据生成，原始文件不随仓库分发，由 `tools/fetch_data.sh` 下载。

| 上游 | 文件 | 许可原文 | 用途 |
| --- | --- | --- | --- |
| [skishore/makemeahanzi](https://github.com/skishore/makemeahanzi) | `graphics.txt` | `ARPHICPL.TXT`（Arphic Public License） | 笔画轮廓、笔画中线 |
| [skishore/makemeahanzi](https://github.com/skishore/makemeahanzi) | `dictionary.txt` | `LGPL.txt`（LGPL-3.0-or-later）、`COPYING-makemeahanzi.txt` | 拼音、英文释义、部件拆分 |
| [cjkvi/cjkvi-ids](https://github.com/cjkvi/cjkvi-ids) | `ids.txt` | `README-cjkvi-ids.md`（基于 CHISE IDS Database 的分发条款） | 汉字 IDS 拆分序列 |
| [yi-bai/ids](https://github.com/yi-bai/ids) | `ids_lv1.txt` | `LICENSE-yi-bai-ids.txt`（MIT） | 备选 IDS 与变体拆法 |

`packages/data/data` 中派生数据的再分发须同时满足上述上游许可；项目源代码以 MIT 许可发布，见仓库根目录 `LICENSE`。
