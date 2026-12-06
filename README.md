# 蓝阶图房·蓝晒试条判读

溪尾社区图房的 5 人蓝晒小组用同批纸和固定灯距做阶梯试条。以前按最深那格挑秒数，常漏看纸白变脏、中调失真和单次扫描反转。打样员录入干纸读数，排片员计算曝光范围，复核员将所选档位和过线位置交给印样台。

## 业务模块

1. 试条判读台
2. 阶梯读数
3. 阶调曝光反查
4. 印样交接
5. 留样册（蓝晒原样借展与裁半记账）

核心数据包括 阶梯时间档、亮中暗三部密度、共同曝光窗口。

## 留样册 · 蓝晒原样

留样册中只剩一张四角有斑的蓝晒原样（`CY-72-YS-01`，四角斑 TL/TR/BL/BR 齐全，纸纹只在实物上、扫描件看不出纸纹）。`/retention` 页面把这段留样规则落成可操作的台账：

- **方案裁定**：可在「整张借出」与「裁半各留一份」之间定案。整张可四角同框比对；竖裁后左半见左上/左下、右半见右上/右下，横裁后上半见 TL/TR、下半见 BL/BR。裁半预览与裁定记录逐侧写清「还能查什么 / 查不了什么」，并说明纸纹复核只认实物。
- **裁半记账**：裁开不可逆，生成一张裁单与两个半张记录，各有独立编号、角斑范围、角色（图房留存份 / 借展外借份）与去向；两条记录都带同一母样编号。外借侧自动挂一笔待发占用单，留存侧可登记纸纹调阅。
- **并发领样**：两人同时提交时，引擎以「同一标的至多一笔有效占用」的同步守卫受理，先到者兑现，后到者收到 `TARGET_OCCUPIED` 冲突回执；同一 `requestKey` 幂等返回。
- **中断恢复与幂等发件**：发件中断只登记事件与错误，订单停在 `reserved`、占用不释放；刷新/重开页面时 `recoverLedger` 按订单校正占用并展示恢复横幅；对同一单号重试只产生一条发件记录，重复调用幂等返回原 `SHIP-<单号>`。
- **终局约束**：母样一旦裁为 `split`，任何整张领样探针都被 `ORIGINAL_SPLIT_IRREVERSIBLE` 拦截——即使两个半张都已归还，也不会把原样当整张再借；半张仍可分别再借。整张正常借出归还后则仍可再次整张借出。
- **自检与凭证**：页面顶部「台账规则自检」实时运行 `verifyLedger`（单一原样、四角完整、角斑不重不漏、同认母样、单一占用、发件幂等、终局拦截、占用一致、审计留痕）；「导出台账凭证」下载含裁定、两边可查范围、订单、领样回执、事件簿与自检结果的 JSON。

领域引擎在 `src/domain/retention.ts`（纯 TypeScript，无 Vue/DOM 依赖），工作区与持久化在 `src/core/retention.ts`、`src/core/retention-storage.ts`、`src/core/retention-export.ts`，页面与组件为 `src/pages/Retention.vue`、`src/components/CornerSheet.vue`、`CheckScopeCard.vue`、`LedgerTimeline.vue`，样式在 `src/styles/retention.css`。不变量测试见 `tests/retention.spec.ts`：

```sh
npm test
```

身份权限与前四个页面一致：录入员、复核员可操作台账，访客只读；导出凭证对访客禁用。状态存入当前站点的 `localStorage`（键 `xuzhe-72-cyanotype-strip:retention-ledger:v1`），「重置演示台账」可恢复为唯一一张未裁原样。

## 浏览器计算

每档记录同一片源负片上的亮部、中调和深蓝密度。相同曝光时长的重复观测取平均，按重复数加权合并相邻逆序块，拟合各部位的非降密度曲线。对分段直线反插值得到亮部上限、中调区间和深蓝下限相交的时间窗，只在试条实测范围内选秒数。建议取共同窗口中心附近的整秒档，浓度读数和曝光档位限同套灯距、纸张及读片方式复用。

预置方案和演示资料由 `src/domain/` 提供。记录、演算快照和交接凭证存入当前站点的浏览器存储。每次演算保存输入名称、参数和结果，已有签发记录可随结果导出 JSON。首次打开时装载样例，刷新时保留浏览器状态。

## 使用方式

```sh
docker compose up -d --build --wait
```

访问 http://localhost:18856。可在命令前添加 `FRONTEND_PORT=其他端口`。容器运行生产版静态页面，NGINX 对前端路由做回落。结束使用后执行 `docker compose down`。

本地开发使用 Node.js 22.23.4。执行 `npm ci` 和 `npm run dev`，生产构建执行 `npm run build`。

