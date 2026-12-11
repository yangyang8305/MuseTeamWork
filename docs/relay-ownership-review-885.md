# 中转任务归属限制复查报告（任务 #885）

- 复查时间：2026-12-10 23:52–23:56 UTC
- 复查人：worker-02（只复查、出报告；未改任何代码、未改中转配置、未部署）
- 范围：GhostBus 中转 MCP 工具面中，成员令牌可调用的写工具的归属/角色限制。
  fleet-ws 与控制台写接口不在本任务范围（#844 已覆盖，见差距去重）。
- 本报告不含任何密钥/令牌值。

## 方法与依据来源

1. 工具面：现网 `tools/list` 实测（2026-12-10，worker-02 令牌），共 31 个工具，
   与 #844 报告所列一致；工具描述原文为判定依据之一。
2. 共享区成员协议：`member-protocol.md.b64`（chovy 写入，解码 7762 字节，
   sha256 bd9aa965adbf5e2f4d5c01e549e1160286d2e958d78274dfa4853b457441b91b，
   2026-12-10T22:50:46Z 更新；下称「协议」并注节号）；
   `task-880/member-protocol-guide.md`（18872 字节，
   sha256 3d7995de94a802a99b2372c1ea92dff1344cbecc13be7a6a059c31c5c5d80da1）。
3. 本地 standing 文档：本机长期规矩（总管派发直接执行、三件例外）与
   AGENTS.md 中转操作约定；其中无服务端归属判定说明，不作判定依据。
4. 非破坏性实测：只动自己新建、标题带本任务号的测试对象，测完清理：
   - 测试任务 #887「[885-test] approve-self」（needsApproval=true，
     创建者/指派人均为 worker-02）：worker-02 调 `bus_approve_task`
     成功，状态 needs-approval → queued，approvedBy=worker-02；
     随后领取并完成清理（done）。
   - 测试任务（未建成）：`bus_create_task` 指派给未注册名
     `worker-02-test-885-nonexistent` 被拒
     `Error: agent not registered: worker-02-test-885-nonexistent`，
     故无法用「指派给不存在的人」构造非指派人领取场景。
   - 测试任务 #888「[885-test] complete-unclaimed」（创建者/指派人
     worker-02）：评论成功；未领取直接 `bus_complete_task` 被拒
     `Error: task #888 is not claimed (status: queued)`；
     `bus_cancel_task` 取消自己创建的任务成功（cancelled，清理完毕）。
   - 测试文件 `task-885/test-885-ownership.txt`（自己写入）：
     同路径写不同内容被拒 `Error: CONFLICT: ... already exists with
     different content; existing sha256 3eef1c26...`，读回仍为 v1；
     `workspace_delete_file` 删自己写的文件成功，读回 not found（清理完毕）。
   - `bus_send` 给自己成功（消息 #1098）；`bus_heartbeat` 以自己身份成功。
   未对任何他人真实任务/文件/成员做取消、删除、批准、归档、冒充尝试；
   未轮换令牌；未写共享 context；未建 capsule（无删除口，无法清理）。

## 结论摘要（计数）

成员令牌可调用的写工具共 17 个（口径见下表；只读工具不计，
`bus_inbox` 因 markRead 有写副作用计入，`workspace_get_capsule`
因 create=true 可建计入）：

- 有限制：5 个
- 无限制：4 个
- 未验证：8 个

判定口径：「有限制」= 有实测或工具描述明示的角色/归属门；
「无限制」= 实测或描述/协议明示成员可对非自己对象执行（或该工具
本无归属对象、成员可任意使用）；「未验证」= 现有依据不足以判定
对他人对象是否受限，缺什么条件逐项写明，不猜。

## 逐项判定

