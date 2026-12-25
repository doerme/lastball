# 弹珠机大师 · 标准模式

竖屏街机弹珠游戏。点击投珠口投入 1–10 颗钢珠，按 GO 确认，再按住拉杆或空格键蓄力，松开发射。每次 GO 会生成一轮新的球台配置，12 个落槽中随机点亮 2–5 个红槽，红槽倍率为 2x、3x、5x 或 10x。每颗钢珠按 1 颗基础奖励结算，奖励同时增加积分和可投钢珠，10x 额外奖励 1 张卡。左下角设置按钮可以展开视角、每日领取、卡片兑换和钢珠皮肤。金色钢珠需要 100 积分兑换，拥有后可以切换使用。余额、积分、皮肤、卡片、投珠队列、回合配置、每日领取及音效设置保存在当前浏览器。

## 本地运行

    npm install
    npm run dev

执行 `npm run build` 后将 `dist/` 作为竖屏 H5 包上传。入口自带样式、游戏逻辑和 Canvas 2D 台面，支持子目录部署。使用 HTTP(S) 时，支持 WebGL 2 的设备可在后台载入 `table3d.js` 和 `playfield.glb`。模型准备好后会在待机或待发射状态切换到 3D。直接打开本地文件、模型不可用或 WebGL 丢失时使用相同规则的 2D 台面。

## 回归验证

- `npm test` 检查回合、落槽奖励和皮肤。
- `npm run test:mobile` 需要本机 Chrome。脚本构建正式包，使用临时子目录服务和模拟触屏验证高低画质、脚本或模型缺失、模型请求挂起、WebGL 空帧或丢失、平台接口异常以及本地文件启动。每种情况均执行投珠、GO、蓄力、发射、结算。
- 真机自测请用 TapTap 扫描当前包体的测试二维码。冷启动后先投一颗钢珠，点 GO，按住发射按钮约半秒再松开。观察钢珠能否落槽、结算并再次投珠。再打开设置和钢珠皮肤，检查遮罩、关闭和返回操作。

## 编辑球台

在 Blender 4.5 中打开 blender/Lastball.blend。建模脚本可重建模型并同步导出 public/playfield.glb 与钢钉碰撞坐标 assets/pins.json。

    blender --background --python-exit-code 1 --python blender/build_playfield.py

台面模型采用 GLB 的 Y 轴朝上约定，游戏用 X/Z 计算落球轨迹。若直接在 Blender 文件中调整钢钉位置，请同步调整碰撞坐标。球台模型提供 12 个默认黑色指示灯，红槽和倍率标签由运行时回合配置绘制。

界面源于 design/arcade.snapshot.json 的离线 codegen 产物。Arcade.html 是生成版本，index.html 是接入游戏后的页面，保留六个 data-node-id 映射。附图用于街机造型参考。

