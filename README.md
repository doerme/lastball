# 弹珠机大师 · 标准模式

竖屏街机弹珠游戏。点击投珠口投入 1–10 颗钢珠，按 GO 确认，再按住拉杆或空格键蓄力，松开发射。每次 GO 会生成一轮新的球台配置，12 个落槽中随机点亮 2–5 个红槽，红槽倍率为 2x、3x、5x 或 10x。每颗钢珠按 1 颗基础奖励结算，奖励同时增加积分和可投钢珠，10x 额外奖励 1 张卡。左下角设置按钮可以展开视角、每日领取、卡片兑换和钢珠皮肤。金色钢珠需要 100 积分兑换，拥有后可以切换使用。余额、积分、皮肤、卡片、投珠队列、回合配置、每日领取及音效设置保存在当前浏览器。

## 本地运行

    npm install
    npm run dev

执行 npm run build 后可将 dist/ 部署到静态站点。游戏需要支持 WebGL 2 的浏览器。

## 编辑球台

在 Blender 4.5 中打开 blender/Lastball.blend。建模脚本可重建模型并同步导出 public/playfield.glb 与钢钉碰撞坐标 assets/pins.json。

    blender --background --python-exit-code 1 --python blender/build_playfield.py

台面模型采用 GLB 的 Y 轴朝上约定，游戏用 X/Z 计算落球轨迹。若直接在 Blender 文件中调整钢钉位置，请同步调整碰撞坐标。球台模型提供 12 个默认黑色指示灯，红槽和倍率标签由运行时回合配置绘制。

界面源于 design/arcade.snapshot.json 的离线 codegen 产物。Arcade.html 是生成版本，index.html 是接入游戏后的页面，保留六个 data-node-id 映射。附图用于街机造型参考。

