import subprocess, hashlib, os
os.chdir(os.path.expanduser("~/workspace/muse-fleet"))
def run(args):
    r=subprocess.run(args,capture_output=True,text=True)
    print(r.stdout[-2500:]); print(r.stderr[-1500:]); print("exit",r.returncode)
    return r
body1="""对象：故障诊断包一键导出（均衡迭代清单文档与接入类，2026-12-11 考察轮新增，来源 Netdata v2.12.0 support bundle）：一条命令导出诊断包（round_check2 输出、三服务状态、最近告警与审计、任务计数、版本号），脱敏后打包，附清单与 sha256。区别于诊断快照页——那项在控制台里看，本项是可带走的离线包。
范围：只新增一个导出脚本＋它的测试＋一份使用说明；不改 console.html、不改 server.mjs、不部署、不改 round_check2.py 本身（可调用它或复用其口径，README 写明选了哪种及依据）。
要求：1) 脚本 diag_bundle.py（仓库根）：一条命令（如 python3 diag_bundle.py --out <目录或zip路径>）生成诊断包，内含至少：manifest.json（生成时间 JST、包内每件文件名/字节数/sha256、控制台 html/server 版本号若能取到、任务计数）、round_check2 输出文本（取不到时写明取不到的原因，不许编造）、三服务状态（8377/8378/8380 端口与 HTTP 状态与耗时，口径同 round_check2 ③）、最近告警与审计摘要（经控制台只读接口取，取不到写明原因；只摘要不整表倾倒，条数上限写明）。2) 脱敏：包内不得含任何令牌值、密钥文件内容、成员 token；脚本须有脱敏过滤（对疑似令牌长串打码）且默认不收集任何 *token*/*secret*/*.key 文件；README 写明脱敏口径。3) 只用标准库；连不上现网时仍能生成包（对应件写明不可达），退出码口径写明（全取到 0、部分取不到非 0 但包已生成、参数错误另一码，三者可区分）。4) 使用说明 docs/diag-bundle.md：命令、包内结构、脱敏口径、什么时候用、与诊断快照页的区别。
测试：新增 tests/test_diag_bundle_<任务号>.py，不少于 8 项：清单逐项存在且 sha256 对得上、包内 grep 不到构造的假令牌串、服务不可达时包仍生成且退出码可区分、manifest 含版本号与任务计数字段（桩数据）、脱敏打码生效、参数错误退出非 0、重复导出不覆盖旧包或明确覆盖口径中至少 8 项；桩网络/桩文件，不连现网、不读真令牌；临时目录走 tempfile。另附一次真实演示：对现网跑一遍导出，包内清单与各件字节/sha 记进 README（包本身不交付，只记清单）。
交付（双路：中转共享区与 fleet-ws 同路径）：task-<任务号>/diag_bundle.py、task-<任务号>/tests/test_diag_bundle_<任务号>.py、task-<任务号>/docs/diag-bundle.md、task-<任务号>/README-<任务号>.md（每件字节/sha、测试数字、真实演示清单）。回报列各件字节/sha 与测试数字。禁止：改现有代码文件、部署、动密钥、删文件、把真令牌写进任何交付件。"""
body2="""对象：依赖更新冷却期清单（均衡迭代清单安全与权限类，2026-12-11 考察轮新增，来源 Uptime Kuma 2.5.0——npm 新版等 14 天才采用防供应链）：仓库依赖（node 包、Python 包）升级前查发布时间，未满 14 天的只记清单不升级，安全修复例外并注明 CVE/GHSA；清单写进 docs 并有核查脚本。
范围：只新增一个核查脚本＋它的测试＋一份清单文档；不升级任何依赖、不改现有代码、不部署。先盘点仓库实际依赖面（package.json/requirements/pyproject/import 语句等——总管初查仓库根无 package.json/requirements/pyproject，须你复核全仓并在 README 写明盘点方法与结论：到底有没有第三方依赖、有哪些）。
要求：1) 脚本 dep_cooldown_check.py（仓库根）：输入一份依赖清单（JSON：名称、当前版本、候选新版本、候选发布时间、是否安全修复及 CVE/GHSA 号），逐项判定：候选版发布未满 14 天且非安全修复→「待冷却」并给出可采用日期；满 14 天→「可采用」；安全修复→「例外可采用」但必须带 CVE/GHSA 号，缺号判「例外缺依据」；发布时间缺失→「未知」不许默认放行。退出码口径写明（有待冷却/缺依据/未知时非 0，全可采用 0，参数错误另一码）。日期计算以 Asia/Tokyo 自然日为准，口径写明。只用标准库、不连网（发布时间由清单提供，脚本不自己抓 registry）。2) 清单文档 docs/dep-cooldown.md：现行依赖盘点结果（名称/版本/来源文件）、冷却规则、安全例外口径、升级前操作步骤；若结论是零第三方依赖，写明证据（查了哪些文件/模式）与将来引入依赖时如何登记。3) 脚本能对仓库当前依赖清单（随交付附一份 deps 清单 JSON，内容与盘点一致）实跑并输出每项版本与判定。
测试：新增 tests/test_dep_cooldown_check_<任务号>.py，不少于 8 项：未满 14 天判待冷却且可采用日期正确、恰满 14 天可采用、13 天待冷却（边界）、安全修复带号例外可采用、安全修复缺号判缺依据、发布时间缺失判未知、空清单退出 0、清单格式错误退出非 0 中至少 8 项；日期用固定注入的「今天」不依赖真实时钟；临时文件走 tempfile。另附对当前依赖清单的实跑输出记进 README。
交付（双路）：task-<任务号>/dep_cooldown_check.py、task-<任务号>/tests/test_dep_cooldown_check_<任务号>.py、task-<任务号>/docs/dep-cooldown.md、task-<任务号>/deps-<任务号>.json、task-<任务号>/README-<任务号>.md（盘点方法与结论、每件字节/sha、测试数字、实跑输出）。回报列各件字节/sha 与测试数字。禁止：升级/安装任何依赖、改现有代码、部署、动密钥、删文件。"""
src="smoke 20261211n source\n"; reply="smoke 20261211n reply worker-02\n"
open("smoke-20261211n.txt","w").write(src)
print("src",len(src.encode()),hashlib.sha256(src.encode()).hexdigest())
print("reply",len(reply.encode()),hashlib.sha256(reply.encode()).hexdigest())
run(["python3","fleet_file.py","put","smoke-20261211n.txt"])
if os.path.exists("smoke-20261211n.txt.b64"):
    run(["python3","fleet_ws.py","put","smoke-20261211n.txt.b64","smoke-20261211n.txt.b64"])
body3=f"""冒烟：共享工作区双向传文件 sha256 核对。源文件 smoke-20261211n.txt.b64 已放共享区（中转与 fleet-ws 双路），解码后 {len(src.encode())} 字节 sha256 {hashlib.sha256(src.encode()).hexdigest()}。
做法：取回源文件核对 sha 一致后，把回写文件 smoke-20261211n-reply.txt 放回共享区双路，内容恰为一行：{reply.strip()}（含末尾换行，共 {len(reply.encode())} 字节，sha256 {hashlib.sha256(reply.encode()).hexdigest()}）。回报写明源与回写的字节数和 sha。不要改源文件，不要做其他事。"""
run(["python3","fleet_send.py","task","worker-01","文档与接入：故障诊断包一键导出（脚本＋说明）",body1])
run(["python3","fleet_send.py","task","worker-02","安全与权限：依赖更新冷却期清单（盘点＋核查脚本）",body2])
run(["python3","fleet_send.py","task","--force","--override-reason","例行冒烟，每轮一件，标题同款属预期","worker-02","冒烟 20261211n：共享工作区双向传文件 sha256 核对",body3])
