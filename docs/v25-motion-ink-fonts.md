# 途中翻页字形来源

只用于掠过的中间印面。静态页、起止印面、实际经文字型和用户的批注仍由原渲染器负责。数据按原页字框排布，不预制经文页图，不以仿造线条代替经文。

- 正文及勘误字：3100；专用标题字：1355。所有入集字来自本仓库已提供的字体。下列 SIL Open Font License 1.1 许可证以及原版权声明保留在 fonts 下；此字形表是阅读器生成的像素数据，不是原字体文件。
- 项目另有三个内嵌字形（U+2CE0A、U+233B4、U+2E64B）。未把它们的轮廓或像素重新打包，只在原页命中时由原渲染器按原物理字框绘制。将来出现未覆盖字也须走真实印字回退，不得静默省略。
- 过程：逐一读取固定字库字形（不查系统字体）→ 32px 灰度墨框 → 裁边缩至 16×16 → 16 级墨色 → GZIP。相同字形复用；每页的真实文字与坐标仍取已校纸本。
- 复现：`python tools/build-v25-motion-ink.py --check`。生成环境 Pillow 12.2.0 / FreeType 2.14.3；像素表 SHA-256：`2f13735c1e0a8c19b8954da9498c630deca1c6d6db1fd9aca1c841c33d9563e6`；压缩 444,605 字节。

| 字体文件 | 许可证 | 入集字形 | 源文件 SHA-256 |
| --- | --- | ---: | --- |
| serif-0-cbd42fdb.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 322 | `af5ab9ba1f52b1b0af180f3c8ee71b0b904a341900286371a07565d9dbfb8afb` |
| serif-1-419ee6e7.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 375 | `715468cec11ae319eadd4fb78825a2ceafc06e0a08ba054db6253f844162c5db` |
| serif-2-812666ce.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 379 | `2df87371aea5efe418849cec11b8393914ba7f2df7f745ba0604fbda9e939f1f` |
| serif-3-44a3578f.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 374 | `4ffb45f3694e7378570a70d4e9006b4c9172ffa75e741d549f3836b865d3798f` |
| serif-4-0f13e8ef.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 378 | `5029939f700aeb45eae63334f814a285f84a724c7010b1c6067109e30a506aca` |
| serif-5-4bf1fc6f.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 379 | `42f08462f965f4ee61340741aa0af904a3f049ffe6b50718b3a5905756988729` |
| serif-6-f547b217.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 379 | `7e34a1bc4cbfa110f1a79223cad441af8f15e15df40d2b0c24c8aaa90fabe076` |
| serif-7-e7b79a3d.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 376 | `76702921f7c6eced00319a408ec280a02417fbab2faff97e66dd4ec43d032541` |
| serif-8-e95702f1.woff2 | [LICENSE.txt](../fonts/LICENSE.txt) | 48 | `7ff532131fee66b27930148b3bc7edc7c80eb116777e99b08fb2be7d37c34e82` |
| serif-rules-extra-e49edcab988c.ttf | [LICENSE.txt](../fonts/LICENSE.txt) | 62 | `e49edcab988c72393a970597433cecfb726c67ed52370268eeaccb0e6c08ef63` |
| paper-rares-4ad92e86b042.woff2 | [paper-rares-OFL.txt](../fonts/paper-rares-OFL.txt) | 28 | `4ad92e86b0427a9abe6960c5662f7a6e1cd2e07578bfc2a8db2f50a4a2f06473` |
| paper-study-serif-68ae32e42d13.woff2 | [paper-study-serif-OFL.txt](../fonts/paper-study-serif-OFL.txt) | 0 | `68ae32e42d13a70ddc66674d8568df94b3b5d891c791a3c154c39054c51ca29b` |
| paper-heading-128e5da0d5b0.woff2 | [paper-heading-OFL.txt](../fonts/paper-heading-OFL.txt) | 1355 | `128e5da0d5b01786bb920c30621e604e32c610c0b7c81d6e581924e65a55ed44` |
