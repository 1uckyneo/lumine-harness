# 分层验收

## 验收目录

- [复现与检查记录](./复现与检查记录.md)

## 分层验收汇总

| 验收项 | 自动化测试 | 真实运行 | 知识同步 | 人工验收 | 证据说明 |
| --- | --- | --- | --- | --- | --- |
| AC-001 | passed | passed | passed | pending | 新建、旧版升级和两种换行检出均核对完整清单及指纹。 |
| AC-002 | passed | passed | passed | pending | 浏览器在线、下载解压后和命令行导出后均已打开，核验服务归属与重启。 |
| AC-003 | passed | unverified | passed | pending | 六项协议已检查。真实会话覆盖程度不同，详见宿主证据。 |
| AC-004 | passed | passed | passed | pending | 无记录、部分记录和缺少已选入口三种情形分别验证。 |
| AC-005 | passed | passed | passed | pending | Windows Server 2025 两个 Node 版本实测通用入口，未推断桌面端行为。 |
| AC-006 | passed | passed | passed | pending | v4.5.0 双远端提交与标签一致，两个目标分支均完成迁移、独立检出与离线验证。后续补丁另记。 |
