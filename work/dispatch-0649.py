import subprocess, hashlib, os
os.chdir(os.path.expanduser("~/workspace/muse-fleet"))
def run(args):
    r=subprocess.run(args,capture_output=True,text=True)
    print(r.stdout[-2500:]); print(r.stderr[-800:]); print("exit",r.returncode)
    return r
for f in ["round_check2.py","run_tests.py","probe_history_stats.py"]:
    run(["python3","fleet_file.py","put","--force",f])
    b64=f+".b64"
    if os.path.exists(b64):
        run(["python3","fleet_ws.py","put",b64,b64])

body1="""对象：性能——探针历史自动落账（PRODUCT.md 新功能队列「探针历史自动落账与总览抖动行」前一半，2026-12-12 当日性能第 1 项）。round_check2.py 现行版基线；控制台总览行因历史文件在总管机、控制台在 A7A，数据路径未定，本件不做前端空显示，只做自动落账与轮检输出汇总，报告里写明这一半的边界。
基线：共享区 round_check2.py.b64 与 probe_history_stats.py.b64（中转与 fleet-ws 双路），解码后 round_check2.py 40852 字节 sha256 86b6ca0132154311be33fc824aa94b33e0f63702c43093b6bfe8495ed4f1712c、probe_history_stats.py 11706 字节 sha256 a9fbe459e934943f5c6257d5106977384a617c76aec7e5959b16dc576d42a7ed，先核对再动手，核对不上停下回报。
现状（总管已核）：probe_history_stats.py 已有 --append/--stats（JSONL 行 {ts,service,ms,ok}，service 三值 ghostbus/fleet-ws/fleet-console，p95/抖动阈值与退出码齐），但历史靠手动 --append；round_check2 ③已测三服务耗时（ghostbus_ms/fleet-ws_ms/fleet-console_ms）却不落账，抖动无从看趋势。
范围：只改 round_check2.py（必要时只读复用 probe_history_stats.py 的函数，不改它的口径）；不改十项检查的判定与退出码既有行为（落账失败不得让轮检变红或崩），不部署、不动密钥。
要求：1) round_check2 每轮把三服务耗时自动 append 进约定 JSONL：缺省路径 probe-history.jsonl（仓库根，与脚本同目录），环境变量 PROBE_HISTORY_FILE 可覆盖；行格式与 probe_history_stats.py 完全一致（ts UTC ISO 带时区、service 三值、ms 数值、ok 布尔，ok 按该服务 HTTP/端口实测结果）；2) 提供 --no-probe-history 开关关闭落账（测试与临时跑用），--help/docstring 同步；3) 落账后在输出末尾加一行 24 小时汇总：每服务笔数与 p95/抖动（复用 probe_history_stats 计算口径，样本不足标 insufficient 不给假分位），历史文件缺失/坏行不报错、汇总行显示未知口径属实；4) 落账为追加写、失败只在汇总行注明不影响十项判定与退出码；5) 不打印任何令牌类内容。
测试：新增 tests/test_round_check_probe_history_<任务号>.py，不少于 8 项：三服务各落一笔且行格式可被 probe_history_stats.load_history 读、ok 真假映射、PROBE_HISTORY_FILE 覆盖、--no-probe-history 不落账、落账失败不改退出码、汇总行 p95/抖动与 --stats 复算一致、样本不足标 insufficient、历史缺失汇总不报错；基线对照至少 4 项失败（对基线 round_check2.py 跑）。用临时文件与桩数据，不连真实中转、不碰真实 probe-history.jsonl。报告写两组数字与跑法。
交付（双路：中转共享区与 fleet-ws 同路径）：task-<任务号>/round_check2.py、task-<任务号>/tests/test_round_check_probe_history_<任务号>.py、task-<任务号>/report-<任务号>.md（改动行段、样本落账与汇总输出、测试两组数字、每件字节数与 sha256）。回报列各件字节/sha 与数字。禁止：改十项判定口径、改 probe_history_stats.py 统计口径、动密钥、部署、删文件、把真实历史整段贴进报告。"""