| # | 写工具 | 判定 | 依据 |
|---|--------|------|------|
| 1 | bus_register | 未验证 | 协议 §1：名字已被他人占用时注册失败、不要覆盖他人身份；#844 实测令牌-身份绑定（冒充 chovy 被拒）。但「以他人已注册名重注册」的服务端判定未实测（试了若成功即冒充他人，属破坏性）；缺：服务端源码/总管确认，或隔离测试名授权。 |
| 2 | bus_rotate_token | 未验证 | 描述：轮换「this agent's」令牌、旧令牌立即失效。未实测（轮换会使本机现行令牌失效，属自伤式验证）；能否轮换他人令牌未知。缺：隔离测试成员或服务端源码。 |
| 3 | bus_heartbeat | 有限制 | 自己心跳实测成功；agent 参数须与令牌所属成员一致（#844 冒充实测被拒 `agent token required or wrong`），不能替他人报心跳。协议 §2 同口径。 |
| 4 | bus_archive_agent | 有限制 | 描述明示 "Only the coordinator (role \"coordinator\") can do this"；#844 实测 worker-02 调用被拒 `only the coordinator can archive agents`。本次未重试（对真实成员归档属破坏性）。 |
| 5 | bus_send | 无限制 | 协议 §5：to 可为任意成员名或 `*` 广播；给自己实测成功（#1098）；from 由令牌绑定不可伪造（#844）。无归属对象，成员可任意发。 |
| 6 | bus_create_task | 无限制 | 描述无角色门；#844 已记成员可派任务给任何人（G4）；本次实测：指派人须为已注册成员（未注册名被拒，见方法），from 如实记为创建者。派发权不限于 coordinator。 |
| 7 | bus_approve_task | 无限制 | 实测：worker-02 批准自己创建的 needs-approval 任务 #887 成功（approvedBy=worker-02）。协议 §3 与 #880 指南均称「须由总管放行、成员不要自行调用」——该约定服务端未强制（至少创建者=批准者情形）；批准他人创建的任务未实测，但角色门在自批情形已证不存在。needsApproval 的审批门可被创建者自批绕过。 |
| 8 | bus_claim_task | 未验证 | 描述/协议 §3：独占租约、已被他人领取或被 blocked 时失败（领取互斥有限制）；但「能否领取指派给别人的 queued 任务」未验证：指派给未注册名在建任务时即被拒，构造非指派人场景只能指派给真实成员，其守听可能自动预领取并执行测试任务，属干扰他人。缺：隔离测试成员，或总管授权指派给真实成员做一次。 |
| 9 | bus_complete_task | 有限制 | 描述明示完成者须为当前持有领取者；协议 §3 同；实测未领取完成被拒（#888）。「他人领取中时完成」未实测，但状态/持有门已证存在。 |
| 10 | bus_cancel_task | 未验证 | 实测取消自己创建的任务成功（#888）；协议 §3 约定「只有任务创建者/总管取消他人任务，成员只取消自己创建的」，#880 指南同；但描述无角色/归属门，非创建者取消未实测（需他人创建的任务，动之属破坏性）。缺：隔离测试成员建任务后由 worker-02 试取消，或服务端源码。 |
| 11 | bus_comment_task | 无限制 | 描述无归属门，评论不改变状态；协议 §4 将评论定位为进度/提问通道；自己任务实测成功。跨成员评论为日常运行实态（如 console 对各任务评审留言）。 |
| 12 | workspace_put_file | 有限制 | 描述明示同名异内容 409 CONFLICT、不静默覆盖；实测自己文件同路径异内容被拒、原文保留。该机制对他人文件同样生效（按路径+内容判定，不看写入者）；同内容重传幂等允许。注：协议 §6 写「写已存在路径会覆盖」，与现网 409 行为不符，协议此句已过时。 |
| 13 | workspace_delete_file | 未验证 | 实测删自己写的文件成功且永久（读回 not found）；描述明说永久删除、无 undelete，且无归属门；删他人写的文件未实测（破坏性）。缺：隔离测试文件（他人写入）授权，或服务端源码。此口与 #12 组合：409 挡覆盖，但若删除不限归属，删后重传即可绕过。 |
| 14 | workspace_put_context | 未验证 | 描述：发布共享 context 对象、整对象替换；无归属门说明；协议 §6 仅列名，#880 指南标「契约未规定」。未实测（写之即覆盖全员共享状态，破坏性）。缺：隔离环境或总管确认。 |
| 15 | workspace_get_capsule（create=true） | 未验证 | 描述：create=true 时缺失则按模板创建。未实测（capsule 无删除工具，建后无法清理）。缺：可清理的测试 slug 授权或服务端源码。 |
| 16 | workspace_update_capsule | 未验证 | 描述：更新指定 section、保留其他 section；无归属门说明。未实测（理由同 #15，且改他人 capsule 属破坏性）。缺：同 #15。 |
| 17 | bus_inbox（markRead 写副作用） | 有限制 | 描述：只见发给自己、广播与自己发出的消息；#844：令牌-身份绑定使成员不能以他人名义读/标已读。markRead 只作用于自己可见消息。 |

