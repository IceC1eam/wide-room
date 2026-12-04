# 第三方资源

## HEIC 转换库

- 名称：heic-to
- 随项目提供的版本：1.6.7
- 文件：`dist/assets/heic-to.js`，上游 IIFE 构建，未修改
- 上游项目及源代码：https://github.com/hoppergee/heic-to
- 版本源码：https://github.com/hoppergee/heic-to/tree/v1.6.7
- 原始分发文件：https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js
- 许可：GNU LGPL v3 或更高版本；保留在 `dist/assets/heic-to-LICENSE.txt`
- 底层依赖 libheif 的来源和构建说明见上游仓库。该转换器单独保存、按需加载，可替换为上游兼容构建。

上游许可适用于该依赖，不应将其误标为 MIT。公开仓库本身不代表所有文件都采用同一许可。

## 示例照片

- 来源：Unsplash
- 图片：https://images.unsplash.com/photo-1470770841072-f978cf4d019e
- 本地文件：`dist/assets/demo.jpg`
- 图片许可说明：https://unsplash.com/license
- README 截图中展示的是随项目提供的示例照片，不含用户上传的私人照片。

## 官方参考

- WIDE Evo 设备规格：https://www.instax.com/wide_evo/en/spec/
- Date Stamp 示例：https://www.instax.com/wide_evo/assets/images/filmstyle_modal_img_03.png
- 相纸目录：https://www.instax.com/film/

这些官方页面仅用于核对尺寸和视觉参考。官方样例图片、品牌标识及官方字模未打包进应用；本工具中的水印由独立 Canvas 路径绘制。

相纸外观使用本地 CSS 重绘，白边、黑边、金属拉丝参考 WIDE 款式；彩虹是创意适配，官方 Rainbow 目录属于 mini / SQUARE。相纸预览不是官方印刷色彩或纹理文件，不写入导出照片。原图重采样器为本项目实现，没有新增第三方运行依赖。