body2="""对象：可靠性与缺陷——全套夹具预检占位符误认根治（PRODUCT.md 新功能队列同名项，2026-12-12 05:49 轮新提，2026-12-12 当日可靠性第 1 项）。run_tests.py 现行版基线。
基线：共享区 run_tests.py.b64（中转与 fleet-ws 双路），解码后 78233 字节 sha256 c55298bccd24091cc61ce3bda1e0cae9854365ec47417f672423fb9cc22ff948，先核对再动手，核对不上停下回报。
现状（总管已核）：#957/#960 两次新测试注释里写方括号占位符形式的 console 路径，被 run_tests.py 夹具预检误认成缺失夹具、全套未启动，总管只能改注释措辞绕过。预检在 run_tests.py 约 238 行起（#648/#650/#719/#726 历次修过），.html 夹具引用多在头注点名，注释行与占位符的区分仍有漏。
范围：只改 run_tests.py 夹具预检相关处；不改计数口径、套件行为、超时与退出码既有行为，不部署、不动密钥。
要求：1) 预检扫描忽略方括号占位符与明显占位写法（如方括号包裹的路径、含 path-to 字样的占位名），只认真实路径字面量；注释行里头注点名的真实夹具（如 console-v80.html 这类带版本号的实名）仍须认，不得一刀切忽略注释导致真缺失漏报；2) 误认/拦截时报出引用文件名、行号与该行原文（截断到合理长度），便于定位；3) 真缺失夹具仍被拦且退出行为不变；4) 改动处注释写明占位符口径与 #957/#960 两例（不写日期流水，只写机制）。
测试：新增 tests/test_fixture_precheck_placeholder_<任务号>.py，不少于 8 项：方括号占位符注释放行、path-to 占位放行、头注实名夹具缺失仍拦、代码里真实引用缺失仍拦、拦截报文件名与行号、夹具齐全不影响、URL/模板占位不认（既有口径回归）、运行时桩裸名不认（既有口径回归）；基线对照至少 3 项失败（对基线 run_tests.py 跑，占位符两例须在基线失败）。用临时目录构造样本，不跑全套、不碰真实 tests/。报告写两组数字与跑法。
交付（双路）：task-<任务号>/run_tests.py、task-<任务号>/tests/test_fixture_precheck_placeholder_<任务号>.py、task-<任务号>/report-<任务号>.md（改动行段、占位符口径、测试两组数字、每件字节数与 sha256）。回报列各件字节/sha 与数字。禁止：改计数/套件/退出码口径、动密钥、部署、删文件、为过测试放宽真缺失拦截。"""

src="smoke 20261212g source\n"; reply="smoke 20261212g reply worker-02\n"
open("smoke-20261212g.txt","w").write(src)
print("src",len(src.encode()),hashlib.sha256(src.encode()).hexdigest())
print("reply",len(reply.encode()),hashlib.sha256(reply.encode()).hexdigest())
run(["python3","fleet_file.py","put","--force","smoke-20261212g.txt"])
if os.path.exists("smoke-20261212g.txt.b64"):
    run(["python3","fleet_ws.py","put","smoke-20261212g.txt.b64","smoke-20261212g.txt.b64"])
body3=f"""冒烟：共享工作区双向传文件 sha256 核对。源文件 smoke-20261212g.txt.b64 已放共享区（中转与 fleet-ws 双路），解码后 {len(src.encode())} 字节 sha256 {hashlib.sha256(src.encode()).hexdigest()}。
做法：取回源文件核对 sha 一致后，把回写文件 smoke-20261212g-reply.txt 放回共享区双路，内容恰为一行：{reply.strip()}（含末尾换行，共 {len(reply.encode())} 字节，sha256 {hashlib.sha256(reply.encode()).hexdigest()}）。回报写明源与回写的字节数和 sha。不要改源文件，不要做其他事。"""

run(["python3","fleet_send.py","task","--baseline","round_check2.py.b64","--local-path","round_check2.py","worker-01","性能：探针历史自动落账 round_check2",body1])
run(["python3","fleet_send.py","task","--baseline","run_tests.py.b64","--local-path","run_tests.py","worker-02","可靠性：夹具预检占位符误认根治 run_tests",body2])
run(["python3","fleet_send.py","task","--force","--override-reason","例行冒烟，每轮一件，标题同款属预期","worker-02","冒烟 20261212g：共享工作区双向传文件 sha256 核对",body3])
