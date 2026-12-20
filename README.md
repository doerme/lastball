# 弹珠机大师 · 标准模式

竖屏街机弹珠游戏。点击投珠口投入 1–10 颗钢珠，按 GO 确认，再按住拉杆或空格键蓄力，松开发射。落槽奖励 2–10 颗珠子，10 珠槽同时奖励 1 张卡。余额、卡片、投珠队列、每日领取及音效设置保存在当前浏览器。

## 本地运行

    npm install
    npm run dev

执行 npm run build 后可将 dist/ 部署到静态站点。游戏需要支持 WebGL 2 的浏览器。

## 编辑球台

在 Blender 4.5 中打开 blender/Lastball.blend。建模脚本可重建模型并同步导出 public/playfield.glb 与钢钉碰撞坐标 assets/pins.json。

    blender --background --python-exit-code 1 --python blender/build_playfield.py

台面模型采用 GLB 的 Y 轴朝上约定，游戏用 X/Z 计算落球轨迹。若直接在 Blender 文件中调整钢钉位置，请同步调整碰撞坐标。

界面源于 design/arcade.snapshot.json 的离线 codegen 产物。Arcade.html 是生成版本，index.html 是接入游戏后的页面，保留六个 data-node-id 映射。附图用于街机造型参考。