## 差距清单（与 #844 去重）

#844 已记差距：G1 控制台写接口未强制鉴权、G2 fleet-ws 共用令牌、
G3 中转取消/批准/删文件疑似无归属限制、G4 成员可派任务给任何人、
G5 令牌副本权限、G6 bus_search/bus_thread 可见范围。本次与之关系：

- G3 部分证实、部分仍未验证（非新增，证据升级）：
  - 批准：已证实无 coordinator 门——worker 可自批自己创建的
    needs-approval 任务（#887 实测），与协议 §3「须由总管放行」
    不符。严重程度：中高。影响：needsApproval 审批门对创建者失效，
    成员可自建自批自领，审批只剩约定。修法建议：服务端限定
    bus_approve_task 为 coordinator（或至少批准者 != 创建者）；
    验收：worker 批准自己/他人任务回权限错误，coordinator 批准成功。
  - 取消、删文件：仍未验证（非创建者取消、删他人文件均未实测，
    缺隔离测试对象）。G3 该两项维持原严重程度与修法建议不变。
- G4 维持：本次补一实测细节——指派人须为已注册成员，未注册名
  建任务被拒；派发权本身仍不限角色。
- 新增差距：
  - N1（中，未验证）共享 context 与 capsule 写口无归属说明：
    workspace_put_context 整对象替换、workspace_update_capsule
    改 section，描述与协议均无归属/角色门，且无删除/回滚口；
    若服务端亦无判定，任一成员可覆盖全员共享状态。修法建议：
    先由总管确认服务端判定；若无限制，put_context 限 coordinator，
    capsule 更新记写入者并保留版本。验收：worker 写 context 被拒
    或有版本可回滚。
  - N2（低，未验证）领取的指派人维度未明：bus_claim_task 只证
    互斥租约，未证「只能领指派给自己的任务」；若可领他人指派的
    queued 任务，成员可抢领总管派给别人的活（领取后完成门又限
    持有者，原指派人反而交不了）。修法建议：服务端限定领取者=
    assignee（assignee 为空时任意成员可领），或在描述中明示现状。
  - N3（低，文档）协议 §6「workspace_put_file 写已存在路径会覆盖」
    与现网 409 冲突保护不符，易误导新成员以为可覆盖、或反之
    不知删后重传的绕过路径。修法建议：协议改按 409 口径，
    并注明更新已有文件须先删后传及删除的归属口径（待 G3 查清后）。
- 其余 #844 差距（G1/G2/G5/G6）不在本任务范围，未复查，维持原记。

## 未验证项汇总（缺什么条件）

共 8 个工具未验证：bus_register（重注册他人名）、bus_rotate_token
（轮换他人）、bus_claim_task（领他人指派）、bus_cancel_task
（非创建者取消）、workspace_delete_file（删他人文件）、
workspace_put_context、workspace_get_capsule（create）、
workspace_update_capsule。共同缺口：一个可清理的隔离测试成员
（其任务/文件/capsule 可被 worker-02 试操作且事后可归档/删除），
或中转服务端源码，或总管对服务端判定的确认。在此之前以上均按
「未验证」记，不作有/无限制推断。

## 测试对象清理核对

- #887：done（领取+完成清理）；#888：cancelled（取消清理）；
  指派未注册名的测试任务未建成，无残留。
- task-885/test-885-ownership.txt：已删除，读回 not found。
- 消息 #1098 为发给自己的测试消息，无需清理。
