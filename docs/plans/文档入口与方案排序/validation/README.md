# 分层验收

## 验收目录

本次验收记录集中在下表。人工验收待项目负责人确认。

## 分层验收汇总

| 验收项 | 自动化测试 | 真实运行 | 知识同步 | 人工验收 | 证据说明 |
| --- | --- | --- | --- | --- | --- |
| AC-001 | passed | passed | passed | pending | 双语新装、保留人工入口及重复升级测试通过。对照旧版离线包核对归档数据，确认不重复统计旧入口。 |
| AC-002 | passed | passed | passed | pending | 六处目录的列表、表格、缺项和异常链接已覆盖。换序前后任务、验收及设计稿编号一致。 |
| AC-003 | passed | passed | passed | pending | Chrome 在线、静态站和离线阅读验证通过。检查 360 像素窄屏、归档后收藏链接、切组和返回总览。用旧版在线响应和离线包复核兼容性。 |
| AC-004 | passed | passed | passed | pending | 演练首次与后续归档、失败时保留原目录及重复升级。版本与根配置指纹检查通过，具体项目的升级结果在各自仓库核对。 |

## 复核方式

运行 `pnpm runtime:test` 和 `pnpm exec playwright test scripts/reader-offline.spec.ts`，再运行 `./.lumine/cli plan check`、`./.lumine/cli wiki audit` 与 `./.lumine/cli verify`。目录只用于导航，阶段任务的勾选状态和验收结论分别保存在对应文档中。
