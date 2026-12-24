---
id: adr-20261224-sync-facts-with-code
c3-seal: 36d0cccecfeefdcaf0564069c22f09995d6b771015e43d49eaf656d79ff31357
title: sync-facts-with-code
type: adr
goal: 'Bring the live architecture facts back in line with the code: fill the system fact, replace the retired test and type-check commands, and correct every claim about names, files, flows and limits that the code contradicts.'
status: done
date: "2026-12-24"
---

## Goal

Bring the live architecture facts back in line with the code: fill the system fact, replace the retired test and type-check commands, and correct every claim about names, files, flows and limits that the code contradicts.

## Context

Facts are frozen, so each one only changes when a unit touches it, while the code moved on through the Vite+ migration, the workspace shell, new providers and several renames. A scan of every identifier and path in the facts against the tree found about fifty names that exist nowhere in the code, about ninety-five verification cells that run `bun test`, which the repo forbids, and a system fact whose goal and title were still template placeholders. Reading each fact against its owning modules then found more: components described as the wrong shape, such as a diff store hydrated from tool entries, and rows about code that was removed, such as an orchestration queue. An agent that reads a fact before it codes acts on these claims, so a wrong one costs more than a missing one.

## Decision

Correct the facts in one unit of block patches, one per changed block. Each new claim was checked in the owning module before it was written, and text the code agrees with was left alone. The test command is `bun run test <file>`, which accepts a path prefix because Vitest filters by substring, and the type gate is `bun run typecheck`. Names a rule quotes as a wrong example stay. Stack facts (c3-122, c3-239, c3-314) are not touched because another branch removes that feature. Ten facts are left to adr-20261224-unblock-legacy-facts: c3-237, c3-312 and every ref listed below as `review`. They carry sections their canvas does not list, such as `Not This`, `Scope` and `Files`, and the apply gate refuses any patch against them until that is settled. No code, boundary, component or reference edge changes. The `.c3/eval` bindings and `code-map.yaml` are plain files and were corrected beside this unit.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | Goal, heading and Goal section were unfilled template placeholders; the provider list named two of the five providers; the event sourcing constraint claimed boards and settings | c3-0#n3@v1:sha256:5a5a3f2537f84a7b219a0894ea28a714322ae36ef90bcf1963d8ff838d69c0c6 | Text only; the refs and rules it cites still govern it |
| c3-1 | container | Component rows named a project-first sidebar, a per-project pane tree and a data location setting that do not ship; one row was cut mid-sentence | c3-1#n12324@v1:sha256:52b6e73248f2cc65212a00ad52b36f7e616d07ad13666338088d0294b290111e | Text only; the refs and rules it cites still govern it |
| c3-101 | component | Rows named a commandResult envelope, an auth.required event and port helpers the socket does not have | c3-101#n12359@v1:sha256:c97c414537b34b5e671883e9f0324b05463f3ecb4c891a9ac35fd4235c500427 | Text only; the refs and rules it cites still govern it |
| c3-102 | component | Rows named useSidebarStore and useTerminalStore, and put provider keys in the preferences store | c3-102#n12407@v1:sha256:631f5de58393ac251c8f6992bc6825e41e62ac9d103ad703866623cd00db5898 | Text only; the refs and rules it cites still govern it |
| c3-103 | component | Rows called every primitive stateless and put cn in the ui folder | c3-103#n12459@v1:sha256:2e518039b0afd072e64317a2b65507bd925f56b655bc49e416b5491cb6285683 | Text only; the refs and rules it cites still govern it |
| c3-104 | component | Phone rows cited mobileLayout.ts and PHONE_MIN_TAB_WIDTH; phones now show one tab header with a switcher | c3-104#n12505@v1:sha256:514c18b34d65ce07b61fe26d7a4958dff7e3fd264cde960ba0e7f66e3443fc86 | Text only; the refs and rules it cites still govern it |
| c3-110 | component | Rows named socketClient, a login overlay and a disconnected banner; the route and width lists were short | c3-110#n12592@v1:sha256:6649bef39d9c3196b8735d9b8b410ec95987022381911d98cb4ffd9db6267b60 | Text only; the refs and rules it cites still govern it |
| c3-111 | component | Rows described a project-first sidebar with a client-stored order; two rail views ship and the server owns the order | c3-111#n12633@v1:sha256:9a68581b7d3d92515208ddddbfa36d1516e4fec81824467328e0632b844d9dcb | Text only; the refs and rules it cites still govern it |
| c3-112 | component | Rows named chatView and two routes, and described composer focus as scroll following | c3-112#n12685@v1:sha256:264456133cabd20d9b86707046fc55580001161f5313799118b45a0b3dd5482e | Text only; the refs and rules it cites still govern it |
| c3-113 | component | Rows named chatView and a KannaTranscript component, and had the row gap reversed | c3-113#n12741@v1:sha256:a9873bc0730cfc6f5ebc5d3a1aa8c147ff54d074541cd9ea44923b3ce3444116 | Text only; the refs and rules it cites still govern it |
| c3-114 | component | Rows named an EntryKind dispatch map; the renderer is a switch in KannaTranscript.tsx | c3-114#n12801@v1:sha256:7d047436bfa739971daec98c3043c23c153a70d1bacd5abd02a05e9d9e4877b1 | Text only; the refs and rules it cites still govern it |
| c3-115 | component | Rows gave the wrong Lexical version, slash entry scope, held-send behaviour and share control | c3-115#n12864@v1:sha256:651d0c651d715e6e2bfe25b92f24ad34ebe2e18c718f2250d2b4142cb43bae8f | Text only; the refs and rules it cites still govern it |
| c3-116 | component | Rows named commands, providers, a data location setting and auto-update controls the page does not have | c3-116#n12899@v1:sha256:1713c861cf8df0cc0bc633bdbaee1314c8183efb4ee8b97d09bad5d5c3a90112 | Text only; the refs and rules it cites still govern it |
| c3-117 | component | Rows named discoveryView and LocalProjectsPage as the /projects page; ProjectsDirectoryPage is | c3-117#n12964@v1:sha256:ae34d0411c8e7329a05e2caeca78aa586275f42ea487ec46dfd5fbcd90924429 | Text only; the refs and rules it cites still govern it |
| c3-118 | component | Rows promised a terminal disconnected message with retry and named a test that does not cover resize | c3-118#n13033@v1:sha256:1c47c9bb0e291394aa504d8ad75f3724b8f0e3e57278ff9a886053bf39d95185 | Text only; the refs and rules it cites still govern it |
| c3-119 | component | Rows said a rejected move waits for the next snapshot; the client restores the previous view | c3-119#n13068@v1:sha256:6bf7d5e7aeaf989165603a8dc0e042d414219d2642d8c59b585fc94e3a28fdf6 | Text only; the refs and rules it cites still govern it |
| c3-120 | component | Rows left out cron.update and named the wrong links to /cron | c3-120#n13128@v1:sha256:e1e9079dbbd9f7ca93a859be56c4516d6ffd920875486a7cbef76430cd6c7211 | Text only; the refs and rules it cites still govern it |
| c3-121 | component | Rows said bundles load from a Blob and mount a Settings page; they load from a server URL and Settings only lists plugins | c3-121#n13151@v1:sha256:88c84729b9ea83cda7d7ffcc968692111af577ce4c601ac0947ae33f0fba6baf | Text only; the refs and rules it cites still govern it |
| c3-123 | component | Rows named the tunnel component as the share view, described the transformer list wrongly and carried two ungrounded checks | c3-123#n13223@v1:sha256:07aa9187c882dbdfb0bc374dfcb9411ce60ebb64c1eed5b03f935206d00cd4e4 | Text only; the refs and rules it cites still govern it |
| c3-124 | component | Rows named the wrong auth status store and overstated the snippets test | c3-124#n13270@v1:sha256:a681852f222ffa008f0a8c8fb511a4886425efb81c5d500dca652f4f16350396 | Text only; the refs and rules it cites still govern it |
| c3-125 | component | The consumer row named the wrong navigation entry | c3-125#n13309@v1:sha256:59f88188f9959d9778c7335dbeeec88fa2c15f4efc764d32df71411360941abb | Text only; the refs and rules it cites still govern it |
| c3-126 | component | Rows gave a wrong command count, left Antigravity out of the Auto limit and cited a CLAUDE.md section that moved to a skill | c3-126#n13358@v1:sha256:348b7a603996dd8ec3fd81c5fedf17e6a040888449272559ce4d1ead4689f609 | Text only; the refs and rules it cites still govern it |
| c3-2 | container | A responsibility described an OrchestrationQueue that does not exist; the goal named two providers; component rows were stale | c3-2#n13403@v1:sha256:8b34ae9ba46698162f14a3ad04e2cf28b4999741e06e638905211ffac045a066 | Text only; the refs and rules it cites still govern it |
| c3-201 | component | Rows put runtime mode selection, flag parsing and supervision in the wrong place and missed exit code 75 | c3-201#n13468@v1:sha256:69a10fb019357ad7bbb69ca6a6c3744558e71516cf01d934d618db2ac37fee02 | Text only; the refs and rules it cites still govern it |
| c3-202 | component | Rows named a share viewer bundle path that is not served and the wrong public share route | c3-202#n13541@v1:sha256:d4e0746ee833d8df07a7efe68f91fa57b5c864c308bcab56dea4aa1090e27f69 | Text only; the refs and rules it cites still govern it |
| c3-203 | component | Rows named attachAuth and a gate over all HTTP; the gate covers /ws and /api | c3-203#n13576@v1:sha256:79b13f2ba272a9117a9b0461b740904714acffd5e7c996c54f4238655fc94ca7 | Text only; the refs and rules it cites still govern it |
| c3-204 | component | Rows named eventsLog and uploadsDir and claimed the data dir layout, which branding and event-logs.ts own | c3-204#n13630@v1:sha256:0dac2cd03455c181ac056c1ac0e8404404e8873cba670e165c330a24c2e7b626 | Text only; the refs and rules it cites still govern it |
| c3-205 | component | Rows put tunnel, share and push events and the event constructors in events.ts | c3-205#n13688@v1:sha256:d28e8cfc8e4a8b35cbfd01a47df52bf5515a81556ef83c326674454627acdf47 | Text only; the refs and rules it cites still govern it |
| c3-206 | component | Rows named append, replay and compact methods, an fsync and a size-triggered compaction that do not exist | c3-206#n13728@v1:sha256:01c95d973dced5c332703b40db32d3b5b03f30fbfe2c3bebd1b4d30857f7b778 | Text only; the refs and rules it cites still govern it |
| c3-207 | component | Rows described subscriptions and stored projections; the module is pure derive functions | c3-207#n13802@v1:sha256:5274d202fdee165db03e6f8b9e147b2a4a55c927af1c890efb73c5fd8a69d3d1 | Text only; the refs and rules it cites still govern it |
| c3-208 | component | Rows named a commandResult push and a listener count assertion that do not exist | c3-208#n13872@v1:sha256:f424721105a40acd8fc58f1429f51dfc9f5c775c06b0058e6f9045eb3835b425 | Text only; the refs and rules it cites still govern it |
| c3-209 | component | Rows named spawn and signalAndWait with a timed escalation that does not exist | c3-209#n13909@v1:sha256:3fbb2fd2a0a0f863c41d11c20b8ff3fb32c1ff2ae438401624a374c11dc03b1b | Text only; the refs and rules it cites still govern it |
| c3-210 | component | Rows named mermaidGuard and runTurn(command) and left out Antigravity, custom endpoints and the PreToolUse boundary guard | c3-210#n13955@v1:sha256:547618c94223b7be6a2906b966c40e1642037848e7967afe41ce5046c1a231c5 | Text only; the refs and rules it cites still govern it |
| c3-211 | component | Rows said the protocol declares no tools and named runTurn, cancel and an automatic child restart | c3-211#n14051@v1:sha256:c3234c3257cff3c2dd90eced2f2d6a0163395b1b8b2c29f4b210598bb2fb59e8 | Text only; the refs and rules it cites still govern it |
| c3-212 | component | Rows placed the catalog data here; it is declared in shared code | c3-212#n14100@v1:sha256:62d060693d410dd7a88b2c08ca3af1d8918946cc7ab9f80cf7500394577e6f0a | Text only; the refs and rules it cites still govern it |
| c3-213 | component | Rows named generateCommit(diffRef) and missed the configured OpenAI-compatible provider that is tried first | c3-213#n14136@v1:sha256:3eeb4ac39d81fc02f4f7b72be2288061673c43e0c4bbca5633c150e5744d2d1d | Text only; the refs and rules it cites still govern it |
| c3-214 | component | Rows described a background scanner and a manual rescan | c3-214#n14188@v1:sha256:7712e6673114c9b796f5901828cf711bce1133cddb089e3c45e248c3f0247857 | Text only; the refs and rules it cites still govern it |
| c3-215 | component | Rows named diffsForChat and a store hydrated from tool entries; the store reads git per checkout | c3-215#n14226@v1:sha256:6cf3761fff2addf6878b3164989acf587015c9202b28a6dac7282c99c4f5f12a | Text only; the refs and rules it cites still govern it |
| c3-216 | component | Rows named openPty and a kill on disconnect; the terminal survives a disconnect | c3-216#n14279@v1:sha256:05967bc26090d63f14f67ebf190159099aada33ba0dbf6930e8682b7df40e8ed | Text only; the refs and rules it cites still govern it |
| c3-217 | component | Rows put uploads under the data dir and claimed upload events and two tests that do not exist | c3-217#n14324@v1:sha256:445e1733008d71e2229379adb626b91409dab6a31be1192c6ed254e24a8951a1 | Text only; the refs and rules it cites still govern it |
| c3-218 | component | Rows named startTunnel, a settings-based named tunnel and a local-only fallback | c3-218#n14379@v1:sha256:e228b04e20a4037b82139c7f906ce94146567553262d436fdab6bddfb61c421e | Text only; the refs and rules it cites still govern it |
| c3-219 | component | Rows described a timer loop and applyUpdate; checks run on request | c3-219#n14425@v1:sha256:8459709c2b2e817aac18d97b8bc77bd686513c68d595164b5f1af2c3cb7ccade | Text only; the refs and rules it cites still govern it |
| c3-220 | component | Rows described a restart command, a drain and a grace timeout; restart.ts holds the exit-code contract | c3-220#n14470@v1:sha256:5304c640b59d6ed92436eb8a7f67b27dfa411a0a8cdb82f37cd14763ccb23d01 | Text only; the refs and rules it cites still govern it |
| c3-221 | component | Rows claimed URL opening and a scheme allowlist | c3-221#n14515@v1:sha256:ab3eb46b54e7bd486e601ba7655b458ce1ea3b80c4b61b331b1713f52f03fb40 | Text only; the refs and rules it cites still govern it |
| c3-222 | component | Rows named keybindings.set and the wrong file location | c3-222#n14560@v1:sha256:c0e75d13d32beb4496210ff423607627194cfd9199e73c0dcfbf15b17cf1fe45 | Text only; the refs and rules it cites still govern it |
| c3-223 | component | Rows claimed a tunnel ends on chat close and named the wrong settings and MCP owners | c3-223#n14612@v1:sha256:076a51920d02bfbbf06765771e8ef4b3fda8ae925845e83b006467c5a22c3bbb | Text only; the refs and rules it cites still govern it |
| c3-224 | component | Rows gave the wrong reservation type, ephemeral callers and token destination | c3-224#n14679@v1:sha256:d89b85498e90cb35b79d0fcdd3f3a8b11e776627d7d6a1dd6fb3758b8ffb8c58 | Text only; the refs and rules it cites still govern it |
| c3-226 | component | Rows named cancelAllForSession and makeClaudeSessionHandle, offered the server to Codex and claimed a per-run path limit on beacon calls | c3-226#n14741@v1:sha256:cb1f22f6001805e051de904e7eaa3080d7f9ccf81498d22b2dd637445abe0bd4 | Text only; the refs and rules it cites still govern it |
| c3-227 | component | Rows named events, a command and a wakeAt field that do not exist, and a fallback backoff | c3-227#n14797@v1:sha256:a6134fa4ab62c0488f93e31f0003e4d54adf344365ed5a7cbad90aaedbe7247f | Text only; the refs and rules it cites still govern it |
| c3-228 | component | Rows named WsEnvelope, requestedTtlHours, ShareSnapshot, share.token_expired, a missing test and the wrong folder | c3-228#n14863@v1:sha256:55614e8b78d1d74ca4726c34c588dea9759686f156b1426131f2dbc5534897bb | Text only; the refs and rules it cites still govern it |
| c3-229 | component | Rows named WorkflowRunFile, createJsonlEventParser and a per-chat subscribe signature | c3-229#n14948@v1:sha256:edf754841f5f6ecd4fa7edc14964251f8a7ff2b1846cd5043ddd0cfc76bb4d9b | Text only; the refs and rules it cites still govern it |
| c3-230 | component | Rows gave the wrong stale-on-failure bound, input type and consumers | c3-230#n15036@v1:sha256:69e22e57df5a9ba3885f8717d43a5f0f3c0a676c958d584b3128b7cda7f9d930 | Text only; the refs and rules it cites still govern it |
| c3-231 | component | Rows left MCP skills out of the command list and named the wrong boot owner | c3-231#n15094@v1:sha256:19a78f8f006b08cf53785df39ef079a79f05602cf72ad0b7ec30c72259c2308c | Text only; the refs and rules it cites still govern it |
| c3-232 | component | Rows described tracker polling and an in-memory conflict queue, and listed too few commands | c3-232#n15159@v1:sha256:e602090f3d61cf14ce2a81cc3580ad350e5a0e07db4247ea7fa5c01c8c4a23e5 | Text only; the refs and rules it cites still govern it |
| c3-233 | component | Rows left out time_budget, named the wrong fold function and listed wrong confirm options | c3-233#n15215@v1:sha256:0569c5c16ed04b885dd86f4933a3e1ac7bcb3443f1c42befc95da436f05e414a | Text only; the refs and rules it cites still govern it |
| c3-234 | component | Rows named an openIssues argument and one adapter, and described the old ticket lifecycle | c3-234#n15273@v1:sha256:cd45ebfe6922cd4ad195f0c2aca0c0c8197be3dd3dc38be085a1735c6bc16828 | Text only; the refs and rules it cites still govern it |
| c3-235 | component | Rows described a paths allowlist the gitleaks config does not have | c3-235#n15326@v1:sha256:ed9f5f839e5d6bf6e7132d82aee8bffd7c917a52382b084f2e0120c198fa2733 | Text only; the refs and rules it cites still govern it |
| c3-236 | component | Rows gave the wrong breach count and inputs and cited a CLAUDE.md section that is now one bullet | c3-236#n15374@v1:sha256:dc1d49a18ebed3e1dea577a23ade18ad59be9a51dc50eca1a850b37d60468adc | Text only; the refs and rules it cites still govern it |
| c3-238 | component | Rows named the wrong owners for settings and MCP tools and too few adapters | c3-238#n15495@v1:sha256:4d3f10031bd5631164d2039a3a91c24bcd87163cb2dfa986b7c28e70cbd67abb | Text only; the refs and rules it cites still govern it |
| c3-240 | component | One verification cell was ungrounded | c3-240#n15624@v1:sha256:eb53f99fe60d326064bdd4dffade3311d0bbf19dfe730dba3402ef1f2e8e3c28 | Text only; the refs and rules it cites still govern it |
| c3-241 | component | Rows said the pair client stores a server key, and left out the script that proves the executable | c3-241#n15649@v1:sha256:f594c35921aa824dedb9ad0b2b0eac1be61cc2f49967fbc16df84c1d8c3fac51 | Text only; the refs and rules it cites still govern it |
| c3-242 | component | Rows were wrong on idempotency keys, the redacted OAuth fields and the client address source | c3-242#n15705@v1:sha256:edf2f791ef52845d1707d0a092ab4c211687a86ae663ee5a0ebba217d1802697 | Text only; the refs and rules it cites still govern it |
| c3-243 | component | Rows named claimDelivery and takeToken and the wrong file as the fs call site | c3-243#n15764@v1:sha256:06c2b3619df1413eb5f1045343ca56ce5970faa5c7f2901bc3bd453e60d38bf8 | Text only; the refs and rules it cites still govern it |
| c3-244 | component | Rows named push.sendTest and said the log is never rewritten | c3-244#n15816@v1:sha256:d53e9eed74e7afc449e7a75599668a96d775dcbf64d11fa40e43183f24d1a7bd | Text only; the refs and rules it cites still govern it |
| c3-245 | component | The purpose said no output copies the CHANGELOG; the site build does | c3-245#n15849@v1:sha256:219694474fba7fc63c46d0a53581118ddecfdd15961bc04d2bfc798f2ab0f0ff | Text only; the refs and rules it cites still govern it |
| c3-246 | component | Rows described the subject table, the null kinds and the boot function wrongly and cited a moved CLAUDE.md section | c3-246#n15871@v1:sha256:e504232d891e2ed9eed639f2df88a698538f629d5901060460b03b76d57bf1e9 | Text only; the refs and rules it cites still govern it |
| c3-247 | component | Rows named createInboxServices and seventeen commands, and were wrong on retry routes, draft origins and takeover | c3-247#n15912@v1:sha256:9b8c8b686bb85ea85a0286540e8ddb631a7b6879c5dc09b5c319f817dbd8ae83 | Text only; the refs and rules it cites still govern it |
| c3-248 | component | Rows left out sendFromNotification and the other SDK-session providers, and cited a moved CLAUDE.md section | c3-248#n15977@v1:sha256:6b7856ec2901bd427d4d4db58c595c70ddb2d6514d090ec6cb3d1f1f9b1f99d7 | Text only; the refs and rules it cites still govern it |
| c3-249 | component | Rows left out Antigravity and had the refusal order wrong | c3-249#n16012@v1:sha256:74e427829251126eaaf540cf6daea1b9d20cb32f839fa3240e66651201714048 | Text only; the refs and rules it cites still govern it |
| c3-250 | component | Rows left out the bearer expiry restart and part of the bridge tool set | c3-250#n16050@v1:sha256:7e073200762df96ba903530abd34e0135248bc8f9876048d74c5295e072dbc00 | Text only; the refs and rules it cites still govern it |
| c3-3 | container | Rows named two providers and client use of token pricing; one row was cut mid-sentence | c3-3#n16105@v1:sha256:0c635f779ad53ac065e4aa0d783aac65dfca826f95d3c934adb054ba4a5d17e6 | Text only; the refs and rules it cites still govern it |
| c3-301 | component | Rows named hasAutomation and the wrong file for subagent types | c3-301#n16161@v1:sha256:182f44523e313eed63c18589e16358dab9e5b79f275fa2e8c4b79f1eb28a6754 | Text only; the refs and rules it cites still govern it |
| c3-302 | component | Rows named WsInbound and WsOutbound; the unions are ClientEnvelope and ServerEnvelope | c3-302#n16175@v1:sha256:88d53b7a050954ddb380e6adfef21e5efaa34f3cf222c23c8403724a4b4ae7e2 | Text only; the refs and rules it cites still govern it |
| c3-303 | component | Rows named ToolEntry and hydrateToolInput; the code has NormalizedToolCall and normalizeToolCall | c3-303#n16230@v1:sha256:721d1625d8c68bd5915bc183b8d483e3151346a19b94e75b9951408a9cfa4ff5 | Text only; the refs and rules it cites still govern it |
| c3-304 | component | Rows named DEFAULT_PORT, DEV_OFFSET and a port env var the server does not read | c3-304#n16295@v1:sha256:db09a0903f0410ebd28f6368d6c07f550535a2ff20018854e9622a5ee527d543 | Text only; the refs and rules it cites still govern it |
| c3-305 | component | Rows named a DATA_DIR constant and env key building | c3-305#n16333@v1:sha256:64017ff5abb69172a2fc1a58b678a1b8f59c8c79319502bbf78f6ec6857c8a69 | Text only; the refs and rules it cites still govern it |
| c3-306 | component | Rows named QR and public URL types; the module holds ShareMode and the session-share types | c3-306#n16371@v1:sha256:45886da28cd8d0dbdcddeabeb952f1cead15255275cd6053afec5a1cb3b6b5c9 | Text only; the refs and rules it cites still govern it |
| c3-307 | component | Rows named client importers, the wrong call sites and no Antigravity path | c3-307#n16417@v1:sha256:14a028fdc2e6908ed45f65d58ebf938eae1db26be1f5e99c38a8452019a53fb7 | Text only; the refs and rules it cites still govern it |
| c3-310 | component | Rows said the client decodes payloads and computes ranks; only the server does | c3-310#n16487@v1:sha256:086e3688cb5647f5503b77902bc47fc562cca2989fcfd5b752939764865352a2 | Text only; the refs and rules it cites still govern it |
| c3-311 | component | Rows named CronFields and left out six-field schedules and time_budget | c3-311#n16529@v1:sha256:9c3c9b0baf6417f457dde0a76bf6ec75a1a5e26ce586c01b662b7150d9b286b6 | Text only; the refs and rules it cites still govern it |
| c3-313 | component | The log ring row claimed truncation on UTF-8 boundaries | c3-313#n16637@v1:sha256:e1ccc9f75d3013827f7ef653ffbe40fe4f83939497e87dbcc0ee9b69f6bbf4c1 | Text only; the refs and rules it cites still govern it |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-colocated-bun-test | Still wrong after this unit: the live test row named a guard the one live test does not use | ref-colocated-bun-test#n16724@v1:sha256:b5d26b52fd292884cbd6652464f4fc9246bc16da39e167ea6749f8c08e3b4900 | review |
| ref-cqrs-read-models | Still wrong after this unit: the rows named sidebarView, chatView and projectsView, which do not exist | ref-cqrs-read-models#n16757@v1:sha256:57e805918677ce0879020cb3511745af4014eb16b3440bd831d617b9cf5112e4 | review |
| ref-event-sourcing | Still wrong after this unit: the log list and the compaction condition were out of date | ref-event-sourcing#n16784@v1:sha256:167e6cb28497074823ccd46e50facdb7629367614891267d31cd0c9e37eaf65a | review |
| ref-local-first-data | Still wrong after this unit: it put every path in paths.ts and every surface behind the password | ref-local-first-data#n16815@v1:sha256:6b71d8a9c2f48d47b9acda0a867f9936d76727141dc2efbbdfead90101e7fd49 | review |
| ref-provider-adapter | Still wrong after this unit: it left out Antigravity and the configured helper provider | ref-provider-adapter#n16848@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 | review |
| ref-side-effect-adapter | It named ESLint and quoted old versions of its golden files | ref-side-effect-adapter#n16880@v1:sha256:c110f735c919a73d5ee49d9daf9cf31433542b4923d40dbc4217628c8345b074 | update-ref |
| ref-strong-typing | Cited by most corrected components; its text already matches the code | ref-strong-typing#n16919@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af | comply |
| ref-tool-hydration | Still wrong after this unit: it said every provider hydrates through tools.ts | ref-tool-hydration#n16952@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e | review |
| ref-ws-subscription | Still wrong after this unit: it named WsInbound and WsOutbound and denied the chat.ops deltas | ref-ws-subscription#n16993@v1:sha256:6bbb0bcea0c1568242ad57e03c3037a8a44e9d76c17a8be68c084e8bb29d804e | review |
| ref-zustand-store | Still wrong after this unit: it said server snapshots never live in a store | ref-zustand-store#n17022@v1:sha256:a85250f22df2cc5782b4e86c37c3af5e0846de9fda49e7a3840006a69795f795 | review |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | Its golden example used a relative import the lint rules forbid | rule-colocated-bun-test#n17055@v1:sha256:2cde48960d33e8bd1cf679aa949c859af6b16e802e41fd67409352b75a3e810a | update-rule |
| rule-mcp-name-reserved | Its golden example called toSdkEntry, which does not exist | rule-mcp-name-reserved#n17090@v1:sha256:7dd865347da488c52518c43be169c9703b2292f8340d00208c225a37f6f7b1d3 | update-rule |
| rule-strong-typing | Its golden example and rows named WsEnvelope, KannaEvent and a two-provider union | rule-strong-typing#n17113@v1:sha256:6ac14d604bb82ccaa7e2f7795a22f49037102a198c2825c55924a09f27b77c31 | update-rule |
| rule-zustand-store | Its golden example named PersistedPreferencesState and one server-fed store | rule-zustand-store#n17145@v1:sha256:b3c8386bdf3fddc754e6eecc637cbfa41bdbe8c74adce78190db87d465115d67 | update-rule |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Correct each fact when its component is next changed | The scan shows this does not happen: the `bun test` cells survived the runner migration that banned the command |
| Fix only the names the scan found | The rows around a stale name were usually wrong too, for example a component that never had the store its row named |
| Delete the detailed rows instead of correcting them | The contract and safety rows are what an agent reads before it edits a module, so removing them loses the reason to keep the facts |

## Verification

| Check | Result |
| --- | --- |
| `c3x check` | Exits ok with no issues |
| `c3x eval` | All 83 bindings hold |
| Identifier and path scan of `.c3` facts this unit patched, against `git ls-files` | Only file-name patterns, runtime data files and deliberate negative examples remain |
| `bun --bun vp test list --filesOnly src/server/board-` | Lists the board test files, so a path prefix still works as a filter |
