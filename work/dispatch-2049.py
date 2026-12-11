import subprocess, hashlib, os
os.chdir(os.path.expanduser("~/workspace/muse-fleet"))
def run(args):
    r=subprocess.run(args,capture_output=True,text=True)
    print(r.stdout[-3000:]); print(r.stderr[-1500:]); print("exit",r.returncode)
    return r
body1="""对象：审计敏感值扫描结果进故障诊断包（PRODUCT.md 新功能队列，2026-12-11 19:49 轮新提，#921 续项）。diag_bundle.py 导出时附带最近一次审计敏感值扫描汇总（扫描文件数、命中数、按类别计数、判定时间），只带计数不带命中值与行内容，缺失标 unknown 不改退出码。
基线：共享区 diag_bundle.py.b64，解码后应为仓库当前版（41900 字节 sha256 ba83f77ae4e35800f8337233fb6588834ca6681d3c69969e79ca47f50a3f0a40，含 #917 retention 节），先核对再动手，核对不上停下回报。审计扫描输出形状：audit_sensitive_scan.py --json 输出 {files, findings 数组, counts 按类别计数}，findings 每条含文件/行号/类别/长度/sha 前 8 位、不含原文；本任务只取计数，findings 明细一律不进包。
范围：只改 diag_bundle.py 一处加审计扫描节（沿用 cooccur/retention 两节的既有结构与口径）；不改 audit_sensitive_scan.py、不改 console/server、不部署、不改诊断包现有各节形状与脱敏口径。
要求：1) 新增可选参数 --audit-scan <路径>（指向 audit_sensitive_scan.py --json 输出文件）与缺省自动探测约定文件名 audit-sensitive-latest.json（先 cwd 再脚本同目录，存在才读，README 写明）。2) 包内新增 audit-scan.json 节：status、扫描文件数、命中总数、按类别计数、判定/生成时间（源文件有则带、无则标未知字段）；manifest 含命中总数字段（如 audit_scan_finding_count）。3) 输入缺失/不存在/JSON 坏/形状不对：导出照常成功，该节标 unknown 并写 reason_category（沿用 missing/unreadable/invalid_json/invalid_shape/forbidden_filename 口径），manifest 计数字段为 null，不抛栈、不改退出码。4) 零命中有效结果 status=ok、命中数 0，与 unknown 区分。5) findings 明细（文件路径、行号、sha 前缀）一律不进包，只进计数；构造含假命中值原文的汇总文件时，包内 grep 不到该原文。
测试：新增 tests/test_diag_bundle_audit_scan_<任务号>.py，不少于 6 项：含假命中的汇总导出后 manifest 命中总数正确且包内无假命中原文、缺失标 unknown、坏 JSON 标 unknown 不崩、零命中 ok 且计数 0、按类别计数正确、自动探测文件名命中中至少 6 项；须能对基线版跑出至少 3 项失败，README 写明两组数字；临时目录走 tempfile，不连现网不读密钥。注意：现有 diag_bundle 测试对包内文件集的断言可能需同步（只在你的测试里说明，总管集成时处理仓库旧测试）。
交付（双路：中转共享区与 fleet-ws 同路径）：task-<任务号>/diag_bundle.py、task-<任务号>/tests/test_diag_bundle_audit_scan_<任务号>.py、task-<任务号>/README-<任务号>.md（改动行段、约定文件名、退出码口径、测试两组数字、每件字节/sha）。回报列三件字节/sha 与测试数字。禁止：改基线文件本身、动密钥、部署、删文件。"""
body2="""对象：运维文档索引与故障处置速查（文档与接入类）。docs/ 下已有十余份说明（diag-bundle、maintenance-window、probe-history-stats、audit-sensitive-scan、dep-cooldown、history-retention、anomaly-cooccur-scan、member-protocol-guide、ui-design 等），但没有一页索引，总管或新成员找处置方法要逐份翻。
范围：只新增一份索引文档＋一个核对脚本＋它的测试；不改现有 docs 内容、不改代码、不部署、不写任何密钥/令牌/组网地址/内部凭证路径（只写仓库相对路径与脚本名）。
要求：1) docs/ops-index.md：按场景分组（日常巡检 round_check2、告警与维护窗口、用量、成员停滞与改派、共享工作区与文件通道、诊断包导出、接入新号、安全扫描）列出现有文档与脚本，每条一句用途＋仓库相对路径；另加故障速查表（症状→先查什么→对应文档/脚本），至少 8 行，症状取真实发生过的（成员领取后零执行、用量过期、/tmp 隧道文件丢失、待审积压、告警 critical 未推、控制台数据不刷新、文件 sha 不一致、派发超时任务已建出）。2) 核对脚本 docs/check_ops_index.py（标准库 only，不连网）：解析 ops-index.md 里所有仓库相对路径引用，逐个核对文件存在，缺失打印清单并退出 1，全在退出 0；另核对 docs/ 下每份 .md（ops-index 自身除外）都被索引引用到，未引用打印并退出 1。3) 索引里引用的脚本名须与仓库实际文件一致，先列目录核对再写，不要凭记忆写文件名。
测试：新增 tests/test_ops_index_<任务号>.py，不少于 6 项：真实仓库跑核对脚本退出 0、构造缺失路径引用退出 1、构造未引用文档退出 1、速查表行数不少于 8、索引无令牌类字样（构造样本验证检查逻辑或直接断言真实文件不含 token=/密钥值模式）、分组数不少于 6 中至少 6 项；临时目录走 tempfile 构造样本，不连现网不读密钥。
交付（双路：中转共享区与 fleet-ws 同路径）：task-<任务号>/docs/ops-index.md、task-<任务号>/docs/check_ops_index.py、task-<任务号>/tests/test_ops_index_<任务号>.py、task-<任务号>/README-<任务号>.md（索引覆盖的文档数、速查行数、测试数字、每件字节/sha）。回报列各件字节/sha 与测试数字。禁止：改现有文件、部署、动密钥、删文件。"""
src="smoke 20261211q source\n"; reply="smoke 20261211q reply worker-01\n"
open("smoke-20261211q.txt","w").write(src)
print("src",len(src.encode()),hashlib.sha256(src.encode()).hexdigest())
print("reply",len(reply.encode()),hashlib.sha256(reply.encode()).hexdigest())
run(["python3","fleet_file.py","put","smoke-20261211q.txt"])
if os.path.exists("smoke-20261211q.txt.b64"):
    run(["python3","fleet_ws.py","put","smoke-20261211q.txt.b64","smoke-20261211q.txt.b64"])
body3=f"""冒烟：共享工作区双向传文件 sha256 核对。源文件 smoke-20261211q.txt.b64 已放共享区（中转与 fleet-ws 双路），解码后 {len(src.encode())} 字节 sha256 {hashlib.sha256(src.encode()).hexdigest()}。
做法：取回源文件核对 sha 一致后，把回写文件 smoke-20261211q-reply.txt 放回共享区双路，内容恰为一行：{reply.strip()}（含末尾换行，共 {len(reply.encode())} 字节，sha256 {hashlib.sha256(reply.encode()).hexdigest()}）。回报写明源与回写的字节数和 sha。不要改源文件，不要做其他事。"""
run(["python3","fleet_send.py","task","--baseline","diag_bundle.py.b64","--local-path","diag_bundle.py","--refresh-baseline","worker-01","功能：审计敏感值扫描结果进故障诊断包",body1])
run(["python3","fleet_send.py","task","worker-02","文档与接入：运维文档索引与故障处置速查",body2])
run(["python3","fleet_send.py","task","--force","--override-reason","例行冒烟，每轮一件，标题同款属预期","worker-01","冒烟 20261211q：共享工作区双向传文件 sha256 核对",body3])
