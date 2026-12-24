import type { Locale } from './types.ts';

const diagnostics: Record<string, [string, string]> = {
  CONTEXT_QUESTION_REQUIRED: ['请提供要理解或开发的问题，长度不超过 4000 字符。', 'Provide the question or task, within 4000 characters.'],
  CONTEXT_BUDGET_INVALID: ['条数须为 1–30，文本预算须为 1000–200000 字符。', 'Use 1–30 results and a 1000–200000 character budget.'],
  CONTEXT_BUDGET_TOO_SMALL: ['当前预算无法保留必要上下文和规范引用，请增加 --max-chars。', 'The budget cannot preserve essential context and rule references. Increase --max-chars.'],
  CONTEXT_REFERENCE_NOT_FOUND: ['未找到指定背景文档或章节，请先用 wiki show --outline 核实。', 'Context reference not found. Inspect wiki show --outline.'],
  IMPACT_CHANGES_REQUIRED: ['请提供 1–1000 个变更路径，包括已删除文件的原路径。', 'Provide 1–1000 changed paths, including original paths of deleted files.'],
  IMPACT_REPOSITORY_UNKNOWN: ['变更路径的仓库未登记，请核对仓库标识。', 'The changed path uses an unregistered repository. Check its repository ID.'],
  IMPACT_PATH_INVALID: ['使用 仓库标识:相对路径，例如 project:src/service.ts。', 'Use repository-id:relative-path, for example project:src/service.ts.'],
  READING_INTENT_INVALID: ['阅读目标须包含 question，可补充 audience 和 purpose。', 'Reading intent requires question, with optional audience and purpose.'],
  PILLAR_INVALID: ['pillars 只能包含 9 类规范文档主题标识（overview、structure、tech-stack、architecture、features、data-model、interfaces、decisions、operations）。', 'pillars must only contain valid WikiPillar identifiers.'],
  SOURCE_SYMBOL_INVALID: ['来源 symbol 须为不超过 200 字符的单行符号名。', 'Source symbol must be a single-line identifier up to 200 characters.'],
  SOURCE_SYMBOL_MISSING: ['来源声明的符号在源码文件中未找到，请核实是否改名或删除。', 'Declared symbol was not found in the source file; verify renames or deletions.'],
  DOC_NAME_AWKWARD: ['中文文档文件名偏长、含数量词或与标题主干偏离，建议改为简短自然的中文名词短语。', 'Document filename is overly long, includes volatile counts, or diverges from its title; prefer a concise natural noun phrase.'],
  DOC_TOO_BROAD: ['正文较长，建议核对按任务查找的入口和主题范围。', 'Review task links and topic scope in this long article.'],
  EXPORT_OUT_EXISTS: ['目标已存在。请用 --out 指定一个新的离线版目录。', 'Destination already exists. Use --out with a new offline directory.'],
  EXPORT_OUT_REQUIRED: ['请使用 --out <dir> 指定静态 HTML 导出目录。', 'Specify the static HTML export directory with --out <dir>.'],
  NAVIGATION_INVALID: ['知识导航格式无效，请核对 .lumine/wiki-navigation.json 的首页、阅读分组与规范清单。', 'Invalid navigation. Check overview, reading groups, and standards in .lumine/wiki-navigation.json.'],
  DOCUMENT_NOT_FOUND: ['未找到文档。请使用知识 ID、路径或无歧义标题。', 'Document not found. Use its ID, path or an unambiguous title.'],
  DOCUMENT_AMBIGUOUS: ['名称对应多个文档。请从候选中选择明确的文档 ID。', 'The name matches multiple documents. Select an explicit document ID.'],
  OPTION_VALUE_REQUIRED: ['选项缺少参数。请查看 wiki --help。', 'An option needs a value. See wiki --help.'],
  QUERY_BUDGET_INVALID: ['检索条数和文本预算必须为正整数。', 'Card count and text budget must be positive integers.'],
  WIKI_WRITE_LOCKED: ['另一项维护操作仍持有锁。请核实进程后再处理本地写锁。', 'A maintenance operation still holds the lock. Inspect its process before handling the local write lock.'],
  WIKI_READER_ASSETS_MISSING: ['缺少阅读器文件。先核对当前提交和本地修改，再从同一版本恢复。提交中也没有时，请维护者升级或补交文件。', 'Missing reader file. Check local edits and restore from the same revision. Ask the maintainer to upgrade or commit missing files.'],
  WIKI_READER_ASSETS_INVALID: ['阅读器文件与项目不匹配或路径不安全。请保护本地修改，核对清单并恢复同一版本的文件。', 'Reader file mismatch or unsafe path. Preserve local edits, check the manifest and restore the matching revision.'],
  READER_OWNERSHIP_UNKNOWN: ['无法确认原阅读器进程归属。已保留运行记录，请先核对原服务或恢复进程查询权限。', 'Cannot confirm ownership of the previous reader. Its state was kept. Check the service or restore process query access.'],
  READER_START_FAILED: ['阅读器未能启动。请查看 .lumine/local/wiki/reader-server.log 中的启动记录。', 'Reader startup failed. Check .lumine/local/wiki/reader-server.log for details.'],
  READER_STOP_FAILED: ['未能停止原阅读器。请检查进程和本机权限。', 'Could not stop the previous reader. Check process permissions.'],
  READER_ACTION_INVALID: ['请选择 start、stop、restart 或 status。', 'Choose start, stop, restart, or status.'],
  READER_PORT_INVALID: ['--port 需要 0 到 65535 之间的整数。0 表示由系统分配端口。', 'Use an integer from 0 to 65535 for --port. Use 0 to let the system choose.'],
  READER_PORT_CONFLICT: ['端口已被占用。请指定其他端口，或用 --port 0 让系统分配。', 'Port already in use. Choose another port or use --port 0 for automatic allocation.'],
  READER_LISTEN_DENIED: ['系统或沙箱拒绝在 127.0.0.1 监听。请按宿主流程申请本机监听权限，或在有权限的本机终端重试原命令。如果仅该端口受限，可用 --port 0。', 'Permission denied while listening on 127.0.0.1. Request local listening access from your host or retry in an authorized local terminal. If only this port is restricted, use --port 0.'],
  READER_LISTEN_FAILED: ['无法在 127.0.0.1 监听。请检查本机回环网络和系统资源。', 'Could not listen on 127.0.0.1. Check the loopback interface and system resources.'],
  REPOSITORY_NOT_REGISTERED: ['来源仓库未登记，请核实项目配置。', 'The source repository is not registered. Check project configuration.'],
  REPOSITORY_MISSING: ['来源仓库暂不可用，请先取得对应仓库。', 'The source repository is unavailable. Obtain the repository first.'],
  SOURCE_EXCLUDED: ['来源被排除规则保护，不能通过知识库读取。', 'The source is protected by exclusion rules and cannot be read through the Wiki.'],
  SOURCE_GITIGNORED: ['来源被 Git 忽略，不能通过知识库读取。', 'The source is ignored by Git and cannot be read through the Wiki.'],
  SOURCE_SCAN_LIMIT_EXCEEDED: ['监控范围超过扫描上限，请缩小范围。', 'The watch scope exceeds the scan limit. Narrow the scope.'],
  PATH_OUTSIDE_ROOT: ['路径超出允许范围，请使用已登记目录内的相对路径。', 'The path is outside the allowed root. Use a relative path inside a registered directory.'],
  SYMLINK_OUTSIDE_ROOT: ['符号链接指向允许范围之外，已拒绝读取。', 'The symbolic link leaves the allowed root; reading was refused.'],
  PATH_NOT_RELATIVE: ['请使用允许目录内的相对路径。', 'Use a relative path inside an allowed directory.'],
  PATH_NOT_FOUND: ['路径不存在，请核实文档或来源是否已取得。', 'The path does not exist. Check that the document or source is available.'],
  DOCUMENT_METADATA_INVALID: ['文档元数据无效，请检查 YAML 格式。', 'Document metadata is invalid. Check its YAML syntax.'],
  FRAGMENT_NOT_FOUND: ['未找到指定章节或图解。请用 show --outline 查看可用引用。', 'Section or diagram not found. Use show --outline to inspect available references.'],
  UNKNOWN_COMMAND: ['未知知识命令，请查看 wiki --help。', 'Unknown Wiki command. See wiki --help.'],
  WIKI_FAILED: ['操作未完成，请核实参数、来源与维护状态后重试。', 'The operation did not complete. Check arguments, sources and maintenance state before retrying.'],
};
export function wikiDiagnostic(error: unknown, locale: Locale): { code: string; message: string; candidates?: string[] } {
  const raw = error instanceof Error ? error.message : String(error);
  const code = raw.match(/^[A-Z][A-Z0-9_]+(?=:|$)/)?.[0] ?? (error && typeof error === 'object' && 'code' in error ? String(error.code) : 'WIKI_FAILED');
  const message = (diagnostics[code] ?? diagnostics.WIKI_FAILED)[locale === 'zh-CN' ? 0 : 1];
  const candidates = code.includes('AMBIGUOUS') ? raw.slice(raw.indexOf(':') + 1).split(',').map((value) => value.trim()).filter((value) => /^[\p{L}\p{N}_.:-]+$/u.test(value)) : [];
  if (code === 'WIKI_READER_ASSETS_MISSING' || code === 'WIKI_READER_ASSETS_INVALID') {
    const file = raw.slice(code.length + 1);
    if (/^(?:\.lumine|skills\/lumine-harness\/assets)\/[\w./-]+$/.test(file) && !file.includes('..')) {
      return { code, message: file + ' — ' + message };
    }
  }
  return { code, message, ...(candidates.length ? { candidates } : {}) };
}
export function wikiStatus(value: string, locale: Locale): string {
  const labels: Record<string, string> = { current: '上次核对来源未变化', stale: '待更新', unverified: '待核实', 'missing-source': '来源缺失', conflict: '待处理冲突', applied: '已应用', partial: '部分完成', prepared: '已准备', protected: '原文已保护', 'source-drift': '来源已变化', 'config-drift': '配置已变化', invalid: '无效', passed: '通过', failed: '未通过', error: '错误', warning: '提醒', pending: '待处理' };
  return locale === 'zh-CN' ? labels[value] ?? value : value;
}
