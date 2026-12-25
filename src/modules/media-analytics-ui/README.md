# Community 视频分析前端

入口在 **物联网 → 设备管理 → 视频分析**。本目录由 Community 本地模块加载器发现，随 Community UI 构建。菜单代码为 `video-analysis`，由站端在设备管理下安装。站点配置、授权、构建和 GPU 联调步骤见后端仓库的 `jetlinks-manager/media-analytics/README.md`。

## 联调时先看这三个位置

1. 登录后打开 `/#/iot/device/video-analysis`。站端 `GET /media/analytics/status?space=test` 先给出可用空间、状态和操作权限。未装模块、未配置服务、权限不足或节点未就绪时，页面显示相应提示，停止请求业务数据。
2. 视频接入中须有已启用的绑定，并由站端完成当前绑定版本的分析映射。从设备详情进入实时分析时，路由携带 `section=live` 和 `device`。选择通道使用 JetLinks 设备标识，任务提交使用站端返回的源别名。
3. 预览按需加载站端 `/media-ui/playback.js`。开发代理或反向代理需要同时转发该目录和站端 API。视频接入已有的登录凭据处理和播放器在此复用。请勿把 RTSP 地址、节点密钥或访问令牌放入路由、页面配置或日志。

## 扩展与回归

| 位置 | 变更时要核对的约定 |
| --- | --- |
| `index.ts`、`views/Analysis`、`workspace.ts` | 菜单按需加载。路由参数为 `section`、`space`、`device` 和 `task`。页面失活应停止轮询和预览，重新进入时重新获取服务状态与授权 |
| `api/index.ts`、`api/types.ts` | 共用 Community 请求客户端。站端提供业务接口和权限校验，浏览器只向站端发请求 |
| `editor/FieldsForm.vue`、`editor/TemplateEditor.vue`、`editor/ModelsEditor.vue` | 先从 `discovery` 和 `catalog` 读取字段、版本、能力和模型槽位。普通参数复用表单。需要新图形交互的参数同步扩展表单、类型及校验 |
| `editor/TaskEditor.vue`、`editor/validation.ts` | 保持“编辑 → 预检 → 确认”的顺序。内容变更必须清除旧预检结果。写入时保留修订号，冲突时先刷新 |
| `editor/PointEditor.vue`、`editor/geometry.ts` | 摄像机原图和四角校正后的画面使用不同坐标系。点位校正变化要换版本并核对固定参照区 |
| `components/AssetCenter.vue`、`components/Rollouts.vue` | 验证版本登记、发布、灰度观察和回滚。权重文件、插件库与推理引擎由可信节点准备 |
| `events.ts`、`components/EventDrawer.vue` | 事件浏览只读取游标，人工判断、VLM 请求与证据读取使用各自的权限 |
| `lab/` | 仅测试空间开放。按任务、修订和时间戳对应单次文件回放中的标注与结果 |
| `locales/lang/` | 同步维护中文和英文。模型名称、版本和设备标识保持原值 |

在 Community UI 根目录运行以下命令。浏览器测试使用生产构建和模拟站端接口。先在后端仓库构建 `jetlinks-manager/media-manager/ui`，并确认 Playwright 已安装可用的 Chromium，避免跳过播放器测试。

```bash
pnpm run build:server
pnpm exec playwright test tests/e2e/media-analytics.spec.ts tests/e2e/video-gateway.spec.ts
```

联调完整包与纯视频包时，分别核实相同菜单下的服务就绪、尚未配置、模块未安装三种状态。正式部署前还需要实际摄像机、ZLMediaKit 和已授权的现场账号。