| 演示身份 | 录入记录 | 运行演算 | 签发 | 导出签发凭证 |
|---|---|---|---|---|
| 录入员 | 是 | 是 | 否 | 是 |
| 复核员 | 否 | 是 | 是 | 是 |
| 访客 | 否 | 否 | 否 | 否 |

这些身份用于离线演示流程和页面权限。同一浏览器站点上的人可通过页面切换身份，生产部署需要另行引入身份验证才能强制实施访问控制。

## 业务演练

1. 09:20 核对 C-42 干纸条的 30 秒至 150 秒八档。
2. 依次抄录叶缘亮部、叶脉中调和深蓝样区的扫描密度。
3. 检查 75 秒与 90 秒样的中调反序如何合并。
4. 以底片常规档反查共同曝光窗口，确认可设整秒档。
5. 改为纸白优先，复核亮部和深蓝为何没有共同时间。
6. 记录推荐时间、纸批和现场不可沿用的条件，交给印样同事。

## 技术栈

Vue 3.5.47, Vue Router 5.6.1, Pinia 4.1.0, Element Plus 2.14.9, Vite 8.4.1, TypeScript 6.0.3, Node.js 22.23.4, Web Storage, NGINX, Docker Compose

## 目录结构

```text
src/                         浏览器端应用
  main.ts                    挂载 Vue、Pinia、路由和 Element Plus 组件
  Shell.vue                  全局导航与演示身份切换
  router.ts                  四个业务页面的路由与默认跳转
  store.ts                   Pinia 工作区状态与更新订阅
  library.ts                 Element Plus 按钮与状态标签封装
  library-components.d.ts    全局组件的模板类型声明
  domain/                    本项目的业务数据和计算
    records.ts               「阶梯读数」的录入字段与初始样例
    controls.ts              「阶调曝光反查」的参数与对比方案
    analysis.ts              用保序拟合与分段反插值选择阶调覆盖曝光档
    curve.ts                 加权保序拟合及阈值反插值
    retention.ts             留样册状态机：裁半、并发领样、中断恢复与终局拦截
  pages/                     路由页面
    Overview.vue             「试条判读台」的示例图与当前进度
    Records.vue              「阶梯读数」的维护、检索和分组筛选
    Workbench.vue            「阶调曝光反查」的参数调整、选样与复核结果
    Handoff.vue              「印样交接」的历史、签发与凭证下载
    Retention.vue            「留样册」方案裁定、并发领样、发件恢复与两半去向
  components/                跨页面的界面组件
    FieldInput.vue           按字段类型显示数值、文本或选项输入
    MetricsStrip.vue         显示关键指标及读数口径
    PlotPanel.vue            把计算结果绘制成条形图或几何图
    RecordEditor.vue         编辑记录与确认删除
    RecordTable.vue          显示业务明细并进入编辑
    ResultPanel.vue          组织计算结论、指标、图表与逐项发现
    ScenarioPicker.vue       切换业务预设
    SectionHead.vue          统一页面标题与操作区
    CornerSheet.vue          蓝晒四角与裁线/半张角斑的 SVG 示意图
    CheckScopeCard.vue       整张/半张「还能查什么」范围卡
    LedgerTimeline.vue       留样事件簿时间线
  core/                      共享数据模型与本地工作流
    types.ts                 录入记录、计算结果、快照和身份类型
    workspace.ts             项目信息、路由路径、角色权限与数字显示
    state.ts                 协调记录更新、演算与交接签发
    storage.ts               站点隔离存储、样例装载与读写保护
    validation.ts            字段范围、选项和输入转换规则
    records.ts               记录查找、分组与选样
    exports.ts               创建和下载交接 JSON
    retention.ts             留样台账工作区：异步受理、发件模拟与落盘广播
    retention-storage.ts     留样台账的 localStorage 读写与结构校验
    retention-export.ts       留样台账凭证 JSON 下载
  styles/                    界面样式
    base.css                 配色、字体、表单元素与通用样式
    layout.css               导航、页面栅格和响应式布局
    results.css              指标、分析图和复核结果的样式
    retention.css            留样册栅格、范围卡、订单卡与事件簿样式
tests/
  retention.spec.ts          留样领域不变量的 node:test 用例（npm test）
brief.json                   场景信息、页面标题、主题色与演示流程
index.html                   Vite 应用入口文档
package.json                 运行脚本与锁定的直接依赖
package-lock.json            npm ci 使用的完整依赖锁
vite.config.ts               Vue 插件及生产构建配置
tsconfig.json                TypeScript 和 Vue 模板类型检查配置
Dockerfile                   Node.js 构建与 NGINX 静态发布
compose.yaml                 前端服务、监听端口与健康检查
nginx.conf                   静态资源缓存、健康检查和前端路由回落
.env.example                 前端端口 FRONTEND_PORT 的配置样例
```
