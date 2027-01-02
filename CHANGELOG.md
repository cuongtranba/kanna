# Changelog

> **Heads up — the version number went backward on purpose.**
> On 2026-07-10 we rolled `main` back to **v0.105.0**. Everything released
> between **v0.106.0 and v0.108.2** was removed from the main line because of a
> problem introduced in that range. Nothing is permanently lost — those
> versions still live under their git tags (`v0.106.0` … `v0.108.2`) if we ever
> need to bring a piece of them back. If you had v0.106–v0.108 installed,
> updating now will take you *down* to v0.105.0, which is expected.

## [1.164.2](https://github.com/cuongtranba/kanna/compare/v1.164.1...v1.164.2) (2027-01-02)


### Performance Improvements

* **chat:** keep the composer and chat header still while a reply streams ([#2007](https://github.com/cuongtranba/kanna/issues/2007)) ([b6dcb52](https://github.com/cuongtranba/kanna/commit/b6dcb5270f8ad8499914abc9219a4d005da590c6)), refs [#2003](https://github.com/cuongtranba/kanna/issues/2003)

## [1.164.1](https://github.com/cuongtranba/kanna/compare/v1.164.0...v1.164.1) (2027-01-02)


### Bug Fixes

* **inspector:** wrap long lines when reviewing a file ([#2005](https://github.com/cuongtranba/kanna/issues/2005)) ([e9761f2](https://github.com/cuongtranba/kanna/commit/e9761f2d185399642b7810f9669d399a7402c549))

## [1.164.0](https://github.com/cuongtranba/kanna/compare/v1.163.3...v1.164.0) (2027-01-02)


### Features

* **chat:** animate the icons that show work or need the user ([#2001](https://github.com/cuongtranba/kanna/issues/2001)) ([d08b7cd](https://github.com/cuongtranba/kanna/commit/d08b7cd0df6a20e32f0b349b86f8d32f0b3a996a))
* **chat:** read chat tab state by selector and gate renders ([#2004](https://github.com/cuongtranba/kanna/issues/2004)) ([88e1f80](https://github.com/cuongtranba/kanna/commit/88e1f8092db6782b62a7c23fe0898c2d682ac3b3))

## [1.163.3](https://github.com/cuongtranba/kanna/compare/v1.163.2...v1.163.3) (2027-01-01)


### Bug Fixes

* **process-utils:** find commands on PATH when the login profile is broken ([#1997](https://github.com/cuongtranba/kanna/issues/1997)) ([1f0ce32](https://github.com/cuongtranba/kanna/commit/1f0ce329fdf3d7f319782fd5a8a376260aaea0cb)), refs [#1993](https://github.com/cuongtranba/kanna/issues/1993)
* **ui:** apply a Don't Make Me Think pass to the interface ([#1994](https://github.com/cuongtranba/kanna/issues/1994)) ([aecfeeb](https://github.com/cuongtranba/kanna/commit/aecfeebfff0b8ceb8f49f036e8a25cc3bb54af93))

## [1.163.2](https://github.com/cuongtranba/kanna/compare/v1.163.1...v1.163.2) (2027-01-01)


### Bug Fixes

* **inspector:** review a written file from the transcript when it is gone from disk ([#1991](https://github.com/cuongtranba/kanna/issues/1991)) ([b9fd9e0](https://github.com/cuongtranba/kanna/commit/b9fd9e0a78d75d336b334c817b632971fe668bbf))

## [1.163.1](https://github.com/cuongtranba/kanna/compare/v1.163.0...v1.163.1) (2027-01-01)


### Bug Fixes

* **files:** keep download cards reachable in a worktree chat ([#1989](https://github.com/cuongtranba/kanna/issues/1989)) ([092abe4](https://github.com/cuongtranba/kanna/commit/092abe4800db0dcb34448478b097b5d8bf51abaf))

## [1.163.0](https://github.com/cuongtranba/kanna/compare/v1.162.0...v1.163.0) (2027-01-01)


### Features

* **notifications:** one notification with an in-app part and a device part ([#1987](https://github.com/cuongtranba/kanna/issues/1987)) ([9ca32dc](https://github.com/cuongtranba/kanna/commit/9ca32dc49f219482eb5a857a203a44e4a05c79c2))

## [1.162.0](https://github.com/cuongtranba/kanna/compare/v1.161.1...v1.162.0) (2026-12-31)


### Features

* **openrouter:** show a retiring model's date in the model picker ([#1980](https://github.com/cuongtranba/kanna/issues/1980)) ([e098450](https://github.com/cuongtranba/kanna/commit/e098450f6edeec9220993b845d77b101d896e70d)), refs [#1977](https://github.com/cuongtranba/kanna/issues/1977)

## [1.161.1](https://github.com/cuongtranba/kanna/compare/v1.161.0...v1.161.1) (2026-12-31)


### Bug Fixes

* **runs:** let chats that share a folder run at the same time ([#1982](https://github.com/cuongtranba/kanna/issues/1982)) ([c6793da](https://github.com/cuongtranba/kanna/commit/c6793da6923389bd67f585b6ab62ee57eadb777d))

## [1.161.0](https://github.com/cuongtranba/kanna/compare/v1.160.1...v1.161.0) (2026-12-31)


### Features

* **inspector:** show which lines an edit changed when an edited file is opened ([#1979](https://github.com/cuongtranba/kanna/issues/1979)) ([1615484](https://github.com/cuongtranba/kanna/commit/1615484bbe9cd6c6f76ee78eeecdc8da15b6f921))

## [1.160.1](https://github.com/cuongtranba/kanna/compare/v1.160.0...v1.160.1) (2026-12-31)


### Bug Fixes

* **client:** keep the Inspector toggle in the chat header beside an open Inspector ([#1976](https://github.com/cuongtranba/kanna/issues/1976)) ([026bc33](https://github.com/cuongtranba/kanna/commit/026bc334846803906d0c3d88d789e6ea1bdcd50c))

## [1.160.0](https://github.com/cuongtranba/kanna/compare/v1.159.0...v1.160.0) (2026-12-31)


### Features

* **client:** group the chat header and drop the resting status ([#1971](https://github.com/cuongtranba/kanna/issues/1971)) ([ca55581](https://github.com/cuongtranba/kanna/commit/ca555819914d5eb73763f93fd6eb7fefa704a51c))
* **inspector:** review a file as its rendered preview or its source ([#1974](https://github.com/cuongtranba/kanna/issues/1974)) ([10cade6](https://github.com/cuongtranba/kanna/commit/10cade6a2bb219afd9889b976b109f83146094a5))

## [1.159.0](https://github.com/cuongtranba/kanna/compare/v1.158.2...v1.159.0) (2026-12-31)


### Features

* **cloud:** stream a cloud session into its chat while it is idle or asking ([#1972](https://github.com/cuongtranba/kanna/issues/1972)) ([0c6b40f](https://github.com/cuongtranba/kanna/commit/0c6b40f1d156672f67d54a672321cfec3a41c4a6))

## [1.158.2](https://github.com/cuongtranba/kanna/compare/v1.158.1...v1.158.2) (2026-12-31)


### Bug Fixes

* **inspector:** review a cloud session's file from the transcript copy ([#1969](https://github.com/cuongtranba/kanna/issues/1969)) ([0d3ec75](https://github.com/cuongtranba/kanna/commit/0d3ec7592f43f7059905b59dbec14e236d4fd146))

## [1.158.1](https://github.com/cuongtranba/kanna/compare/v1.158.0...v1.158.1) (2026-12-31)


### Bug Fixes

* **composer:** keep Dictate's phone hit area off its neighbours ([#1964](https://github.com/cuongtranba/kanna/issues/1964)) ([e13ad56](https://github.com/cuongtranba/kanna/commit/e13ad568e364aff83f9affa34c1ad4cf7e895e62))

## [1.158.0](https://github.com/cuongtranba/kanna/compare/v1.157.1...v1.158.0) (2026-12-31)


### Features

* **antigravity:** offer Gemini Helium and Gemini 4 Neon in the model picker ([245a8a0](https://github.com/cuongtranba/kanna/commit/245a8a07ca35d9cd38d0b2183123346a8d87a468)), refs [#1950](https://github.com/cuongtranba/kanna/issues/1950)


### Bug Fixes

* **client:** make every view readable on a phone ([#1957](https://github.com/cuongtranba/kanna/issues/1957)) ([772be52](https://github.com/cuongtranba/kanna/commit/772be528188d33f31e8f32e905ce4ede01822681))
* **cloud:** answer the permission prompts of a cloud session from Kanna ([#1966](https://github.com/cuongtranba/kanna/issues/1966)) ([e29ecc2](https://github.com/cuongtranba/kanna/commit/e29ecc2daab881a6f076e0ce51fcda6dffdfd3c3))

## [1.157.1](https://github.com/cuongtranba/kanna/compare/v1.157.0...v1.157.1) (2026-12-30)


### Bug Fixes

* **cloud:** show cloud answers and questions in chats with very large transcripts ([#1959](https://github.com/cuongtranba/kanna/issues/1959)) ([f7b598b](https://github.com/cuongtranba/kanna/commit/f7b598be7d4cac9f6b01eac6da9a605975f230da))

## [1.157.0](https://github.com/cuongtranba/kanna/compare/v1.156.0...v1.157.0) (2026-12-30)


### Features

* **client:** make the file preview a full-size viewer ([#1953](https://github.com/cuongtranba/kanna/issues/1953)) ([42befb4](https://github.com/cuongtranba/kanna/commit/42befb459e4261e9cc7ee7ab20034b80fdf33cc1))
* **composer:** ask which language will be spoken before the first dictation ([e50ba38](https://github.com/cuongtranba/kanna/commit/e50ba38aca2e43efe6ced9d2b9f30c4194c93227))
* **composer:** dictate a prompt by voice with an on-device speech model ([bc7a30d](https://github.com/cuongtranba/kanna/commit/bc7a30db908f6571608fe1273924323d296956fc))
* **cron:** choose a job's run environment in the edit dialog, as in the composer ([#1954](https://github.com/cuongtranba/kanna/issues/1954)) ([2614c2c](https://github.com/cuongtranba/kanna/commit/2614c2c35ef392cbfc230200cdde93d4d9101ebe))

## [1.156.0](https://github.com/cuongtranba/kanna/compare/v1.155.0...v1.156.0) (2026-12-30)


### Features

* **server:** send attached files to Claude cloud runs ([#1948](https://github.com/cuongtranba/kanna/issues/1948)) ([7891da7](https://github.com/cuongtranba/kanna/commit/7891da725f4e0fb0be5b3df1e386ef640fd8384f))


### Bug Fixes

* **file-preview:** show PDFs in the preview sheet instead of a blocked page ([#1951](https://github.com/cuongtranba/kanna/issues/1951)) ([d0e7d5b](https://github.com/cuongtranba/kanna/commit/d0e7d5bd77f262da6c0f42c5145b897b1d4ffbde))

## [1.155.0](https://github.com/cuongtranba/kanna/compare/v1.154.0...v1.155.0) (2026-12-30)


### Features

* **client:** unify notifications into one notice surface ([#1946](https://github.com/cuongtranba/kanna/issues/1946)) ([6552b62](https://github.com/cuongtranba/kanna/commit/6552b622ca9c716501e7f54f8d44cef01b5c67e5))
* **cloud:** show a cloud session's messages and tool calls in the chat while it works ([#1943](https://github.com/cuongtranba/kanna/issues/1943)) ([8872772](https://github.com/cuongtranba/kanna/commit/88727726fd09e6b91690b1a3b0c4101da4626dc2))
* **ksep:** let research read Reddit through the owner's mcp-reddit session ([#1947](https://github.com/cuongtranba/kanna/issues/1947)) ([7034eb6](https://github.com/cuongtranba/kanna/commit/7034eb60d6040331e57abb0f4b1dec1eee92ac61))


### Bug Fixes

* **home:** keep the Sessions title and filters pinned while sessions scroll ([#1942](https://github.com/cuongtranba/kanna/issues/1942)) ([6b505bc](https://github.com/cuongtranba/kanna/commit/6b505bc95dccd5cccc0ce93a9fb90cd256912312))

## [1.154.0](https://github.com/cuongtranba/kanna/compare/v1.153.0...v1.154.0) (2026-12-30)


### Features

* **client:** link tool rows to an in-panel file review and add an Inspector overview ([01e1239](https://github.com/cuongtranba/kanna/commit/01e1239c834cc6b7a7fe148c0eaea2376acff105))
* **sessions:** resume turns that a restart cut off ([#1941](https://github.com/cuongtranba/kanna/issues/1941)) ([4edcfbb](https://github.com/cuongtranba/kanna/commit/4edcfbb168d3f35c565cb8e3ce12961ef39ad9b0))


### Bug Fixes

* **home:** keep focused sessions visible and refresh reviewed Visual baselines ([#1940](https://github.com/cuongtranba/kanna/issues/1940)) ([811ff60](https://github.com/cuongtranba/kanna/commit/811ff60055c662843cf3283f54b998d161703083))
* **memory:** make agents look up memory tool parameters and keep cron prompts out of notes ([#1939](https://github.com/cuongtranba/kanna/issues/1939)) ([c139c6e](https://github.com/cuongtranba/kanna/commit/c139c6e4383f313829e1981fc0ce942c4e3741e8))

## [1.153.0](https://github.com/cuongtranba/kanna/compare/v1.152.3...v1.153.0) (2026-12-30)


### Features

* **client:** open the Automations page from the rail instead of a dialog ([#1935](https://github.com/cuongtranba/kanna/issues/1935)) ([58e76b3](https://github.com/cuongtranba/kanna/commit/58e76b3fa1d0878408be057a2f1c963180d40acd))
* **home:** keep the greeting and composer pinned while sessions scroll ([93f3126](https://github.com/cuongtranba/kanna/commit/93f31266db3dd22056a2a6f9a62c2969e9193d9e))
* **runs:** turn a run environment off and choose the default one ([af462fa](https://github.com/cuongtranba/kanna/commit/af462fadff0f7e736c00246d779961c476e77c92))


### Bug Fixes

* **projects:** re-push local-projects after project commands so a restored folder clears its missing mark ([#1931](https://github.com/cuongtranba/kanna/issues/1931)) ([e194d17](https://github.com/cuongtranba/kanna/commit/e194d1719a0ea2b6fd7107ab226477735e7ae5d3)), refs [#1930](https://github.com/cuongtranba/kanna/issues/1930)

## [1.152.3](https://github.com/cuongtranba/kanna/compare/v1.152.2...v1.152.3) (2026-12-29)


### Bug Fixes

* **chat:** keep the row being read in place across the phone breakpoint ([#1927](https://github.com/cuongtranba/kanna/issues/1927)) ([b469007](https://github.com/cuongtranba/kanna/commit/b469007a288c9982e77a77e4bb8d70c34ba7f12b))

## [1.152.2](https://github.com/cuongtranba/kanna/compare/v1.152.1...v1.152.2) (2026-12-29)


### Bug Fixes

* **cloud:** accept the Claude CLI trust prompt when a cloud run starts ([#1925](https://github.com/cuongtranba/kanna/issues/1925)) ([b93a688](https://github.com/cuongtranba/kanna/commit/b93a688d8c0b319bd5589cf97e675b51b6e9ac8f))

## [1.152.1](https://github.com/cuongtranba/kanna/compare/v1.152.0...v1.152.1) (2026-12-29)


### Bug Fixes

* **ksep:** let research reach the Antigravity changelog ([#1921](https://github.com/cuongtranba/kanna/issues/1921)) ([62f97c3](https://github.com/cuongtranba/kanna/commit/62f97c32ec17c45c203490955c88afae4b1777e3)), refs [#1918](https://github.com/cuongtranba/kanna/issues/1918)

## [1.152.0](https://github.com/cuongtranba/kanna/compare/v1.151.1...v1.152.0) (2026-12-29)


### Features

* **chat:** give the transcript more of the pane ([#1914](https://github.com/cuongtranba/kanna/issues/1914)) ([59aa8dc](https://github.com/cuongtranba/kanna/commit/59aa8dc91f24fb8b11fa8f48cddca1945c98691c))
* **rail:** quiet the primary navigation ([#1917](https://github.com/cuongtranba/kanna/issues/1917)) ([58eaee7](https://github.com/cuongtranba/kanna/commit/58eaee72fa35cad7030aa68e6220c92e8c073f47))

## [1.151.1](https://github.com/cuongtranba/kanna/compare/v1.151.0...v1.151.1) (2026-12-29)


### Bug Fixes

* **agents:** stop healthy subagent runs from being ended or reported wrongly ([#1911](https://github.com/cuongtranba/kanna/issues/1911)) ([bba50a0](https://github.com/cuongtranba/kanna/commit/bba50a0800d83e828e7f9792cf2b0c6f6befdfd5))
* **oauth:** tell the user when a chat moves to another Claude account ([#1912](https://github.com/cuongtranba/kanna/issues/1912)) ([877d3fc](https://github.com/cuongtranba/kanna/commit/877d3fc3e6c6359ce11f2ea7111731ac04814ed2))

## [1.151.0](https://github.com/cuongtranba/kanna/compare/v1.150.0...v1.151.0) (2026-12-29)


### Features

* **prompt:** load the UI guide and MCP skill descriptions only when needed ([#1909](https://github.com/cuongtranba/kanna/issues/1909)) ([457f3d7](https://github.com/cuongtranba/kanna/commit/457f3d73a90d2e144ccfc90e01d984464facad24))

## [1.150.0](https://github.com/cuongtranba/kanna/compare/v1.149.0...v1.150.0) (2026-12-29)


### Features

* **prompt:** enter plan mode when asked for a plan and turn the approved plan into tasks ([#1907](https://github.com/cuongtranba/kanna/issues/1907)) ([fc0b137](https://github.com/cuongtranba/kanna/commit/fc0b1374a98f824d7b099d1c83eda03350835d83))

## [1.149.0](https://github.com/cuongtranba/kanna/compare/v1.148.0...v1.149.0) (2026-12-29)


### Features

* **memory:** add a memory layer that every provider shares ([#1906](https://github.com/cuongtranba/kanna/issues/1906)) ([aec8443](https://github.com/cuongtranba/kanna/commit/aec844319a42b0050cac753162cac4786c823736))
* **runs:** every turn and subagent run takes a slot of its environment ([#1899](https://github.com/cuongtranba/kanna/issues/1899)) ([4dcbb18](https://github.com/cuongtranba/kanna/commit/4dcbb1820e34fa5249c9d8f0568c4af6a6dd09b3))
* **runs:** pause automatic runs when a provider's quota is nearly used ([#1902](https://github.com/cuongtranba/kanna/issues/1902)) ([622bd85](https://github.com/cuongtranba/kanna/commit/622bd85aa3ebefee4b85b07dd8339109197989a9))
* **runs:** plan which runs start from slots, provider limits, folders and quota ([#1897](https://github.com/cuongtranba/kanna/issues/1897)) ([d73d28c](https://github.com/cuongtranba/kanna/commit/d73d28ce354ee10a59066c762e2c31b97a1365eb))
* **runs:** run a chat in Claude cloud and bring the result back ([#1901](https://github.com/cuongtranba/kanna/issues/1901)) ([0f0fffe](https://github.com/cuongtranba/kanna/commit/0f0fffee2398200a953feb07d55699376c23c9b8))
* **settings:** run environments page, environment picker and waiting line ([#1903](https://github.com/cuongtranba/kanna/issues/1903)) ([a6b6f0a](https://github.com/cuongtranba/kanna/commit/a6b6f0af1805619ba39ed0eced81fd99f049cf3b))
* **settings:** store run environments with slots, provider limits, variables and warm processes ([#1898](https://github.com/cuongtranba/kanna/issues/1898)) ([f648290](https://github.com/cuongtranba/kanna/commit/f648290b705ad02b6c5d19b7a1c77223a0cf9a65))


### Bug Fixes

* **openrouter:** move the default off the retiring kimi-k2.5 and migrate stored copies ([#1896](https://github.com/cuongtranba/kanna/issues/1896)) ([fb5d643](https://github.com/cuongtranba/kanna/commit/fb5d643f0ee2ba4e25d51f2e22bae29a83da2820)), refs [#1895](https://github.com/cuongtranba/kanna/issues/1895)
* **runs:** keep waiting runs through a shutdown and start them when settings change ([a6b6f0a](https://github.com/cuongtranba/kanna/commit/a6b6f0af1805619ba39ed0eced81fd99f049cf3b))
* **runs:** show normal cloud progress as information, not as a warning ([a6b6f0a](https://github.com/cuongtranba/kanna/commit/a6b6f0af1805619ba39ed0eced81fd99f049cf3b))

## [1.148.0](https://github.com/cuongtranba/kanna/compare/v1.147.2...v1.148.0) (2026-12-28)


### Features

* **keybindings:** one action table drives every page shortcut, Search and Settings ([#1891](https://github.com/cuongtranba/kanna/issues/1891)) ([5c33dcc](https://github.com/cuongtranba/kanna/commit/5c33dcc0819763096cc5a8115420f04cbe741edb))

## [1.147.2](https://github.com/cuongtranba/kanna/compare/v1.147.1...v1.147.2) (2026-12-28)


### Bug Fixes

* **composer:** show the model a chat runs on when it was chosen over MCP ([#1889](https://github.com/cuongtranba/kanna/issues/1889)) ([f05c3d3](https://github.com/cuongtranba/kanna/commit/f05c3d3752a12199cb28ddecff30b47de58df763))

## [1.147.1](https://github.com/cuongtranba/kanna/compare/v1.147.0...v1.147.1) (2026-12-28)


### Bug Fixes

* **composer:** name the provider and model in one picker ([#1887](https://github.com/cuongtranba/kanna/issues/1887)) ([65e2f8b](https://github.com/cuongtranba/kanna/commit/65e2f8b7f4779f646210d39652a2efb82c80f809))

## [1.147.0](https://github.com/cuongtranba/kanna/compare/v1.146.0...v1.147.0) (2026-12-27)


### Features

* **chat:** turn the running task's ring while the chat is working ([#1885](https://github.com/cuongtranba/kanna/issues/1885)) ([df7853d](https://github.com/cuongtranba/kanna/commit/df7853d8bad8b1b5a3aec92a3dd5501b780cd170))
* **codex:** show a Codex turn's reasoning summary as thinking ([#1880](https://github.com/cuongtranba/kanna/issues/1880)) ([25fd37d](https://github.com/cuongtranba/kanna/commit/25fd37d664dfa089b12e614479adcb318bd9db92)), refs [#1872](https://github.com/cuongtranba/kanna/issues/1872)


### Bug Fixes

* **client:** focus the Home composer when Kanna first opens ([#1884](https://github.com/cuongtranba/kanna/issues/1884)) ([8e638f6](https://github.com/cuongtranba/kanna/commit/8e638f6699f9ef05b97774e83529a786d20387c6))
* **genui:** end MCP sessions and kill failed stdio children from one shared pool ([#1886](https://github.com/cuongtranba/kanna/issues/1886)) ([c9dae96](https://github.com/cuongtranba/kanna/commit/c9dae96d60eed20475460067db25ffc7406214c2)), refs [#1881](https://github.com/cuongtranba/kanna/issues/1881)

## [1.146.0](https://github.com/cuongtranba/kanna/compare/v1.145.2...v1.146.0) (2026-12-26)


### Features

* **codex:** show a running Codex command's output and MCP progress live ([e171896](https://github.com/cuongtranba/kanna/commit/e17189642002a91a15e1ecc715be6233d0dfcf95)), refs [#1871](https://github.com/cuongtranba/kanna/issues/1871)


### Bug Fixes

* **client:** show the real Codex, OpenRouter and Antigravity icons ([#1876](https://github.com/cuongtranba/kanna/issues/1876)) ([7c95ea2](https://github.com/cuongtranba/kanna/commit/7c95ea2230579e78fec8fcbec17ce6be20b9f532))

## [1.145.2](https://github.com/cuongtranba/kanna/compare/v1.145.1...v1.145.2) (2026-12-26)


### Bug Fixes

* **chat:** keep the top menu in view when scrolling past the last message ([#1874](https://github.com/cuongtranba/kanna/issues/1874)) ([e9c5533](https://github.com/cuongtranba/kanna/commit/e9c55336774238dc52bfcb8b92ecb0983b1ded10))

## [1.145.1](https://github.com/cuongtranba/kanna/compare/v1.145.0...v1.145.1) (2026-12-26)


### Bug Fixes

* **client:** keep the app open when browser storage is full and stop drafts doubling ([#1869](https://github.com/cuongtranba/kanna/issues/1869)) ([44c0c7c](https://github.com/cuongtranba/kanna/commit/44c0c7c66a49edbffb92493750300e5b42363fe1))

## [1.145.0](https://github.com/cuongtranba/kanna/compare/v1.144.1...v1.145.0) (2026-12-26)


### Features

* **chat:** keep the task list to one line until it is opened ([#1867](https://github.com/cuongtranba/kanna/issues/1867)) ([d0f1624](https://github.com/cuongtranba/kanna/commit/d0f16241545305d679387ffadebf694aca9ee4ef))
* **codex:** stream a Codex reply's text into the chat as it is generated ([#1866](https://github.com/cuongtranba/kanna/issues/1866)) ([eec0bfe](https://github.com/cuongtranba/kanna/commit/eec0bfec1c66bd8bdfad2afbf32d18e95f74ac35)), refs [#1865](https://github.com/cuongtranba/kanna/issues/1865)


### Bug Fixes

* **openrouter:** price an unpriced turn from its whole usage at the cache-read rate ([#1860](https://github.com/cuongtranba/kanna/issues/1860)) ([d0b76ee](https://github.com/cuongtranba/kanna/commit/d0b76ee414fca88f663d3b4dd6ee660b9ec15669)), refs [#1854](https://github.com/cuongtranba/kanna/issues/1854)

## [1.144.1](https://github.com/cuongtranba/kanna/compare/v1.144.0...v1.144.1) (2026-12-26)


### Bug Fixes

* **cli:** start the kanna that was launched, not the one on PATH ([#1861](https://github.com/cuongtranba/kanna/issues/1861)) ([134fd41](https://github.com/cuongtranba/kanna/commit/134fd412accd09ce965f6214b46c84431efb5c8b))
* **cron:** ask before a cron job is removed ([#1853](https://github.com/cuongtranba/kanna/issues/1853)) ([1435d1e](https://github.com/cuongtranba/kanna/commit/1435d1ed5d7d929aa868fe84ee060f06ece638e5))

## [1.144.0](https://github.com/cuongtranba/kanna/compare/v1.143.1...v1.144.0) (2026-12-25)


### Features

* **chat:** add a setting that colors code in the background ([#1858](https://github.com/cuongtranba/kanna/issues/1858)) ([ce91b18](https://github.com/cuongtranba/kanna/commit/ce91b18c36d090064be2204de7f5895460f3a363))
* **chat:** add a setting that pauses live text in hidden tabs ([#1856](https://github.com/cuongtranba/kanna/issues/1856)) ([a8efb64](https://github.com/cuongtranba/kanna/commit/a8efb64fc4c2971cce123cf7eb1186c09767c1fc))
* **terminal:** add a setting that draws the shown terminal with WebGL ([#1859](https://github.com/cuongtranba/kanna/issues/1859)) ([987a179](https://github.com/cuongtranba/kanna/commit/987a1798536885e46cc82a572043b40a112fc797))

## [1.143.1](https://github.com/cuongtranba/kanna/compare/v1.143.0...v1.143.1) (2026-12-24)


### Bug Fixes

* **automations:** put Boards on the page frame and tidy the Cron, Workflows and Inbox leftovers ([#1850](https://github.com/cuongtranba/kanna/issues/1850)) ([8b3c5cd](https://github.com/cuongtranba/kanna/commit/8b3c5cd0fc79a5a247a52d732f7644102c3dbef1))
* **settings:** lay out settings rows by their own width and name the number fields ([#1852](https://github.com/cuongtranba/kanna/issues/1852)) ([e720979](https://github.com/cuongtranba/kanna/commit/e720979327b8927bd373915f0064e0dc85d81376))
* **ui:** use sentence case for labels carried over from the old UI ([#1849](https://github.com/cuongtranba/kanna/issues/1849)) ([c53815d](https://github.com/cuongtranba/kanna/commit/c53815d399cfdcc75bf6532d14d665fed69e5f7b))

## [1.143.0](https://github.com/cuongtranba/kanna/compare/v1.142.5...v1.143.0) (2026-12-24)


### Features

* **home:** use the chat composer to start sessions ([#1847](https://github.com/cuongtranba/kanna/issues/1847)) ([f3e748b](https://github.com/cuongtranba/kanna/commit/f3e748b57df710e95d609f615de3bc1c9e8d6fca))


### Bug Fixes

* **settings:** align the carried-over Settings sections with the page ([#1846](https://github.com/cuongtranba/kanna/issues/1846)) ([7b87f86](https://github.com/cuongtranba/kanna/commit/7b87f86ed064f80fc9b53543b9568b7da2a3ef22))

## [1.142.5](https://github.com/cuongtranba/kanna/compare/v1.142.4...v1.142.5) (2026-12-24)


### Bug Fixes

* **workspace:** close the dead ends left by the workspace migration ([#1844](https://github.com/cuongtranba/kanna/issues/1844)) ([99e3de4](https://github.com/cuongtranba/kanna/commit/99e3de47b4b1aa461373067ee1675a6f7d1a8bc7))

## [1.142.4](https://github.com/cuongtranba/kanna/compare/v1.142.3...v1.142.4) (2026-12-24)


### Bug Fixes

* **home:** fit the landscape to phones instead of stretching it ([#1841](https://github.com/cuongtranba/kanna/issues/1841)) ([e8d0a94](https://github.com/cuongtranba/kanna/commit/e8d0a9400334d851f587d43b73b0bed5d4861647))

## [1.142.3](https://github.com/cuongtranba/kanna/compare/v1.142.2...v1.142.3) (2026-12-24)


### Bug Fixes

* **home:** keep the start composer's controls on one row on phones ([#1839](https://github.com/cuongtranba/kanna/issues/1839)) ([b9a4903](https://github.com/cuongtranba/kanna/commit/b9a490331aa24a5e421cc36929f1c366a4f5a242))

## [1.142.2](https://github.com/cuongtranba/kanna/compare/v1.142.1...v1.142.2) (2026-12-24)


### Bug Fixes

* **chat:** keep the session header in place while the transcript scrolls ([#1832](https://github.com/cuongtranba/kanna/issues/1832)) ([fa9af64](https://github.com/cuongtranba/kanna/commit/fa9af64bed8a950fe635ea53bf8acad13d596e02))

## [1.142.1](https://github.com/cuongtranba/kanna/compare/v1.142.0...v1.142.1) (2026-12-24)


### Bug Fixes

* **chat:** align the transcript column with the composer ([#1833](https://github.com/cuongtranba/kanna/issues/1833)) ([095dafc](https://github.com/cuongtranba/kanna/commit/095dafc813a84ebb7f215599dd62b80e678cb902))

## [1.142.0](https://github.com/cuongtranba/kanna/compare/v1.141.0...v1.142.0) (2026-12-24)


### Features

* follow each account's Claude models, bump vite-plus, reap KSEP orphans ([#1830](https://github.com/cuongtranba/kanna/issues/1830)) ([c795fc5](https://github.com/cuongtranba/kanna/commit/c795fc5390cefb613adb66ba7595061726d9f68c))

## [1.141.0](https://github.com/cuongtranba/kanna/compare/v1.140.0...v1.141.0) (2026-12-24)


### Features

* **tasks:** remove the retired task-list migration row and its legacy readers ([#1814](https://github.com/cuongtranba/kanna/issues/1814)) ([5874c20](https://github.com/cuongtranba/kanna/commit/5874c20578173c184f76194210323a2665fbe647))


### Bug Fixes

* **codex:** ask the user, not Codex's auto reviewer, before a bounded chat leaves its sandbox ([#1783](https://github.com/cuongtranba/kanna/issues/1783)) ([7fe5e32](https://github.com/cuongtranba/kanna/commit/7fe5e32bb7f262b8e0c0bb378a6cb16b5a235cbe)), refs [#1743](https://github.com/cuongtranba/kanna/issues/1743)

## [1.140.0](https://github.com/cuongtranba/kanna/compare/v1.139.0...v1.140.0) (2026-12-24)


### Features

* ship Kanna as a native ahead-of-time executable ([#1816](https://github.com/cuongtranba/kanna/issues/1816)) ([801114c](https://github.com/cuongtranba/kanna/commit/801114c29b96e9c2e7bc074ba8d8cd18b9fe39f5))


### Bug Fixes

* **panes:** switch tabs without reloading sessions ([#1826](https://github.com/cuongtranba/kanna/issues/1826)) ([692761f](https://github.com/cuongtranba/kanna/commit/692761f99738241be1dfaad52baf5b8110f85b39))

## [1.139.0](https://github.com/cuongtranba/kanna/compare/v1.138.0...v1.139.0) (2026-12-24)


### Features

* remove the Stacks feature ([#1790](https://github.com/cuongtranba/kanna/issues/1790)) ([ab171c1](https://github.com/cuongtranba/kanna/commit/ab171c1c86860b52a299c84d9b31c02fab8f8ec0))

## [1.138.0](https://github.com/cuongtranba/kanna/compare/v1.137.0...v1.138.0) (2026-12-24)


### Features

* **home:** stay on Home after sending a message ([#1806](https://github.com/cuongtranba/kanna/issues/1806)) ([a221feb](https://github.com/cuongtranba/kanna/commit/a221feb5820095ac85a2e43272286f5e0ed997a4))
* **service-bus:** remove the NATS JetStream mirror ([#1807](https://github.com/cuongtranba/kanna/issues/1807)) ([5865411](https://github.com/cuongtranba/kanna/commit/5865411be9cd5d5cc1c2b6993b4ac8a5748f3768))

## [1.137.0](https://github.com/cuongtranba/kanna/compare/v1.136.0...v1.137.0) (2026-12-24)


### Features

* **home:** choose the model and agent for a new session, also with Auto ([#1799](https://github.com/cuongtranba/kanna/issues/1799)) ([2c98963](https://github.com/cuongtranba/kanna/commit/2c98963ceae448d603e8dc7d98e593a826467234))

## [1.136.0](https://github.com/cuongtranba/kanna/compare/v1.135.0...v1.136.0) (2026-12-24)


### Features

* **sessions:** animate the status icon of a live session ([#1804](https://github.com/cuongtranba/kanna/issues/1804)) ([d13aaf6](https://github.com/cuongtranba/kanna/commit/d13aaf63a1e66c3d86cf5b8a1dc4c2019c8f2ccd))

## [1.135.0](https://github.com/cuongtranba/kanna/compare/v1.134.5...v1.135.0) (2026-12-24)


### Features

* **chatgpt:** remove the ChatGPT advisor ([#1792](https://github.com/cuongtranba/kanna/issues/1792)) ([41f9494](https://github.com/cuongtranba/kanna/commit/41f9494fa89b2746af48d55e45f1493f24017e29))


### Bug Fixes

* bound leftover agent processes, survive vanishing Codex sessions, hide startup secrets ([#1791](https://github.com/cuongtranba/kanna/issues/1791)) ([00fdc07](https://github.com/cuongtranba/kanna/commit/00fdc0797a61e6fbedc0aec886ca579bc824d6e9))

## [1.134.5](https://github.com/cuongtranba/kanna/compare/v1.134.4...v1.134.5) (2026-12-24)


### Bug Fixes

* **home:** send the message on Enter, as the chat composer does ([#1788](https://github.com/cuongtranba/kanna/issues/1788)) ([98b0166](https://github.com/cuongtranba/kanna/commit/98b0166c3abc03cf5f178dc78b2b0b99c625edbd))
* **transcript:** show the chat's provider icon beside each reply ([#1787](https://github.com/cuongtranba/kanna/issues/1787)) ([2203b11](https://github.com/cuongtranba/kanna/commit/2203b11c470f207ef0b87f44b9d37efdc1e7ab09))

## [1.134.4](https://github.com/cuongtranba/kanna/compare/v1.134.3...v1.134.4) (2026-12-23)


### Bug Fixes

* **terminal:** log a failed terminal pid write instead of leaving it unhandled ([#1778](https://github.com/cuongtranba/kanna/issues/1778)) ([0329a0e](https://github.com/cuongtranba/kanna/commit/0329a0e0d2b7dd6d4320b27e798433a0c0cc307a))

## [1.134.3](https://github.com/cuongtranba/kanna/compare/v1.134.2...v1.134.3) (2026-12-23)


### Bug Fixes

* **claude:** find the session folder of a project with a very long path ([#1769](https://github.com/cuongtranba/kanna/issues/1769)) ([7b61463](https://github.com/cuongtranba/kanna/commit/7b614630a7848287db295a7d86c734d1d021a5f6))

## [1.134.2](https://github.com/cuongtranba/kanna/compare/v1.134.1...v1.134.2) (2026-12-23)


### Bug Fixes

* **packages:** stop hung plugin CLIs and keep tests off the host machine ([#1764](https://github.com/cuongtranba/kanna/issues/1764)) ([996b181](https://github.com/cuongtranba/kanna/commit/996b181ff417d4fc7e29009769f036ba0189364a))

## [1.134.1](https://github.com/cuongtranba/kanna/compare/v1.134.0...v1.134.1) (2026-12-23)


### Bug Fixes

* **client:** show what changed while the connection was down ([#1752](https://github.com/cuongtranba/kanna/issues/1752)) ([6ac9a30](https://github.com/cuongtranba/kanna/commit/6ac9a3077a416634b4e47420f23dbaeac8cf0c76))
* **share:** list a chat's live share links after a page reload ([#1758](https://github.com/cuongtranba/kanna/issues/1758)) ([dc74c2a](https://github.com/cuongtranba/kanna/commit/dc74c2aba11936d316a2cf77e751d6363373fc1b))
* six small bugs in beacon, composer, preview, loop, telemetry and subagents ([#1756](https://github.com/cuongtranba/kanna/issues/1756)) ([f5f2489](https://github.com/cuongtranba/kanna/commit/f5f248990036d17a169d2c340998de5289a664ba))
* **tunnel:** report a missing cloudflared binary as a failed tunnel ([#1751](https://github.com/cuongtranba/kanna/issues/1751)) ([9522585](https://github.com/cuongtranba/kanna/commit/952258582ee839a36dc6fca023747c38d4d800a2))

## [1.134.0](https://github.com/cuongtranba/kanna/compare/v1.133.0...v1.134.0) (2026-12-23)


### Features

* **home:** find the project for a message sent without one ([#1746](https://github.com/cuongtranba/kanna/issues/1746)) ([7f41680](https://github.com/cuongtranba/kanna/commit/7f41680550cb1efecc9ba896ce4b99e4fc087190))

## [1.133.0](https://github.com/cuongtranba/kanna/compare/v1.132.2...v1.133.0) (2026-12-23)


### Features

* **workspace:** add the Kanna Next cross-project workspace ([#1691](https://github.com/cuongtranba/kanna/issues/1691)) ([a7197af](https://github.com/cuongtranba/kanna/commit/a7197af0aae4b7e98c22a90c625677aaa7cab490))

## [1.132.2](https://github.com/cuongtranba/kanna/compare/v1.132.1...v1.132.2) (2026-12-23)


### Bug Fixes

* **claude:** count the context meter against a model's native 1M window ([#1739](https://github.com/cuongtranba/kanna/issues/1739)) ([5df6f0d](https://github.com/cuongtranba/kanna/commit/5df6f0dabff1f864037a10b6ef31a54929800fb1)), refs [#1735](https://github.com/cuongtranba/kanna/issues/1735)
* **claude:** keep the user's hooks, MCP servers and CLAUDE.md out of quick responses ([#1742](https://github.com/cuongtranba/kanna/issues/1742)) ([c0b8672](https://github.com/cuongtranba/kanna/commit/c0b86729203ef3052dc2f77e2da53c532df9f35f)), refs [#1741](https://github.com/cuongtranba/kanna/issues/1741)
* **codex:** run the quick-response fallback on gpt-6-luna with a native outputSchema ([#1734](https://github.com/cuongtranba/kanna/issues/1734)) ([2fc3c79](https://github.com/cuongtranba/kanna/commit/2fc3c792f57f91657096123368e293e7c377b419)), refs [#1732](https://github.com/cuongtranba/kanna/issues/1732)

## [1.132.1](https://github.com/cuongtranba/kanna/compare/v1.132.0...v1.132.1) (2026-12-22)


### Bug Fixes

* **release:** publish to npm again under Bun 1.5 ([#1737](https://github.com/cuongtranba/kanna/issues/1737)) ([58023b2](https://github.com/cuongtranba/kanna/commit/58023b28dbe9df10c4390b212d8da3191ffe1cde))

## [1.132.0](https://github.com/cuongtranba/kanna/compare/v1.131.2...v1.132.0) (2026-12-22)


### Features

* **beacon:** compile the command-line beacon ahead of time ([#1733](https://github.com/cuongtranba/kanna/issues/1733)) ([b193dea](https://github.com/cuongtranba/kanna/commit/b193deaef5f52c703f44312bf10419fce7b0be05))

## [1.131.2](https://github.com/cuongtranba/kanna/compare/v1.131.1...v1.131.2) (2026-12-22)


### Bug Fixes

* **codex:** start a new Codex chat on the default Codex reports in model/list ([5504b40](https://github.com/cuongtranba/kanna/commit/5504b40688237204089b3a56d75d13fc76fb8811)), refs [#1721](https://github.com/cuongtranba/kanna/issues/1721)
* **providers:** add Opus 5.6 and Sonnet 5.6 with the Agent SDK 0.3.354 bump ([#1731](https://github.com/cuongtranba/kanna/issues/1731)) ([1b8799c](https://github.com/cuongtranba/kanna/commit/1b8799c5720e894b3f7894132edd4145a6350f23))

## [1.131.1](https://github.com/cuongtranba/kanna/compare/v1.131.0...v1.131.1) (2026-12-20)


### Bug Fixes

* **beacon:** compile release beacons with --trim ([#1722](https://github.com/cuongtranba/kanna/issues/1722)) ([46f849c](https://github.com/cuongtranba/kanna/commit/46f849cfabfd26bc4fe5e8dd9584eb22afe21d83)), refs [#1717](https://github.com/cuongtranba/kanna/issues/1717)

## [1.131.0](https://github.com/cuongtranba/kanna/compare/v1.130.1...v1.131.0) (2026-12-19)


### Features

* **remote-mcp:** serve MCP Events by poll, push and webhook through the SDK EventsExtension ([#1716](https://github.com/cuongtranba/kanna/issues/1716)) ([b38b489](https://github.com/cuongtranba/kanna/commit/b38b489d2027f97ac0ccd71026b3c5eabcd2c3a4)), refs [#1710](https://github.com/cuongtranba/kanna/issues/1710)

## [1.130.1](https://github.com/cuongtranba/kanna/compare/v1.130.0...v1.130.1) (2026-12-19)


### Bug Fixes

* **deps:** bump @anthropic-ai/claude-agent-sdk to 0.3.352 ([#1711](https://github.com/cuongtranba/kanna/issues/1711)) ([d017d01](https://github.com/cuongtranba/kanna/commit/d017d01a22c93f204074c1e1cd33d7cf0d52ea82)), refs [#1706](https://github.com/cuongtranba/kanna/issues/1706)
* **mcp-oauth:** refresh each server's token once and never replay a rotated refresh token ([#1718](https://github.com/cuongtranba/kanna/issues/1718)) ([5f16e13](https://github.com/cuongtranba/kanna/commit/5f16e132cffc6bd5a45342b80b14251023fa9fe5))

## [1.130.0](https://github.com/cuongtranba/kanna/compare/v1.129.1...v1.130.0) (2026-12-18)


### Features

* **files:** offer deliverables before the final reply and download from any preview ([#1700](https://github.com/cuongtranba/kanna/issues/1700)) ([73d9570](https://github.com/cuongtranba/kanna/commit/73d9570185f5e906d7d85e7e48775cd29b49d52f)), refs [#1692](https://github.com/cuongtranba/kanna/issues/1692)


### Bug Fixes

* **claude:** refresh MCP bearers in place when an unrelated server cannot start ([#1704](https://github.com/cuongtranba/kanna/issues/1704)) ([fef3bcb](https://github.com/cuongtranba/kanna/commit/fef3bcbd0dc75d5a24e892cd777b28cc6e2c82ce)), refs [#1701](https://github.com/cuongtranba/kanna/issues/1701)
* **codex:** answer every app-server request so a boundary chat never hangs on an MCP tool approval ([68dfbd3](https://github.com/cuongtranba/kanna/commit/68dfbd3a670a1b05ef363497fdda36f1a7f55826)), refs [#1707](https://github.com/cuongtranba/kanna/issues/1707)
* **codex:** send developer instructions on thread/resume and thread/fork ([#1696](https://github.com/cuongtranba/kanna/issues/1696)) ([70f3143](https://github.com/cuongtranba/kanna/commit/70f314331da11082a306e29e81ce3432c2066cf9)), refs [#1695](https://github.com/cuongtranba/kanna/issues/1695)
* **files:** offer and preview files from every project root bound to the chat ([#1709](https://github.com/cuongtranba/kanna/issues/1709)) ([5ae4a35](https://github.com/cuongtranba/kanna/commit/5ae4a35b7b4a7a590c276d5677f2603ec3801bc8)), refs [#1692](https://github.com/cuongtranba/kanna/issues/1692)

## [1.129.1](https://github.com/cuongtranba/kanna/compare/v1.129.0...v1.129.1) (2026-12-16)


### Bug Fixes

* **chatgpt:** send a ChatGPT request to chatgpt_ask instead of Codex ([#1693](https://github.com/cuongtranba/kanna/issues/1693)) ([e7e7163](https://github.com/cuongtranba/kanna/commit/e7e71636269181e2aef382b770152f409c86a8e1))

## [1.129.0](https://github.com/cuongtranba/kanna/compare/v1.128.4...v1.129.0) (2026-12-16)


### Features

* **claude:** answer a pending AskUserQuestion with a chat reply ([#1688](https://github.com/cuongtranba/kanna/issues/1688)) ([cb2507f](https://github.com/cuongtranba/kanna/commit/cb2507fb42cdd1d48a710b9ddef60850d449e5c2)), refs [#1683](https://github.com/cuongtranba/kanna/issues/1683)


### Bug Fixes

* **composer:** stop the slash picker squeezing a command name to one letter per line ([#1690](https://github.com/cuongtranba/kanna/issues/1690)) ([0418403](https://github.com/cuongtranba/kanna/commit/041840380cfb2b884a6ec74568f55b1ea1ac71c9))

## [1.128.4](https://github.com/cuongtranba/kanna/compare/v1.128.3...v1.128.4) (2026-12-16)


### Bug Fixes

* **claude:** show SDK api_retry messages as a transient status ([#1685](https://github.com/cuongtranba/kanna/issues/1685)) ([8144a02](https://github.com/cuongtranba/kanna/commit/8144a02dca28320ea455875bc0d9f30781dd8cc0)), refs [#1682](https://github.com/cuongtranba/kanna/issues/1682)
* **composer:** keep the highlighted / and @ picker row in view on arrow keys ([#1687](https://github.com/cuongtranba/kanna/issues/1687)) ([481ae5a](https://github.com/cuongtranba/kanna/commit/481ae5a57a5d65d021f7dfe5402568275c0aa6e9))

## [1.128.3](https://github.com/cuongtranba/kanna/compare/v1.128.2...v1.128.3) (2026-12-15)


### Bug Fixes

* **client:** show a follow-up AskUserQuestion as a form, not the previous answers ([#1678](https://github.com/cuongtranba/kanna/issues/1678)) ([1a92c47](https://github.com/cuongtranba/kanna/commit/1a92c474a585656500282ffab2e33bd820f51e50))

## [1.128.2](https://github.com/cuongtranba/kanna/compare/v1.128.1...v1.128.2) (2026-12-15)


### Bug Fixes

* **claude:** change a live session's effort in place instead of respawning it ([#1675](https://github.com/cuongtranba/kanna/issues/1675)) ([e8db64c](https://github.com/cuongtranba/kanna/commit/e8db64ceeafb7821e1a7e6935ca933dda93f3361)), refs [#1666](https://github.com/cuongtranba/kanna/issues/1666)
* **claude:** refresh an expired MCP bearer in place instead of respawning the session ([#1677](https://github.com/cuongtranba/kanna/issues/1677)) ([b9b8b6e](https://github.com/cuongtranba/kanna/commit/b9b8b6e4bf6d0fa5d4553732e01f17203c946448)), refs [#1667](https://github.com/cuongtranba/kanna/issues/1667)

## [1.128.1](https://github.com/cuongtranba/kanna/compare/v1.128.0...v1.128.1) (2026-12-14)


### Bug Fixes

* **codex:** schedule auto-continue when a Codex chat hits its usage limit ([#1668](https://github.com/cuongtranba/kanna/issues/1668)) ([75aa8e2](https://github.com/cuongtranba/kanna/commit/75aa8e2754bc26e49c6fc7b145f041569f2d2df9))

## [1.128.0](https://github.com/cuongtranba/kanna/compare/v1.127.0...v1.128.0) (2026-12-13)


### Features

* **codex:** read the Codex model picker from app-server model/list ([843b7c6](https://github.com/cuongtranba/kanna/commit/843b7c65f9790b1ceaf5f5af71d7b822371448c0)), closes [#1660](https://github.com/cuongtranba/kanna/issues/1660)


### Bug Fixes

* **claude:** drop SDK-retracted messages from every transcript reader ([c7d86b6](https://github.com/cuongtranba/kanna/commit/c7d86b60de435fe48979ee1416c7d7d68956dfbe)), closes [#1649](https://github.com/cuongtranba/kanna/issues/1649)
* **claude:** let a Workspace-bounded session write its plan file and auto memory ([#1665](https://github.com/cuongtranba/kanna/issues/1665)) ([afc889f](https://github.com/cuongtranba/kanna/commit/afc889f1d5adf3ae44000b71edbcb18b3a975d92)), closes [#1664](https://github.com/cuongtranba/kanna/issues/1664)
* **claude:** send inline settings and the sandbox to Claude Code over initialize ([#1656](https://github.com/cuongtranba/kanna/issues/1656)) ([2a28aad](https://github.com/cuongtranba/kanna/commit/2a28aad7c6aba1ebee672dae07fc844fc4addf10)), closes [#1653](https://github.com/cuongtranba/kanna/issues/1653)
* **pricing:** price each Codex GPT-5.x and GPT-6.x model at its own list rate ([#1661](https://github.com/cuongtranba/kanna/issues/1661)) ([5a18203](https://github.com/cuongtranba/kanna/commit/5a18203a81dd07b0776f7c3f780401707b89a5dd)), closes [#1659](https://github.com/cuongtranba/kanna/issues/1659)

## [1.127.0](https://github.com/cuongtranba/kanna/compare/v1.126.2...v1.127.0) (2026-12-10)


### Features

* **inbox:** add Retry to problem reports ([#1645](https://github.com/cuongtranba/kanna/issues/1645)) ([56966b2](https://github.com/cuongtranba/kanna/commit/56966b22815df89fbdf255889121c49c7a3d4219))

## [1.126.2](https://github.com/cuongtranba/kanna/compare/v1.126.1...v1.126.2) (2026-12-09)


### Bug Fixes

* **harness:** make the workspace boundary for new projects opt-in, off by default ([#1640](https://github.com/cuongtranba/kanna/issues/1640)) ([5bea703](https://github.com/cuongtranba/kanna/commit/5bea7037ce649e527642834e3e83aa7853c7b54c))

## [1.126.1](https://github.com/cuongtranba/kanna/compare/v1.126.0...v1.126.1) (2026-12-09)


### Bug Fixes

* **projects:** keep a hidden project's star and instructions when its folder is reopened ([#1638](https://github.com/cuongtranba/kanna/issues/1638)) ([a1d4fc2](https://github.com/cuongtranba/kanna/commit/a1d4fc20f6da21df0bd02db8f4c934332d7bf9d7))

## [1.126.0](https://github.com/cuongtranba/kanna/compare/v1.125.2...v1.126.0) (2026-12-09)


### Features

* **harness:** per-project boundary in code, problem reports, and real time limits for agents ([#1636](https://github.com/cuongtranba/kanna/issues/1636)) ([8b697e8](https://github.com/cuongtranba/kanna/commit/8b697e820f3732bd79e1bd2bd33cdd5ea8ec520c))

## [1.125.2](https://github.com/cuongtranba/kanna/compare/v1.125.1...v1.125.2) (2026-12-09)


### Bug Fixes

* **claude:** detect a missing resume target by startup_failure_reason ([#1634](https://github.com/cuongtranba/kanna/issues/1634)) ([457e0b1](https://github.com/cuongtranba/kanna/commit/457e0b1175a859fdc9cbe37a909bd92b4941b9ed)), closes [#1625](https://github.com/cuongtranba/kanna/issues/1625)

## [1.125.1](https://github.com/cuongtranba/kanna/compare/v1.125.0...v1.125.1) (2026-12-09)


### Bug Fixes

* give Codex subagents their role and bring the Claude catalog and prices current ([#1632](https://github.com/cuongtranba/kanna/issues/1632)) ([98e3dce](https://github.com/cuongtranba/kanna/commit/98e3dcec7e30fbc675b4744bc39a40973d3018ea))

## [1.125.0](https://github.com/cuongtranba/kanna/compare/v1.124.1...v1.125.0) (2026-12-09)


### Features

* **antigravity:** fork agy conversations natively with ACP session/fork ([c467182](https://github.com/cuongtranba/kanna/commit/c4671820eed9a4c63ab8843cdfcffdcfb50b2cfa)), closes [#1616](https://github.com/cuongtranba/kanna/issues/1616)
* **telemetry:** time agent tool calls and tag why turns fail ([#1631](https://github.com/cuongtranba/kanna/issues/1631)) ([dc7f81b](https://github.com/cuongtranba/kanna/commit/dc7f81ba77a34374a89c3dcdd330d5457960f3cd))


### Bug Fixes

* **fork:** stop priming a fork that resumes the source session natively ([69646ed](https://github.com/cuongtranba/kanna/commit/69646ed04637c09f5891803ed8ce31fe3468ee7d)), closes [#1615](https://github.com/cuongtranba/kanna/issues/1615)


### Performance Improvements

* **import:** live-tail reads only the bytes a followed Claude session appended ([#1630](https://github.com/cuongtranba/kanna/issues/1630)) ([e4ccd4f](https://github.com/cuongtranba/kanna/commit/e4ccd4f887df0faac35099ddfc034f46b7dfa549)), closes [#1627](https://github.com/cuongtranba/kanna/issues/1627)
* **share:** read a chat's transcript once per share snapshot ([#1629](https://github.com/cuongtranba/kanna/issues/1629)) ([5393851](https://github.com/cuongtranba/kanna/commit/539385166825281ff3f65873c379bf1587e53b28)), closes [#1628](https://github.com/cuongtranba/kanna/issues/1628)

## [1.124.1](https://github.com/cuongtranba/kanna/compare/v1.124.0...v1.124.1) (2026-12-05)


### Bug Fixes

* **mcp-oauth:** ask Google for offline access so Gmail MCP keeps a refresh token ([#1609](https://github.com/cuongtranba/kanna/issues/1609)) ([d6e616a](https://github.com/cuongtranba/kanna/commit/d6e616a31c1042c65dc6463291eb0f693ce31926))

## [1.124.0](https://github.com/cuongtranba/kanna/compare/v1.123.1...v1.124.0) (2026-12-05)


### Features

* **chatgpt:** connect the ChatGPT advisor from Settings ([#1606](https://github.com/cuongtranba/kanna/issues/1606)) ([6921e99](https://github.com/cuongtranba/kanna/commit/6921e9940cd9ac2423ca2cdace0b6c41026ebef9))


### Bug Fixes

* **claude:** stream output of Bash commands Claude Code backgrounds itself ([#1608](https://github.com/cuongtranba/kanna/issues/1608)) ([0333c31](https://github.com/cuongtranba/kanna/commit/0333c314ffc310336736d367044456584fa0755c))

## [1.123.1](https://github.com/cuongtranba/kanna/compare/v1.123.0...v1.123.1) (2026-12-05)


### Bug Fixes

* **client:** stop browsers autofilling saved logins into secret fields ([#1603](https://github.com/cuongtranba/kanna/issues/1603)) ([b9e22d1](https://github.com/cuongtranba/kanna/commit/b9e22d1565daf9f2c4fea9e259d08fddcb006b8f))

## [1.123.0](https://github.com/cuongtranba/kanna/compare/v1.122.0...v1.123.0) (2026-12-05)


### Features

* **claude:** add an Auto-compact window setting and meter the real compaction point ([#1598](https://github.com/cuongtranba/kanna/issues/1598)) ([f1356a6](https://github.com/cuongtranba/kanna/commit/f1356a67bc10c974cba6c24daf2f95fba959708d)), closes [#1597](https://github.com/cuongtranba/kanna/issues/1597)


### Bug Fixes

* **cron:** reset the native task list when an inline run clears context ([#1602](https://github.com/cuongtranba/kanna/issues/1602)) ([ec59acd](https://github.com/cuongtranba/kanna/commit/ec59acd7b1cabbb26a60e9e5feab1a34ba9ec645))

## [1.122.0](https://github.com/cuongtranba/kanna/compare/v1.121.0...v1.122.0) (2026-12-03)


### Features

* **chatgpt:** let agents consult GPT on the owner's ChatGPT plan through chatgpt_ask ([#1586](https://github.com/cuongtranba/kanna/issues/1586)) ([f50f1b6](https://github.com/cuongtranba/kanna/commit/f50f1b6e96ff6359f95e577b2c229c22d785a3ab))

## [1.121.0](https://github.com/cuongtranba/kanna/compare/v1.120.0...v1.121.0) (2026-12-03)


### Features

* **mcp-oauth:** catch the OAuth redirect on localhost so sign-in completes without pasting ([#1585](https://github.com/cuongtranba/kanna/issues/1585)) ([1fc2ff6](https://github.com/cuongtranba/kanna/commit/1fc2ff64ff1d4abb35d093c247ca5ba514989662))
* **remote-mcp:** follow one operation and notify ChatGPT through MCP Events ([#1592](https://github.com/cuongtranba/kanna/issues/1592)) ([4157429](https://github.com/cuongtranba/kanna/commit/4157429fe1b2b7505ae1384c33236b8757b05412))


### Bug Fixes

* **claude:** send custom MCP servers to Claude Code over stdin ([#1587](https://github.com/cuongtranba/kanna/issues/1587)) ([2b3c592](https://github.com/cuongtranba/kanna/commit/2b3c5920d1210008619ec36e7a5281648ba087ed)), closes [#1582](https://github.com/cuongtranba/kanna/issues/1582)
* **deps:** override vitest to 5.1.2 so vp test runs under Bun again ([#1583](https://github.com/cuongtranba/kanna/issues/1583)) ([4a622b2](https://github.com/cuongtranba/kanna/commit/4a622b2114d2722e3ac43ac02b0471d4d5097d84)), closes [#1581](https://github.com/cuongtranba/kanna/issues/1581)


### Performance Improvements

* **queue:** read only the transcript tail when replaying a queued message ([70fc078](https://github.com/cuongtranba/kanna/commit/70fc0787ae237e9ef58a21850c5544c82888d3a1)), closes [#1590](https://github.com/cuongtranba/kanna/issues/1590)

## [1.120.0](https://github.com/cuongtranba/kanna/compare/v1.119.2...v1.120.0) (2026-12-01)


### Features

* **prompt:** tell Claude to ask the user through AskUserQuestion ([#1575](https://github.com/cuongtranba/kanna/issues/1575)) ([548cb8c](https://github.com/cuongtranba/kanna/commit/548cb8c33b227dc21a4eb744316e89accd6395a8))


### Bug Fixes

* **cron:** offer four post-arm confirm options so AskUserQuestion accepts them ([#1576](https://github.com/cuongtranba/kanna/issues/1576)) ([7616d46](https://github.com/cuongtranba/kanna/commit/7616d46588445eea39fe7e152b48cee0dde16a64)), closes [#1572](https://github.com/cuongtranba/kanna/issues/1572)

## [1.119.2](https://github.com/cuongtranba/kanna/compare/v1.119.1...v1.119.2) (2026-12-01)


### Bug Fixes

* **ci:** re-run the stale ksep-guard failure when the owner approves ([#1573](https://github.com/cuongtranba/kanna/issues/1573)) ([09ccd07](https://github.com/cuongtranba/kanna/commit/09ccd07fff7ca9a615d3e754f7357d7d15a3e158))
* **claude:** surface SDK warnings and lost session writes in the transcript ([#1570](https://github.com/cuongtranba/kanna/issues/1570)) ([145db2d](https://github.com/cuongtranba/kanna/commit/145db2d75392b7366685bb1646ed80ef81d3c27e)), closes [#1568](https://github.com/cuongtranba/kanna/issues/1568)

## [1.119.1](https://github.com/cuongtranba/kanna/compare/v1.119.0...v1.119.1) (2026-12-01)


### Bug Fixes

* **tasks:** count only Kanna-owned retired tasks and let skipped ones be dismissed ([#1565](https://github.com/cuongtranba/kanna/issues/1565)) ([b0ad79b](https://github.com/cuongtranba/kanna/commit/b0ad79b4889138b7c0f5ab86a54682cb1cf98004))

## [1.119.0](https://github.com/cuongtranba/kanna/compare/v1.118.0...v1.119.0) (2026-11-30)


### Features

* **tasks:** make Claude's native task list the only task authority ([#1556](https://github.com/cuongtranba/kanna/issues/1556)) ([958f699](https://github.com/cuongtranba/kanna/commit/958f699cd9a14fcce76763c8ccb784a81e888c02))

## [1.118.0](https://github.com/cuongtranba/kanna/compare/v1.117.0...v1.118.0) (2026-11-30)


### Features

* **claude:** run Claude sessions in Code Mode and bypassPermissions ([#1552](https://github.com/cuongtranba/kanna/issues/1552)) ([88dffb9](https://github.com/cuongtranba/kanna/commit/88dffb98727fdf65d758d337f91214de613529a2))

## [1.117.0](https://github.com/cuongtranba/kanna/compare/v1.116.0...v1.117.0) (2026-11-30)


### Features

* **cron:** choose a job's model and effort in the Edit dialog ([#1553](https://github.com/cuongtranba/kanna/issues/1553)) ([e51cea5](https://github.com/cuongtranba/kanna/commit/e51cea5b6de0d58e40d74d2a5cf1738ff6d1dd9a))

## [1.116.0](https://github.com/cuongtranba/kanna/compare/v1.115.3...v1.116.0) (2026-11-27)


### Features

* **mcp:** support the MCP skills extension as host and server ([#1548](https://github.com/cuongtranba/kanna/issues/1548)) ([6bf1453](https://github.com/cuongtranba/kanna/commit/6bf14534f84db08fd5188ba2de788deabad601a1))

## [1.115.3](https://github.com/cuongtranba/kanna/compare/v1.115.2...v1.115.3) (2026-11-27)


### Bug Fixes

* **server:** make Resume now fire the rate-limited continue immediately ([#1546](https://github.com/cuongtranba/kanna/issues/1546)) ([31e5300](https://github.com/cuongtranba/kanna/commit/31e5300c02a8c323d483ab788d733b44716f0000))

## [1.115.2](https://github.com/cuongtranba/kanna/compare/v1.115.1...v1.115.2) (2026-11-25)


### Bug Fixes

* **client:** show a running subagent's model when the Agent call names none ([#1542](https://github.com/cuongtranba/kanna/issues/1542)) ([e4351c0](https://github.com/cuongtranba/kanna/commit/e4351c082583a7b5d7b755c0abcc09182c15dd5a))

## [1.115.1](https://github.com/cuongtranba/kanna/compare/v1.115.0...v1.115.1) (2026-11-25)


### Bug Fixes

* **mcp:** show the server's error reason when an MCP connection test fails ([#1540](https://github.com/cuongtranba/kanna/issues/1540)) ([e186328](https://github.com/cuongtranba/kanna/commit/e186328f27ba2c554eafc409da8d0c86089a36c1))

## [1.115.0](https://github.com/cuongtranba/kanna/compare/v1.114.2...v1.115.0) (2026-11-24)


### Features

* **mcp-oauth:** support a pre-registered OAuth client so Slack's MCP server can authenticate ([#1537](https://github.com/cuongtranba/kanna/issues/1537)) ([1eb6acc](https://github.com/cuongtranba/kanna/commit/1eb6accaaebc4e7cfdfcf826082c4001097051a6))

## [1.114.2](https://github.com/cuongtranba/kanna/compare/v1.114.1...v1.114.2) (2026-11-23)


### Bug Fixes

* **cron:** clear the chat task list when an inline run clears context ([#1531](https://github.com/cuongtranba/kanna/issues/1531)) ([5f22387](https://github.com/cuongtranba/kanna/commit/5f223875b9863f30f182de159b79cd6f2fa1e6f3))
* **subagents:** fail a run that ends on a provider error ([#1533](https://github.com/cuongtranba/kanna/issues/1533)) ([104be14](https://github.com/cuongtranba/kanna/commit/104be1459a8cb59165cb7e0dd941af7a3dad8d95)), closes [#1392](https://github.com/cuongtranba/kanna/issues/1392)

## [1.114.1](https://github.com/cuongtranba/kanna/compare/v1.114.0...v1.114.1) (2026-11-23)


### Bug Fixes

* **cron:** let cron.update change a job's model and effort ([#1529](https://github.com/cuongtranba/kanna/issues/1529)) ([d893462](https://github.com/cuongtranba/kanna/commit/d893462f8bcc77dcbb6f6e00fd679b04d5972103))

## [1.114.0](https://github.com/cuongtranba/kanna/compare/v1.113.1...v1.114.0) (2026-11-23)


### Features

* **client:** show the model a subagent runs on ([#1527](https://github.com/cuongtranba/kanna/issues/1527)) ([2cdb2d7](https://github.com/cuongtranba/kanna/commit/2cdb2d7640c6154e7555ff6aa70f030f38698fb9))

## [1.113.1](https://github.com/cuongtranba/kanna/compare/v1.113.0...v1.113.1) (2026-11-20)


### Bug Fixes

* **settings:** accept a partial modelOptions in a provider-defaults patch ([#1523](https://github.com/cuongtranba/kanna/issues/1523)) ([a1d381f](https://github.com/cuongtranba/kanna/commit/a1d381f7b88a21036d86343b18d453dbe8949e3b))

## [1.113.0](https://github.com/cuongtranba/kanna/compare/v1.112.3...v1.113.0) (2026-11-19)


### Features

* **mcp:** give Codex and Antigravity sessions the custom MCP servers ([#1521](https://github.com/cuongtranba/kanna/issues/1521)) ([594c37d](https://github.com/cuongtranba/kanna/commit/594c37dfefd121229ceff62e91cd036cd8116b22))

## [1.112.3](https://github.com/cuongtranba/kanna/compare/v1.112.2...v1.112.3) (2026-11-18)


### Bug Fixes

* **wiki:** keep KANNA_DISABLE_SELF_UPDATE in the generated env var list ([#1517](https://github.com/cuongtranba/kanna/issues/1517)) ([2f62f49](https://github.com/cuongtranba/kanna/commit/2f62f49f999044dcf5c27baeeb75a6af4305462c))

## [1.112.2](https://github.com/cuongtranba/kanna/compare/v1.112.1...v1.112.2) (2026-11-18)


### Bug Fixes

* **chat:** really clear context when a plan is approved with clear context ([#1514](https://github.com/cuongtranba/kanna/issues/1514)) ([b739d38](https://github.com/cuongtranba/kanna/commit/b739d38a3a9f84cebb35a49af5fe0b4b003b61d7))

## [1.112.1](https://github.com/cuongtranba/kanna/compare/v1.112.0...v1.112.1) (2026-11-18)


### Bug Fixes

* **chat:** reset the context meter when a chat's context is cleared ([#1512](https://github.com/cuongtranba/kanna/issues/1512)) ([4586993](https://github.com/cuongtranba/kanna/commit/458699326c152d8e617fca9d06438f0d14f7f23a))

## [1.112.0](https://github.com/cuongtranba/kanna/compare/v1.111.0...v1.112.0) (2026-11-18)


### Features

* **plugins:** let a plugin bundle its own npm dependencies ([#1509](https://github.com/cuongtranba/kanna/issues/1509)) ([63d46b8](https://github.com/cuongtranba/kanna/commit/63d46b8484acf7c29696949426c7e8399cb8aa47))

## [1.111.0](https://github.com/cuongtranba/kanna/compare/v1.110.3...v1.111.0) (2026-11-17)


### Features

* **providers:** add Antigravity (agy) as an agent provider over ACP ([#1504](https://github.com/cuongtranba/kanna/issues/1504)) ([f97cc64](https://github.com/cuongtranba/kanna/commit/f97cc645871f90df2e1c76bc0b98391cd3aca028))

## [1.110.3](https://github.com/cuongtranba/kanna/compare/v1.110.2...v1.110.3) (2026-11-17)


### Bug Fixes

* list recent peer chats first and retry a deleted Claude resume on a fresh session ([#1505](https://github.com/cuongtranba/kanna/issues/1505)) ([f9ae72f](https://github.com/cuongtranba/kanna/commit/f9ae72febb4ee1c7848341bad89c6adff3936134))

## [1.110.2](https://github.com/cuongtranba/kanna/compare/v1.110.1...v1.110.2) (2026-11-16)


### Bug Fixes

* **beacon:** let a bare UNC server root grant every share on it ([#1501](https://github.com/cuongtranba/kanna/issues/1501)) ([6fe0994](https://github.com/cuongtranba/kanna/commit/6fe0994bbcd4edbf12d8f94f23e01f7bc45774b4))

## [1.110.1](https://github.com/cuongtranba/kanna/compare/v1.110.0...v1.110.1) (2026-11-16)


### Bug Fixes

* **agent:** track detached Claude session runs so a failed write never escapes as an unhandled rejection ([#1497](https://github.com/cuongtranba/kanna/issues/1497)) ([c511f75](https://github.com/cuongtranba/kanna/commit/c511f75a96cd6ebfdd031e3f7ad078ecdd760d82))

## [1.110.0](https://github.com/cuongtranba/kanna/compare/v1.109.0...v1.110.0) (2026-11-16)


### Features

* **plugins:** plugin pages, useKannaWorkspace and boot start; cron fires on its armed model; Remote MCP public URL warning ([#1495](https://github.com/cuongtranba/kanna/issues/1495)) ([9462f60](https://github.com/cuongtranba/kanna/commit/9462f60fb11e7afe741dabd2efc508d993538973))

## [1.109.0](https://github.com/cuongtranba/kanna/compare/v1.108.2...v1.109.0) (2026-11-14)


### Features

* deliver peer messages into a busy agent's running turn ([#1494](https://github.com/cuongtranba/kanna/issues/1494)) ([7edf051](https://github.com/cuongtranba/kanna/commit/7edf0511d1f001bd5df23ed3bf29ca399bd1f87e))
* give Claude chats the CLI's claude_code tool preset instead of a hand-kept list ([#1492](https://github.com/cuongtranba/kanna/issues/1492)) ([ae59ad2](https://github.com/cuongtranba/kanna/commit/ae59ad2e2d6a7e036a53ff399552f47d92c6d15c))

## [1.108.2](https://github.com/cuongtranba/kanna/compare/v1.108.1...v1.108.2) (2026-11-14)


### Bug Fixes

* give Claude sessions ToolSearch so MCP tool schemas load on demand ([#1489](https://github.com/cuongtranba/kanna/issues/1489)) ([8cf53e9](https://github.com/cuongtranba/kanna/commit/8cf53e9ac4f4afd8e9dcb79199f0c5e40c7de832))

## [1.108.1](https://github.com/cuongtranba/kanna/compare/v1.108.0...v1.108.1) (2026-11-11)


### Bug Fixes

* **prompts:** state loop rules as current facts, drop pressure register ([#1481](https://github.com/cuongtranba/kanna/issues/1481)) ([38b34fe](https://github.com/cuongtranba/kanna/commit/38b34fe5bfb80d639159f4cb783a2f3ef8e1d4df))

## [1.108.0](https://github.com/cuongtranba/kanna/compare/v1.107.5...v1.108.0) (2026-11-11)


### Features

* let agents in different chats message each other ([#1478](https://github.com/cuongtranba/kanna/issues/1478)) ([21046f3](https://github.com/cuongtranba/kanna/commit/21046f3288bbaddf83c286d401d48032cc290a7c))

## [1.107.5](https://github.com/cuongtranba/kanna/compare/v1.107.4...v1.107.5) (2026-11-10)


### Bug Fixes

* **prompts:** correct stale instructions found by a prompt audit ([#1473](https://github.com/cuongtranba/kanna/issues/1473)) ([2ed3b09](https://github.com/cuongtranba/kanna/commit/2ed3b0965c47902d88ee4eb2140aba40916dfd47))

## [1.107.4](https://github.com/cuongtranba/kanna/compare/v1.107.3...v1.107.4) (2026-11-10)


### Bug Fixes

* **cron:** let a job be edited while a run is in flight ([#1471](https://github.com/cuongtranba/kanna/issues/1471)) ([053bd17](https://github.com/cuongtranba/kanna/commit/053bd17330e3a5b6d24ff35ca0b3a7b8e35fe2f0))

## [1.107.3](https://github.com/cuongtranba/kanna/compare/v1.107.2...v1.107.3) (2026-11-09)


### Bug Fixes

* **client:** animate the mobile drawer and sheets as DESIGN.md specifies ([#1469](https://github.com/cuongtranba/kanna/issues/1469)) ([075f0e0](https://github.com/cuongtranba/kanna/commit/075f0e0bfd811e84acdcf4d1e18642c45fe82ecd))
* **transcript:** keep the reader's place during mobile touch scrolling ([#1468](https://github.com/cuongtranba/kanna/issues/1468)) ([869bdb3](https://github.com/cuongtranba/kanna/commit/869bdb36e3bf497e71cfa71440b23a1d57313d18))

## [1.107.2](https://github.com/cuongtranba/kanna/compare/v1.107.1...v1.107.2) (2026-11-09)


### Bug Fixes

* **client:** keep queued messages with long code inside the transcript column ([#1462](https://github.com/cuongtranba/kanna/issues/1462)) ([310ba6c](https://github.com/cuongtranba/kanna/commit/310ba6c3a2bd6b85c61853516c2de96a7178b373))

## [1.107.1](https://github.com/cuongtranba/kanna/compare/v1.107.0...v1.107.1) (2026-11-09)


### Bug Fixes

* **client:** keep chats in starred projects open ([#1460](https://github.com/cuongtranba/kanna/issues/1460)) ([de76be0](https://github.com/cuongtranba/kanna/commit/de76be0f25ab36d1d848f74adf78870d9fea732d))

## [1.107.0](https://github.com/cuongtranba/kanna/compare/v1.106.2...v1.107.0) (2026-11-09)


### Features

* list Claude Code built-in commands in the slash picker ([#1458](https://github.com/cuongtranba/kanna/issues/1458)) ([793c325](https://github.com/cuongtranba/kanna/commit/793c3259e62dbcd892e287ba1833e139f79242f5))

## [1.106.2](https://github.com/cuongtranba/kanna/compare/v1.106.1...v1.106.2) (2026-11-09)


### Bug Fixes

* **client:** stop flex rows overlapping and gate the pattern ([#1456](https://github.com/cuongtranba/kanna/issues/1456)) ([cda0384](https://github.com/cuongtranba/kanna/commit/cda03841292e92f48fbb4bc2b51185f9c26b5d4a))

## [1.106.1](https://github.com/cuongtranba/kanna/compare/v1.106.0...v1.106.1) (2026-11-08)


### Bug Fixes

* **client:** keep MCP server row actions inside the card for long URLs ([#1454](https://github.com/cuongtranba/kanna/issues/1454)) ([9700352](https://github.com/cuongtranba/kanna/commit/9700352f49b2a0ea4dcfadcf8ed345d1881ccd85))

## [1.106.0](https://github.com/cuongtranba/kanna/compare/v1.105.0...v1.106.0) (2026-11-07)


### Features

* **agent:** publish pending interactive tool requests as chat events ([#1449](https://github.com/cuongtranba/kanna/issues/1449)) ([2847327](https://github.com/cuongtranba/kanna/commit/2847327397ec1b3fc37182dac830fa4065bd4e87))
* **remote-mcp:** push event and chat updates over subscriptions/listen ([#1451](https://github.com/cuongtranba/kanna/issues/1451)) ([515a4df](https://github.com/cuongtranba/kanna/commit/515a4df3c176457419c5df0008534fb272f359a9))
* **webhooks:** remove the built-in Slack hook kind ([#1453](https://github.com/cuongtranba/kanna/issues/1453)) ([05d3afd](https://github.com/cuongtranba/kanna/commit/05d3afddad8f476c23cf67d236da63996f384918))


### Bug Fixes

* **remote-mcp:** treat a cursor with a non-numeric sequence as foreign ([#1452](https://github.com/cuongtranba/kanna/issues/1452)) ([77cff56](https://github.com/cuongtranba/kanna/commit/77cff562e4d66adee41d9a6afbff3f2e00f93660))

## [1.105.0](https://github.com/cuongtranba/kanna/compare/v1.104.0...v1.105.0) (2026-11-07)


### Features

* **inbox:** snooze a thread until a time or new activity ([#1447](https://github.com/cuongtranba/kanna/issues/1447)) ([a4834bc](https://github.com/cuongtranba/kanna/commit/a4834bc686fce3ff4b091ee4c648f0ea17cb04f8))

## [1.104.0](https://github.com/cuongtranba/kanna/compare/v1.103.0...v1.104.0) (2026-11-07)


### Features

* **server:** accept Anthropic API keys in the Claude token pool ([#1445](https://github.com/cuongtranba/kanna/issues/1445)) ([5e09866](https://github.com/cuongtranba/kanna/commit/5e0986674114426fcb5660724e3893343bdb907c))

## [1.103.0](https://github.com/cuongtranba/kanna/compare/v1.102.0...v1.103.0) (2026-11-07)


### Features

* **inbox:** bulk select, mark unread and archive with Undo ([#1442](https://github.com/cuongtranba/kanna/issues/1442)) ([41fddd9](https://github.com/cuongtranba/kanna/commit/41fddd9f90e228be5cc21c332ee5a1b0f1436e68))

## [1.102.0](https://github.com/cuongtranba/kanna/compare/v1.101.0...v1.102.0) (2026-11-07)


### Features

* **inbox:** redesign the Inbox list and thread view like a chat app ([#1439](https://github.com/cuongtranba/kanna/issues/1439)) ([ff4c26b](https://github.com/cuongtranba/kanna/commit/ff4c26b86e278ba05bc445f24d0612ea2446ccbb))

## [1.101.0](https://github.com/cuongtranba/kanna/compare/v1.100.4...v1.101.0) (2026-11-07)


### Features

* **inbox:** mute a sender within a source ([#1438](https://github.com/cuongtranba/kanna/issues/1438)) ([1e5fbdb](https://github.com/cuongtranba/kanna/commit/1e5fbdb589295450476bb70fb089aa169981d974))

## [1.100.4](https://github.com/cuongtranba/kanna/compare/v1.100.3...v1.100.4) (2026-11-06)


### Performance Improvements

* **server:** stream subagent runs as per-run ops and page their logs ([#1433](https://github.com/cuongtranba/kanna/issues/1433)) ([cad168a](https://github.com/cuongtranba/kanna/commit/cad168ae1c8c807bb832bfbc788efb6b493da576))

## [1.100.3](https://github.com/cuongtranba/kanna/compare/v1.100.2...v1.100.3) (2026-11-05)


### Performance Improvements

* **server:** send subagent run summaries in the chat snapshot ([#1431](https://github.com/cuongtranba/kanna/issues/1431)) ([3cc8312](https://github.com/cuongtranba/kanna/commit/3cc83122f5b539a78f47dbca934db857de6ede1a))

## [1.100.2](https://github.com/cuongtranba/kanna/compare/v1.100.1...v1.100.2) (2026-11-05)


### Bug Fixes

* **test:** flush detached subagent writes before replay and inject the clock into limit handling ([#1429](https://github.com/cuongtranba/kanna/issues/1429)) ([f8bedd8](https://github.com/cuongtranba/kanna/commit/f8bedd8daf59b4a7e0981d1b1a3a38235ac6bc19))

## [1.100.1](https://github.com/cuongtranba/kanna/compare/v1.100.0...v1.100.1) (2026-11-05)


### Bug Fixes

* **security:** one origin guard for /api and /ws, and a Host check in no-password mode ([#1425](https://github.com/cuongtranba/kanna/issues/1425)) ([182e7b1](https://github.com/cuongtranba/kanna/commit/182e7b1ca4c53d4b1ffaa6bc34376c4911da16cb))

## [1.100.0](https://github.com/cuongtranba/kanna/compare/v1.99.0...v1.100.0) (2026-11-05)


### Features

* **inbox:** autonomy ladder with guardrails, approval cards and handler-turn tool guard (phase 3) ([#1421](https://github.com/cuongtranba/kanna/issues/1421)) ([9c2eddc](https://github.com/cuongtranba/kanna/commit/9c2eddc8429d800be1dfee49ea3d01895fc965ef))
* **inbox:** push preview, Send from notification and Inbox shortcuts (phase 4) ([#1422](https://github.com/cuongtranba/kanna/issues/1422)) ([4798c14](https://github.com/cuongtranba/kanna/commit/4798c14b7d7804ec45fc2bed916a66720f656b0f))

## [1.99.0](https://github.com/cuongtranba/kanna/compare/v1.98.0...v1.99.0) (2026-11-05)


### Features

* **inbox:** ask the agent for drafts with versions and quick prompts (phase 2) ([#1419](https://github.com/cuongtranba/kanna/issues/1419)) ([bff7816](https://github.com/cuongtranba/kanna/commit/bff78161efa69b49bbc2d54ce22cd89c51ac9d30))

## [1.98.0](https://github.com/cuongtranba/kanna/compare/v1.97.0...v1.98.0) (2026-11-05)


### Features

* **inbox:** reply directly through the source's reply tool (phase 1) ([#1417](https://github.com/cuongtranba/kanna/issues/1417)) ([d77f8a1](https://github.com/cuongtranba/kanna/commit/d77f8a1099b3bc4f88092cbd8903f7084bfaf506))


### Bug Fixes

* **chat:** never prune a chat that a source, webhook or inbox thread points at ([#1416](https://github.com/cuongtranba/kanna/issues/1416)) ([55f706e](https://github.com/cuongtranba/kanna/commit/55f706ee27da54f4c8413629f1c6ffb3b2369f10))

## [1.97.0](https://github.com/cuongtranba/kanna/compare/v1.96.0...v1.97.0) (2026-11-05)


### Features

* **settings:** show MCP server error detail behind a hoverable alert icon ([#1409](https://github.com/cuongtranba/kanna/issues/1409)) ([8eb85da](https://github.com/cuongtranba/kanna/commit/8eb85da9a103fc40f171a08b693a1239f3bbb963))


### Bug Fixes

* **mcp:** end the server session after a connect test ([#1414](https://github.com/cuongtranba/kanna/issues/1414)) ([ec6c50d](https://github.com/cuongtranba/kanna/commit/ec6c50d2276c0cab59d7b8a2520575a2de7f803c))

## [1.96.0](https://github.com/cuongtranba/kanna/compare/v1.95.0...v1.96.0) (2026-11-05)


### Features

* **mcp-sources:** show message text in the inbox via textPath ([#1412](https://github.com/cuongtranba/kanna/issues/1412)) ([7407455](https://github.com/cuongtranba/kanna/commit/7407455692d17acd6a3083e58522eafd1ef134f6))
* **mcp-sources:** spec-compliant subscribe mode with per-item reads, catch-up and liveness ([#1410](https://github.com/cuongtranba/kanna/issues/1410)) ([af336d3](https://github.com/cuongtranba/kanna/commit/af336d30a864ebe82a00bba91625e3e2d05c8cdc))

## [1.95.0](https://github.com/cuongtranba/kanna/compare/v1.94.2...v1.95.0) (2026-11-05)


### Features

* **sidebar:** open project search from the phone's sidebar drawer ([#1408](https://github.com/cuongtranba/kanna/issues/1408)) ([45341a2](https://github.com/cuongtranba/kanna/commit/45341a24fda6afe1ee53c701bf39fd5b7c7e12ee))


### Bug Fixes

* **chat:** delete an empty chat once the user leaves it ([#1400](https://github.com/cuongtranba/kanna/issues/1400)) ([d3d9794](https://github.com/cuongtranba/kanna/commit/d3d9794109c7612be3d0f24ad63ed867755a9fb6))

## [1.94.2](https://github.com/cuongtranba/kanna/compare/v1.94.1...v1.94.2) (2026-10-30)


### Bug Fixes

* **tunnel:** keep the expose card loading until the Cloudflare URL answers ([#1395](https://github.com/cuongtranba/kanna/issues/1395)) ([c46e845](https://github.com/cuongtranba/kanna/commit/c46e8456d34e9680bcde4010da1ce0b99f0c190e))

## [1.94.1](https://github.com/cuongtranba/kanna/compare/v1.94.0...v1.94.1) (2026-10-30)


### Bug Fixes

* **sidebar:** expand the open chat's project so its row is visible ([#1393](https://github.com/cuongtranba/kanna/issues/1393)) ([115028b](https://github.com/cuongtranba/kanna/commit/115028b3845f62d036dbdd195f0163040831b647))

## [1.94.0](https://github.com/cuongtranba/kanna/compare/v1.93.0...v1.94.0) (2026-10-28)


### Tests

* **uploads:** fix a CI race in the tus resume test, and release 1.94.0 ([#1388](https://github.com/cuongtranba/kanna/issues/1388)) ([8fae1dc](https://github.com/cuongtranba/kanna/commit/8fae1dca4db2ccad131e628fb85cd0351e5b9a60))

## [1.93.0](https://github.com/cuongtranba/kanna/compare/v1.92.1...v1.93.0) (2026-10-26)


### Features

* **telemetry:** export event-loop delay and child-process memory ([#1368](https://github.com/cuongtranba/kanna/issues/1368)) ([1bbec51](https://github.com/cuongtranba/kanna/commit/1bbec51f298a75bf93dc5bcb96657cb0d13d2935))

## [1.92.1](https://github.com/cuongtranba/kanna/compare/v1.92.0...v1.92.1) (2026-10-23)


### Bug Fixes

* **discovery:** read only the first line of Codex rollout files ([#1365](https://github.com/cuongtranba/kanna/issues/1365)) ([1232187](https://github.com/cuongtranba/kanna/commit/12321878dfff1a1a96551fd6a7b5bd39ed3b5ea8))

## [1.92.0](https://github.com/cuongtranba/kanna/compare/v1.91.0...v1.92.0) (2026-10-21)


### Features

* **sidebar:** pin chats to the top of their project ([#1359](https://github.com/cuongtranba/kanna/issues/1359)) ([b9ff4e2](https://github.com/cuongtranba/kanna/commit/b9ff4e29e466fa88a8b019240d9df56058d030cc))

## [1.91.0](https://github.com/cuongtranba/kanna/compare/v1.90.0...v1.91.0) (2026-10-21)


### Features

* **webhooks:** answer Slack [@mentions](https://github.com/mentions) with a Slack hook kind ([#1352](https://github.com/cuongtranba/kanna/issues/1352)) ([8ecee86](https://github.com/cuongtranba/kanna/commit/8ecee861a687f019dd9d06a2409edb5a11cd4147))

## [1.90.0](https://github.com/cuongtranba/kanna/compare/v1.89.0...v1.90.0) (2026-10-21)


### Features

* **sidebar:** shift/cmd-click multi-select with bulk archive ([#1343](https://github.com/cuongtranba/kanna/issues/1343)) ([328ac3f](https://github.com/cuongtranba/kanna/commit/328ac3fe4c74ad68b4f8cf077a409af230d17f79))


### Bug Fixes

* **inbox:** stop flagging auto-decided tool requests as needs-you ([#1355](https://github.com/cuongtranba/kanna/issues/1355)) ([90919ac](https://github.com/cuongtranba/kanna/commit/90919acc3f9485d089e0cc59caab97010ea23b25))

## [1.89.0](https://github.com/cuongtranba/kanna/compare/v1.88.0...v1.89.0) (2026-10-21)


### Features

* **webhooks:** run a hook's template as a task instead of triaging it ([#1353](https://github.com/cuongtranba/kanna/issues/1353)) ([b4b36c5](https://github.com/cuongtranba/kanna/commit/b4b36c563e3e39602aa5e2ded309da810611bc34))

## [1.88.0](https://github.com/cuongtranba/kanna/compare/v1.87.0...v1.88.0) (2026-10-21)


### Features

* **commands:** every command declares its result; drop client casts and the untyped-results budget ([#1349](https://github.com/cuongtranba/kanna/issues/1349)) ([57f0978](https://github.com/cuongtranba/kanna/commit/57f09784784ae5ddabd3d055be7a135e2791e8cb))
* **parity:** serve HTTP-only web actions as commands and gate web, backend and MCP drift in CI ([#1341](https://github.com/cuongtranba/kanna/issues/1341)) ([6200373](https://github.com/cuongtranba/kanna/commit/62003730270abbd46aaaf2783e72f1213b09ca57))

## [1.87.0](https://github.com/cuongtranba/kanna/compare/v1.86.0...v1.87.0) (2026-10-20)


### Features

* **commands:** type settings and system command results ([#1347](https://github.com/cuongtranba/kanna/issues/1347)) ([cd80052](https://github.com/cuongtranba/kanna/commit/cd80052aae08699f122fcc734e06b4d076c21191))

## [1.86.0](https://github.com/cuongtranba/kanna/compare/v1.85.0...v1.86.0) (2026-10-20)


### Features

* **commands:** type command results from the registry, pilot on git/diff ([#1346](https://github.com/cuongtranba/kanna/issues/1346)) ([64cafff](https://github.com/cuongtranba/kanna/commit/64cafff028c54fad1e41610d0d53d24860af2c3f))
* **remote-mcp:** derive typed tool inputs from the command registry ([#1340](https://github.com/cuongtranba/kanna/issues/1340)) ([7b800cb](https://github.com/cuongtranba/kanna/commit/7b800cb96799251ab3b5dcfba800cb77611107fc))

## [1.85.0](https://github.com/cuongtranba/kanna/compare/v1.84.0...v1.85.0) (2026-10-20)


### Features

* **commands:** one command registry for the web UI, the WS router and remote MCP ([#1339](https://github.com/cuongtranba/kanna/issues/1339)) ([94f0395](https://github.com/cuongtranba/kanna/commit/94f03955821ded628440ad300cfeb0aba0f3827c))


### Bug Fixes

* **remote-mcp:** redact secrets at the MCP egress for every tool ([#1337](https://github.com/cuongtranba/kanna/issues/1337)) ([0d1af59](https://github.com/cuongtranba/kanna/commit/0d1af593caa4ba127cdb57428f95a149a32364e4))

## [1.84.0](https://github.com/cuongtranba/kanna/compare/v1.83.2...v1.84.0) (2026-10-20)


### Features

* **webhooks:** filter deliveries with a YAML on/if filter evaluated in CEL ([#1334](https://github.com/cuongtranba/kanna/issues/1334)) ([b3d31e7](https://github.com/cuongtranba/kanna/commit/b3d31e75b10129e20a76576e246f314bc831fac2))

## [1.83.2](https://github.com/cuongtranba/kanna/compare/v1.83.1...v1.83.2) (2026-10-20)


### Bug Fixes

* **deps:** pin better-auth packages to one version ([#1329](https://github.com/cuongtranba/kanna/issues/1329)) ([bdfe784](https://github.com/cuongtranba/kanna/commit/bdfe7844d729094c622973335b1fabf782039c29))
* **event-store:** replay chat-tasks.jsonl on boot ([#1331](https://github.com/cuongtranba/kanna/issues/1331)) ([8008278](https://github.com/cuongtranba/kanna/commit/80082789a77f7a50789e4be7adaa21b97289e16a)), closes [#1325](https://github.com/cuongtranba/kanna/issues/1325)

## [1.83.1](https://github.com/cuongtranba/kanna/compare/v1.83.0...v1.83.1) (2026-10-20)


### Bug Fixes

* **c3:** re-aim c3-126 eval anchor at useInboxToasts.test.tsx ([7472a70](https://github.com/cuongtranba/kanna/commit/7472a70d6c8c3953865f534fd2339d2eab5b0c0b))

## [1.83.0](https://github.com/cuongtranba/kanna/compare/v1.82.0...v1.83.0) (2026-10-20)


### Features

* **mcp-sources:** ingest MCP server messages into the Inbox by subscription or polling ([#1323](https://github.com/cuongtranba/kanna/issues/1323)) ([18672d5](https://github.com/cuongtranba/kanna/commit/18672d5d4c20d33dd39e09f10894958269c70604))
* **service-bus:** mirror the bus into an embedded or external NATS JetStream ([#1327](https://github.com/cuongtranba/kanna/issues/1327)) ([0baf8c4](https://github.com/cuongtranba/kanna/commit/0baf8c482442d45b7d5069011dfd81abd17e9057))

## [1.82.0](https://github.com/cuongtranba/kanna/compare/v1.81.2...v1.82.0) (2026-10-20)


### Features

* **inbox:** inbound threads with a draft-only handler agent, inbox registry and reply path ([#1320](https://github.com/cuongtranba/kanna/issues/1320)) ([38fd8bc](https://github.com/cuongtranba/kanna/commit/38fd8bc7132549098c09dec1081ae679af9469f6))
* **inbox:** inbox page with Inbox/Activity tabs, needs-you toasts, badge and push ([#1322](https://github.com/cuongtranba/kanna/issues/1322)) ([c3709a1](https://github.com/cuongtranba/kanna/commit/c3709a1e138ce48877f6cb90631bc38e78c2c43d))
* **remote-mcp:** record who sent each MCP call, report progress, and stop duplicate work ([#1302](https://github.com/cuongtranba/kanna/issues/1302)) ([bb7d63e](https://github.com/cuongtranba/kanna/commit/bb7d63e913c97538ed3ad7aa2a0c496ab519e698))
* **service-bus:** add ServiceBus port, envelope and EventStore tap ([#1319](https://github.com/cuongtranba/kanna/issues/1319)) ([5bacc06](https://github.com/cuongtranba/kanna/commit/5bacc06811b0a2c20b64831fb749432577d83d56))

## [1.81.2](https://github.com/cuongtranba/kanna/compare/v1.81.1...v1.81.2) (2026-10-19)


### Bug Fixes

* **webhooks:** generate a title for chats spawned by a webhook ([#1314](https://github.com/cuongtranba/kanna/issues/1314)) ([9e2b97a](https://github.com/cuongtranba/kanna/commit/9e2b97ab2107a335fbc2de7ded487c3713c50be8))

## [1.81.1](https://github.com/cuongtranba/kanna/compare/v1.81.0...v1.81.1) (2026-10-19)


### Bug Fixes

* **codex:** ignore sub-agent thread notifications on the main turn ([#1309](https://github.com/cuongtranba/kanna/issues/1309)) ([95938ba](https://github.com/cuongtranba/kanna/commit/95938ba1193ce6771e494de7d27ea9d362859899)), closes [#1308](https://github.com/cuongtranba/kanna/issues/1308)

## [1.81.0](https://github.com/cuongtranba/kanna/compare/v1.80.0...v1.81.0) (2026-10-17)


### Features

* **webhooks:** searchable project and chat picker, and a per-hook model ([#1304](https://github.com/cuongtranba/kanna/issues/1304)) ([ec6b933](https://github.com/cuongtranba/kanna/commit/ec6b933fcaa2f8dc144856ae6d881e1bcb6a640b))

## [1.80.0](https://github.com/cuongtranba/kanna/compare/v1.79.1...v1.80.0) (2026-10-16)


### Features

* **client:** surface chats waiting for input in the tab title and tab strip ([#1300](https://github.com/cuongtranba/kanna/issues/1300)) ([125173c](https://github.com/cuongtranba/kanna/commit/125173cee350d4b7dae02a3b9aba163a5f3aad4e))

## [1.79.1](https://github.com/cuongtranba/kanna/compare/v1.79.0...v1.79.1) (2026-10-15)


### Bug Fixes

* **codex:** enable the update_plan tool so Codex can publish its plan ([#1293](https://github.com/cuongtranba/kanna/issues/1293)) ([1ad05c0](https://github.com/cuongtranba/kanna/commit/1ad05c0194fd27e77e8818c89e4c8959b45c8be5))

## [1.79.0](https://github.com/cuongtranba/kanna/compare/v1.78.0...v1.79.0) (2026-10-15)


### Features

* **codex:** tell Codex to publish its plan through update_plan ([#1291](https://github.com/cuongtranba/kanna/issues/1291)) ([d252a7a](https://github.com/cuongtranba/kanna/commit/d252a7a3e71baf78f7e641e19f4a53183103b39c))

## [1.78.0](https://github.com/cuongtranba/kanna/compare/v1.77.0...v1.78.0) (2026-10-15)


### Features

* **webhooks:** inbound webhooks that notify, queue a prompt, or spawn a chat ([#1289](https://github.com/cuongtranba/kanna/issues/1289)) ([09d25bf](https://github.com/cuongtranba/kanna/commit/09d25bf6c78a8c4ed79bd17a85d68bc2ca5c58de))

## [1.77.0](https://github.com/cuongtranba/kanna/compare/v1.76.4...v1.77.0) (2026-10-15)


### Features

* **chat:** type out the live reply with a caret instead of jumping in 100 ms chunks ([#1287](https://github.com/cuongtranba/kanna/issues/1287)) ([90ce461](https://github.com/cuongtranba/kanna/commit/90ce461fab578c55d8116dc475d4b23176d76755))

## [1.76.4](https://github.com/cuongtranba/kanna/compare/v1.76.3...v1.76.4) (2026-10-13)


### Bug Fixes

* **tasks:** tell the model to create tasks one at a time in display order ([#1281](https://github.com/cuongtranba/kanna/issues/1281)) ([8c7a5d7](https://github.com/cuongtranba/kanna/commit/8c7a5d74dfd946d77653191f146e35a9a681b1ce))

## [1.76.3](https://github.com/cuongtranba/kanna/compare/v1.76.2...v1.76.3) (2026-10-13)


### Bug Fixes

* **push:** do not announce a stopped turn as done ([#1279](https://github.com/cuongtranba/kanna/issues/1279)) ([7ef8879](https://github.com/cuongtranba/kanna/commit/7ef887980e2b53e64a5dc42a4145a216f2d58c5f))
* **push:** send "done" only when the chat has no background work left ([#1277](https://github.com/cuongtranba/kanna/issues/1277)) ([1281aba](https://github.com/cuongtranba/kanna/commit/1281aba8c18944c6b07952191a945efaa92cf325))

## [1.76.2](https://github.com/cuongtranba/kanna/compare/v1.76.1...v1.76.2) (2026-10-13)


### Bug Fixes

* **plan:** show the plan when ExitPlanMode shares a message with its plan file ([#1274](https://github.com/cuongtranba/kanna/issues/1274)) ([c009482](https://github.com/cuongtranba/kanna/commit/c0094823778a9c1367a96bb9a58c059e6fd02a33))

## [1.76.1](https://github.com/cuongtranba/kanna/compare/v1.76.0...v1.76.1) (2026-10-13)


### Bug Fixes

* **push:** replace a subscription made with an old VAPID key ([#1270](https://github.com/cuongtranba/kanna/issues/1270)) ([f7250e7](https://github.com/cuongtranba/kanna/commit/f7250e7d197ac8556bd6335103b6f94ce796bc0d))

## [1.76.0](https://github.com/cuongtranba/kanna/compare/v1.75.1...v1.76.0) (2026-10-13)


### Features

* **panes:** open Settings, Cron, Workflows, Projects and Boards as workspace tabs ([#1268](https://github.com/cuongtranba/kanna/issues/1268)) ([d238552](https://github.com/cuongtranba/kanna/commit/d238552954f954b4e6004c5551718a70720fec5e))

## [1.75.1](https://github.com/cuongtranba/kanna/compare/v1.75.0...v1.75.1) (2026-10-13)


### Bug Fixes

* **push:** show why enabling push failed, next to the button ([#1266](https://github.com/cuongtranba/kanna/issues/1266)) ([756c9e9](https://github.com/cuongtranba/kanna/commit/756c9e960650fe711801d9576e2402b4b157eec4))

## [1.75.0](https://github.com/cuongtranba/kanna/compare/v1.74.1...v1.75.0) (2026-10-12)


### Features

* **providers:** custom Anthropic-compatible endpoints — GLM, Qwen, Kimi, DeepSeek, MiniMax, local Ollama ([#1261](https://github.com/cuongtranba/kanna/issues/1261)) ([7559879](https://github.com/cuongtranba/kanna/commit/75598791855b4a79bbd38933e838e14a381be256))

## [1.74.1](https://github.com/cuongtranba/kanna/compare/v1.74.0...v1.74.1) (2026-10-12)


### Bug Fixes

* **ask-user-question:** tick multi-select options whose label contains a comma ([#1262](https://github.com/cuongtranba/kanna/issues/1262)) ([a93af41](https://github.com/cuongtranba/kanna/commit/a93af4190095496049dc3e2a6ca55ae2b121104f))

## [1.74.0](https://github.com/cuongtranba/kanna/compare/v1.73.1...v1.74.0) (2026-10-12)


### Features

* **remote-mcp:** serve MCP 2026-07-28 so ChatGPT can connect ([#1258](https://github.com/cuongtranba/kanna/issues/1258)) ([f02fe79](https://github.com/cuongtranba/kanna/commit/f02fe79e056db666a316d6fddb78c06e7d095fe8))

## [1.73.1](https://github.com/cuongtranba/kanna/compare/v1.73.0...v1.73.1) (2026-10-12)


### Bug Fixes

* **cron:** wait for background work instead of clearing an inline chat ([#1255](https://github.com/cuongtranba/kanna/issues/1255)) ([72ed636](https://github.com/cuongtranba/kanna/commit/72ed6366886ef9e25525ab9f041cbf3de1063096))
* **remote-mcp:** let the OAuth sign-in form send its real Origin ([#1253](https://github.com/cuongtranba/kanna/issues/1253)) ([ed19bfe](https://github.com/cuongtranba/kanna/commit/ed19bfeb997dd682e02cc139e17135e70bf8edf6))

## [1.73.0](https://github.com/cuongtranba/kanna/compare/v1.72.0...v1.73.0) (2026-10-11)


### Features

* **remote-mcp:** serve Kanna as a Streamable HTTP MCP server with Better Auth OAuth and password bearer ([#1249](https://github.com/cuongtranba/kanna/issues/1249)) ([996a89e](https://github.com/cuongtranba/kanna/commit/996a89e4be23ad64086fe0d3fc6f7ee703532d4d))

## [1.72.0](https://github.com/cuongtranba/kanna/compare/v1.71.2...v1.72.0) (2026-10-11)


### Features

* **auth:** back --password with Better Auth ([#1247](https://github.com/cuongtranba/kanna/issues/1247)) ([955eac3](https://github.com/cuongtranba/kanna/commit/955eac320e91f3fc56f8bf1881194e3bbd5c01aa))

## [1.71.2](https://github.com/cuongtranba/kanna/compare/v1.71.1...v1.71.2) (2026-10-11)


### Bug Fixes

* **brand:** one Kanna mark everywhere, and a Beacons feature page in the wiki ([#1244](https://github.com/cuongtranba/kanna/issues/1244)) ([c19e1ae](https://github.com/cuongtranba/kanna/commit/c19e1ae3aed368781e1f6761373b1167f38c644d))

## [1.71.1](https://github.com/cuongtranba/kanna/compare/v1.71.0...v1.71.1) (2026-10-11)


### Bug Fixes

* **chat:** show a background subagent run in the footer and sidebar after the turn ends ([#1243](https://github.com/cuongtranba/kanna/issues/1243)) ([41b4032](https://github.com/cuongtranba/kanna/commit/41b4032b2f9ecc8fbbd000394fd57ca821e68e77))

## [1.71.0](https://github.com/cuongtranba/kanna/compare/v1.70.1...v1.71.0) (2026-10-10)


### Features

* **beacon:** beacons update themselves from the GitHub release ([#1238](https://github.com/cuongtranba/kanna/issues/1238)) ([551dda3](https://github.com/cuongtranba/kanna/commit/551dda3a5a6d417c8a3b387f1d6f9f59a50c7ab1))


### Bug Fixes

* **beacon:** wait for the Win7 session test helper to exit ([#1240](https://github.com/cuongtranba/kanna/issues/1240)) ([cc689db](https://github.com/cuongtranba/kanna/commit/cc689dbfa21261db61b08c9174f11aa3bdafd069))

## [1.70.1](https://github.com/cuongtranba/kanna/compare/v1.70.0...v1.70.1) (2026-10-10)


### Bug Fixes

* **subagents:** allow delegate_subagent during an SDK self-wake ([#1236](https://github.com/cuongtranba/kanna/issues/1236)) ([11ceec9](https://github.com/cuongtranba/kanna/commit/11ceec9adcb547f0061ff7a5ee2331e1cac4d153))

## [1.70.0](https://github.com/cuongtranba/kanna/compare/v1.69.0...v1.70.0) (2026-10-09)


### Features

* **beacon:** stream files between Kanna and a beacon with beacon_pull and beacon_push ([#1231](https://github.com/cuongtranba/kanna/issues/1231)) ([45664e1](https://github.com/cuongtranba/kanna/commit/45664e164d5680d9b58f72f7ac87e2a86c159dea))

## [1.69.0](https://github.com/cuongtranba/kanna/compare/v1.68.0...v1.69.0) (2026-10-09)


### Features

* **beacon:** pair the Windows 7 tray from copied text ([#1229](https://github.com/cuongtranba/kanna/issues/1229)) ([7d43502](https://github.com/cuongtranba/kanna/commit/7d435025b086328578fdfa38bd25347b1c97fad9))

## [1.68.0](https://github.com/cuongtranba/kanna/compare/v1.67.0...v1.68.0) (2026-10-09)


### Features

* **beacon:** Windows 7 beacon in Go 1.20 (CLI + tray) ([#1227](https://github.com/cuongtranba/kanna/issues/1227)) ([146d9d0](https://github.com/cuongtranba/kanna/commit/146d9d055b5ebcf5db3faa8017931f5ac4087472))


### Bug Fixes

* **client:** show a green Copied tick after every copy-to-clipboard button ([#1224](https://github.com/cuongtranba/kanna/issues/1224)) ([33c60c8](https://github.com/cuongtranba/kanna/commit/33c60c82792c07a5fc9af02aad4b4e82c7ce344a))

## [1.67.0](https://github.com/cuongtranba/kanna/compare/v1.66.0...v1.67.0) (2026-10-08)


### Features

* **beacon:** desktop app with a window and tray, and scope sync from the machine ([#1222](https://github.com/cuongtranba/kanna/issues/1222)) ([385ea76](https://github.com/cuongtranba/kanna/commit/385ea761d12a6ee817d0dc555d42db1d369dbe5d))

## [1.66.0](https://github.com/cuongtranba/kanna/compare/v1.65.0...v1.66.0) (2026-10-08)


### Features

* **chat:** stream the model's output live while it is generated ([#1219](https://github.com/cuongtranba/kanna/issues/1219)) ([10f1204](https://github.com/cuongtranba/kanna/commit/10f12044510c34f61eeaf52a1cf5866f213e247c))

## [1.65.0](https://github.com/cuongtranba/kanna/compare/v1.64.1...v1.65.0) (2026-10-08)


### Features

* **beacon:** Phase 1 companion daemon — pair a machine, read and run over beacon tools ([#1215](https://github.com/cuongtranba/kanna/issues/1215)) ([7331fbd](https://github.com/cuongtranba/kanna/commit/7331fbd683e1992eb8c91962ad2ec11faf9beaa0))

## [1.64.1](https://github.com/cuongtranba/kanna/compare/v1.64.0...v1.64.1) (2026-10-08)


### Bug Fixes

* **subagents:** keep main's context when a background run finishes outside a loop ([#1212](https://github.com/cuongtranba/kanna/issues/1212)) ([18ed86e](https://github.com/cuongtranba/kanna/commit/18ed86edeba5a314c39638ab24efd73affb6396c))

## [1.64.0](https://github.com/cuongtranba/kanna/compare/v1.63.3...v1.64.0) (2026-10-08)


### Features

* **uploads:** resumable tus uploads and Range-aware downloads ([#1210](https://github.com/cuongtranba/kanna/issues/1210)) ([05b6454](https://github.com/cuongtranba/kanna/commit/05b64542130c09b5f9082bca44164cd9a678f91f))

## [1.63.3](https://github.com/cuongtranba/kanna/compare/v1.63.2...v1.63.3) (2026-10-08)


### Bug Fixes

* **subagents:** run Claude subagents at their configured 1M context window ([#1208](https://github.com/cuongtranba/kanna/issues/1208)) ([64528c6](https://github.com/cuongtranba/kanna/commit/64528c66ba1ad8ea122a2230c10b9c88958ea5d1))

## [1.63.2](https://github.com/cuongtranba/kanna/compare/v1.63.1...v1.63.2) (2026-10-07)


### Bug Fixes

* **chat:** focus the composer when a shortcut switches sessions ([#1203](https://github.com/cuongtranba/kanna/issues/1203)) ([fdfbf0c](https://github.com/cuongtranba/kanna/commit/fdfbf0c7a2a57604e6b87ab3a18935c433393618))

## [1.63.1](https://github.com/cuongtranba/kanna/compare/v1.63.0...v1.63.1) (2026-10-07)


### Bug Fixes

* **claude:** explain claude_code_version_too_old instead of a raw 400 card ([#1201](https://github.com/cuongtranba/kanna/issues/1201)) ([4869420](https://github.com/cuongtranba/kanna/commit/4869420e5cbc4a8f5f98b60f0d7757417d5ffd3f)), closes [#1198](https://github.com/cuongtranba/kanna/issues/1198)
* **uploads:** transliterate non-ASCII filenames and reuse identical uploads ([#1200](https://github.com/cuongtranba/kanna/issues/1200)) ([4b4f6bb](https://github.com/cuongtranba/kanna/commit/4b4f6bb5666b5e25f0ecd2bb75cede38f4ff5e45)), closes [#1199](https://github.com/cuongtranba/kanna/issues/1199)

## [1.63.0](https://github.com/cuongtranba/kanna/compare/v1.62.0...v1.63.0) (2026-10-04)


### Features

* **genui:** embed fetched data inline as a columns-and-rows table ([#1186](https://github.com/cuongtranba/kanna/issues/1186)) ([10fa143](https://github.com/cuongtranba/kanna/commit/10fa1430b82dec7696bcb887e2e58bcf52ef1020))

## [1.62.0](https://github.com/cuongtranba/kanna/compare/v1.61.1...v1.62.0) (2026-10-04)


### Features

* **genui:** FlowDiagram — node-and-edge diagrams laid out by ELK, with static and live flow edges ([#1187](https://github.com/cuongtranba/kanna/issues/1187)) ([f3c6ee8](https://github.com/cuongtranba/kanna/commit/f3c6ee8fc6508f6b5bb1b5d0d664a7b303cf021f))

## [1.61.1](https://github.com/cuongtranba/kanna/compare/v1.61.0...v1.61.1) (2026-09-29)


### Bug Fixes

* **share:** render shared chats with the chat's own rows and keep generative-view data ([#1180](https://github.com/cuongtranba/kanna/issues/1180)) ([94a58bd](https://github.com/cuongtranba/kanna/commit/94a58bd022ee927374018203d165dc1134e622f4))

## [1.61.0](https://github.com/cuongtranba/kanna/compare/v1.60.4...v1.61.0) (2026-09-29)


### Features

* **genui:** generative UI — validated interactive views, financial charts and dataset sources ([#1177](https://github.com/cuongtranba/kanna/issues/1177)) ([3b71f28](https://github.com/cuongtranba/kanna/commit/3b71f28266a957af4c8b763e7dde3fe87bf7f742))

## [1.60.4](https://github.com/cuongtranba/kanna/compare/v1.60.3...v1.60.4) (2026-09-27)


### Bug Fixes

* **server:** stop handing Kanna's NODE_ENV to the processes it runs for a project ([#1171](https://github.com/cuongtranba/kanna/issues/1171)) ([9425a49](https://github.com/cuongtranba/kanna/commit/9425a4991912fe845243bd728d29950de0c5de56))

## [1.60.3](https://github.com/cuongtranba/kanna/compare/v1.60.2...v1.60.3) (2026-09-25)


### Bug Fixes

* **mcp-oauth:** request offline_access and respawn a session whose bearer expired ([#1167](https://github.com/cuongtranba/kanna/issues/1167)) ([0b085df](https://github.com/cuongtranba/kanna/commit/0b085dfdb9296eccf8f273cf218cb7061715e536))

## [1.60.2](https://github.com/cuongtranba/kanna/compare/v1.60.1...v1.60.2) (2026-09-25)


### Bug Fixes

* **mcp-oauth:** register as a native client so a strict authorization server accepts the loopback redirect ([#1164](https://github.com/cuongtranba/kanna/issues/1164)) ([db58734](https://github.com/cuongtranba/kanna/commit/db58734c37c5c071bb154e8ba172276073492170))

## [1.60.1](https://github.com/cuongtranba/kanna/compare/v1.60.0...v1.60.1) (2026-09-25)


### Bug Fixes

* **tasks:** keep a subagent's native tasks whole and in their own scope ([#1161](https://github.com/cuongtranba/kanna/issues/1161)) ([cb8d902](https://github.com/cuongtranba/kanna/commit/cb8d9024c7b2452ba25257c355bfd369d0f0c021))

## [1.60.0](https://github.com/cuongtranba/kanna/compare/v1.59.2...v1.60.0) (2026-09-25)


### Features

* **projects:** add Delete project, removing all data Kanna stored for it ([#1160](https://github.com/cuongtranba/kanna/issues/1160)) ([02e6ca7](https://github.com/cuongtranba/kanna/commit/02e6ca7fd5960514bba19e93be99ed4a15f2e42c))


### Bug Fixes

* **cron:** carry cron job state on the chat.ops delta stream ([#1158](https://github.com/cuongtranba/kanna/issues/1158)) ([7da4c38](https://github.com/cuongtranba/kanna/commit/7da4c3850df95dfaffe03df3890cc74510b96a80))

## [1.59.2](https://github.com/cuongtranba/kanna/compare/v1.59.1...v1.59.2) (2026-09-25)


### Bug Fixes

* **client:** show a pending state for every side effect the UI triggers ([#1156](https://github.com/cuongtranba/kanna/issues/1156)) ([e4f85c7](https://github.com/cuongtranba/kanna/commit/e4f85c7a180999fa1e0096d9b68e79b5432824c6))

## [1.59.1](https://github.com/cuongtranba/kanna/compare/v1.59.0...v1.59.1) (2026-09-23)


### Bug Fixes

* **skills:** uninstall a skill from every agent so it actually leaves the lock ([#1151](https://github.com/cuongtranba/kanna/issues/1151)) ([4caed2b](https://github.com/cuongtranba/kanna/commit/4caed2b537dda14492b8be454348f15f4e953523))

## [1.59.0](https://github.com/cuongtranba/kanna/compare/v1.58.1...v1.59.0) (2026-09-23)


### Features

* **shortcuts:** add a recent-tabs switcher and number jump for pane tabs ([#1146](https://github.com/cuongtranba/kanna/issues/1146)) ([bbc5fdf](https://github.com/cuongtranba/kanna/commit/bbc5fdf41a052a5c2e66f468ddae1d9b1192d321))


### Bug Fixes

* **claude:** report per-turn cost from the SDK running total ([#1149](https://github.com/cuongtranba/kanna/issues/1149)) ([e72cb2b](https://github.com/cuongtranba/kanna/commit/e72cb2b33df7a8bc37b0f313e0edc45ec5bb2406))
* **loop:** block edits with a PreToolUse hook instead of canUseTool ([#1150](https://github.com/cuongtranba/kanna/issues/1150)) ([f7aa582](https://github.com/cuongtranba/kanna/commit/f7aa58266f98f5d8e5c8ec63b1d4bcc176b01e7c))
* **models:** make the Settings model list the chat's model catalog ([#1148](https://github.com/cuongtranba/kanna/issues/1148)) ([833e2b9](https://github.com/cuongtranba/kanna/commit/833e2b94d0050a6706862f9536797b6e22d7fa24))
* **plugins:** compile bundles in a child process so a wedged Bun.build cannot hang the server or CI ([#1144](https://github.com/cuongtranba/kanna/issues/1144)) ([0433a1c](https://github.com/cuongtranba/kanna/commit/0433a1cb81eb5fb32a013c60596d65968e765677))

## [1.58.1](https://github.com/cuongtranba/kanna/compare/v1.58.0...v1.58.1) (2026-09-23)


### Bug Fixes

* **plugins:** inject the contributions loader so a module mock cannot poison CI ([#1141](https://github.com/cuongtranba/kanna/issues/1141)) ([5736e07](https://github.com/cuongtranba/kanna/commit/5736e07312999ffad7e813e3f85d5e44af5a6b03))

## [1.58.0](https://github.com/cuongtranba/kanna/compare/v1.57.1...v1.58.0) (2026-09-23)


### Features

* **shortcuts:** add a Spotlight-style project quick switcher ([#1139](https://github.com/cuongtranba/kanna/issues/1139)) ([ef440fa](https://github.com/cuongtranba/kanna/commit/ef440fa40dfb1565d423bf201f509d375f816a40))

## [1.57.1](https://github.com/cuongtranba/kanna/compare/v1.57.0...v1.57.1) (2026-09-21)


### Bug Fixes

* **composer:** keep agents and file paths visible when @ lists projects ([#1134](https://github.com/cuongtranba/kanna/issues/1134)) ([2f198a4](https://github.com/cuongtranba/kanna/commit/2f198a40362f2fd9d6cb0847b403d6a9fc3fab01))
* **loop:** keep the tail of a background run result in task notifications ([#1130](https://github.com/cuongtranba/kanna/issues/1130)) ([b0b4dd1](https://github.com/cuongtranba/kanna/commit/b0b4dd154e1423cb062b60633973651c01b7311d))

## [1.57.0](https://github.com/cuongtranba/kanna/compare/v1.56.0...v1.57.0) (2026-09-20)


### Features

* **composer:** mention a project with @project/&lt;name&gt; to bring it into the chat ([#1129](https://github.com/cuongtranba/kanna/issues/1129)) ([871cedb](https://github.com/cuongtranba/kanna/commit/871cedb36808a973eb10e5e64edcce18beb0e6a2))
* **loop:** track loop progress in durable chat tasks, not PROGRESS.md ([#1119](https://github.com/cuongtranba/kanna/issues/1119)) ([a31bb47](https://github.com/cuongtranba/kanna/commit/a31bb47718ea3ba607bf310bf3f9eb1943c5d07e))


### Bug Fixes

* **alerting:** compare an install against itself, not against the fleet ([#1128](https://github.com/cuongtranba/kanna/issues/1128)) ([25ef715](https://github.com/cuongtranba/kanna/commit/25ef7154683c7cd1e39e989d60f842f0161a6409))
* **composer:** keep a chat's own model when the runtime provider resolves ([#1127](https://github.com/cuongtranba/kanna/issues/1127)) ([f937ed0](https://github.com/cuongtranba/kanna/commit/f937ed0dbaa01826049e71f51b04ecc932e81e52))
* **push:** group notifications by chat, and re-alert when one replaces another ([#1126](https://github.com/cuongtranba/kanna/issues/1126)) ([48e3cb8](https://github.com/cuongtranba/kanna/commit/48e3cb8fe6ed4db87a83dd3c0936688effe12a3d))
* **tracking:** name the absolute path when a task document is created ([#1124](https://github.com/cuongtranba/kanna/issues/1124)) ([dd01a09](https://github.com/cuongtranba/kanna/commit/dd01a09ca0feab99984fd6a43138b3aa712adcef))

## [1.56.0](https://github.com/cuongtranba/kanna/compare/v1.55.3...v1.56.0) (2026-09-17)


### Features

* **tasks:** restore progress tracking with the Task tools and a Tasks card ([#1116](https://github.com/cuongtranba/kanna/issues/1116)) ([e8842f3](https://github.com/cuongtranba/kanna/commit/e8842f377f8165ae8fb36900f11db9982abfb213))

## [1.55.3](https://github.com/cuongtranba/kanna/compare/v1.55.2...v1.55.3) (2026-09-17)


### Bug Fixes

* **compaction:** emit context-window usage on the SDK driver, leave compaction to the CLI ([#1114](https://github.com/cuongtranba/kanna/issues/1114)) ([651a4b5](https://github.com/cuongtranba/kanna/commit/651a4b5d3a89f63e74b70311fdb7fa99b5e80bfb))

## [1.55.2](https://github.com/cuongtranba/kanna/compare/v1.55.1...v1.55.2) (2026-09-17)


### Bug Fixes

* **chat-ui:** stop header status and composer hint overlapping on mobile ([#1111](https://github.com/cuongtranba/kanna/issues/1111)) ([ea47dbe](https://github.com/cuongtranba/kanna/commit/ea47dbead90a3c06f848bccd9717c0fff72845c5))
* **models:** stop a server-originated turn falling back to the catalog default model ([#1113](https://github.com/cuongtranba/kanna/issues/1113)) ([fb55fcb](https://github.com/cuongtranba/kanna/commit/fb55fcb5eb6c49902861e2832f0f7e2da2776334))

## [1.55.1](https://github.com/cuongtranba/kanna/compare/v1.55.0...v1.55.1) (2026-09-16)


### Bug Fixes

* **oauth-pool:** stop an overage-cycle reset locking a healthy token for weeks ([#1108](https://github.com/cuongtranba/kanna/issues/1108)) ([ad9a4b3](https://github.com/cuongtranba/kanna/commit/ad9a4b39a3282ad864384e805a5f365ccc8daff8)), closes [#1103](https://github.com/cuongtranba/kanna/issues/1103)

## [1.55.0](https://github.com/cuongtranba/kanna/compare/v1.54.0...v1.55.0) (2026-09-15)


### Features

* **composer:** show prompt history shortcut hint ([640aaf1](https://github.com/cuongtranba/kanna/commit/640aaf121f36987c0263df8937c5f4b60d44f550))
* **composer:** show prompt history shortcut hint ([356d0fe](https://github.com/cuongtranba/kanna/commit/356d0fec4de4ec25f9e0ffbd225d20a7c1365124))
* **tools:** expose the native SendMessage tool on the SDK driver ([#1102](https://github.com/cuongtranba/kanna/issues/1102)) ([431e775](https://github.com/cuongtranba/kanna/commit/431e77587baf4668f60980d81e6a182a855df7f5))


### Bug Fixes

* **composer:** keep the picked provider's model when it differs from the chat's runtime provider ([#1101](https://github.com/cuongtranba/kanna/issues/1101)) ([6f05457](https://github.com/cuongtranba/kanna/commit/6f05457d7d8ea0f3076656aeed3a9c8b9cde4cb9))

## [1.54.0](https://github.com/cuongtranba/kanna/compare/v1.53.0...v1.54.0) (2026-09-13)


### Features

* **loop:** parallel workers claim tasks under a run-bound lease ([#1088](https://github.com/cuongtranba/kanna/issues/1088)) ([e52ab6e](https://github.com/cuongtranba/kanna/commit/e52ab6e959ffceb5b5a34ef94da9145d18e3f54b))


### Bug Fixes

* **ui:** close audit findings ([#1094](https://github.com/cuongtranba/kanna/issues/1094)) ([9608c35](https://github.com/cuongtranba/kanna/commit/9608c358b640bda27cd2a37e251da9990ef9d06f))
* **ws-router:** route every client command through a typed table ([#1092](https://github.com/cuongtranba/kanna/issues/1092)) ([c1f4738](https://github.com/cuongtranba/kanna/commit/c1f4738434bc8627b93ea47bf4d4c2b031c86507))

## [1.53.0](https://github.com/cuongtranba/kanna/compare/v1.52.0...v1.53.0) (2026-09-10)


### Features

* **compaction:** type SDK compaction metadata, register hooks, keep the primer whole ([#1083](https://github.com/cuongtranba/kanna/issues/1083)) ([a2de9b2](https://github.com/cuongtranba/kanna/commit/a2de9b221c59ff87b15c973617df96b2c9fb39e2))
* **tools:** expose the native LSP tool on both drivers ([#1084](https://github.com/cuongtranba/kanna/issues/1084)) ([19fd66d](https://github.com/cuongtranba/kanna/commit/19fd66d9421e2144982293d4b890859616e615dd))


### Bug Fixes

* **settings:** stop the Changelog update badge overrunning its rail ([#1081](https://github.com/cuongtranba/kanna/issues/1081)) ([25deacd](https://github.com/cuongtranba/kanna/commit/25deacd4fb9f5aca052dd5721cc0031c6d835957))

## [1.52.0](https://github.com/cuongtranba/kanna/compare/v1.51.0...v1.52.0) (2026-09-10)


### Features

* **oauth-pool:** let each Claude OAuth token carry its own base URL ([#1079](https://github.com/cuongtranba/kanna/issues/1079)) ([2895a86](https://github.com/cuongtranba/kanna/commit/2895a86c21e95ab41a44c4aa439b0f6420eec434))

## [1.51.0](https://github.com/cuongtranba/kanna/compare/v1.50.0...v1.51.0) (2026-09-09)


### Features

* **transcript:** drop the prompt prev/next chevrons ([#1075](https://github.com/cuongtranba/kanna/issues/1075)) ([7683505](https://github.com/cuongtranba/kanna/commit/768350564040b83706f0dceba9f6efb33975c44e))

## [1.50.0](https://github.com/cuongtranba/kanna/compare/v1.49.1...v1.50.0) (2026-09-09)


### Features

* **background-tasks:** beat the header glyph like a heartbeat ([#1072](https://github.com/cuongtranba/kanna/issues/1072)) ([7a09a2e](https://github.com/cuongtranba/kanna/commit/7a09a2e8d98fe9850e603b848262c55d705da191))

## [1.49.1](https://github.com/cuongtranba/kanna/compare/v1.49.0...v1.49.1) (2026-09-09)


### Reverts

* "feat(background-tasks): show the command, and harvest a task the turn left running ([#1068](https://github.com/cuongtranba/kanna/issues/1068))" ([#1070](https://github.com/cuongtranba/kanna/issues/1070)) ([f27bc60](https://github.com/cuongtranba/kanna/commit/f27bc60d85e7cd03c6d66867555feef2a5427438))

## [1.49.0](https://github.com/cuongtranba/kanna/compare/v1.48.0...v1.49.0) (2026-09-08)


### Features

* **background-tasks:** show the command, and harvest a task the turn left running ([#1068](https://github.com/cuongtranba/kanna/issues/1068)) ([52c1af8](https://github.com/cuongtranba/kanna/commit/52c1af8edbae494708d6525d1f973fb12da388be))
* **transcript:** user prompt visual anchor and prev/next navigation ([#1065](https://github.com/cuongtranba/kanna/issues/1065)) ([0933bbb](https://github.com/cuongtranba/kanna/commit/0933bbb7379ec2e26e40892112824a73e46e1172)), closes [#1064](https://github.com/cuongtranba/kanna/issues/1064)

## [1.48.0](https://github.com/cuongtranba/kanna/compare/v1.47.0...v1.48.0) (2026-09-05)


### Features

* **image-view:** render the viewed image inline when the row is expanded ([#1052](https://github.com/cuongtranba/kanna/issues/1052)) ([6b4c879](https://github.com/cuongtranba/kanna/commit/6b4c879ae032cfe93c38a185c6b694e4eccf2907))
* **motion:** finish §07's finger-tracked drawer and §01's title carry ([#1058](https://github.com/cuongtranba/kanna/issues/1058)) ([779858d](https://github.com/cuongtranba/kanna/commit/779858dc6202e4ab2db129284c989d4c4f6b6e5a))
* **skills:** run a local /skill on any provider, not just the claude CLI ([#1054](https://github.com/cuongtranba/kanna/issues/1054)) ([f491f0c](https://github.com/cuongtranba/kanna/commit/f491f0c085d6eba4d680b111a66919f1ce7bfe3b))


### Bug Fixes

* **client:** stop a second consumer from wiping a chat's scrollback cursor ([#1053](https://github.com/cuongtranba/kanna/issues/1053)) ([67da508](https://github.com/cuongtranba/kanna/commit/67da5086d031dca4681cb6e436211ae77c03cb43))
* **messages:** strengthen user prompt hierarchy ([#1050](https://github.com/cuongtranba/kanna/issues/1050)) ([642bafd](https://github.com/cuongtranba/kanna/commit/642bafdef43457dcbeeb201811c17f1a2c2ea032))

## [1.47.0](https://github.com/cuongtranba/kanna/compare/v1.46.0...v1.47.0) (2026-09-04)


### Features

* **plugins:** close the last three gaps — slash commands, e2e, and C3 ([#1044](https://github.com/cuongtranba/kanna/issues/1044)) ([e05a8ce](https://github.com/cuongtranba/kanna/commit/e05a8ce5b843aad9d3e6d716f1c4f9cbef48c027))
* **plugins:** P11 — an install survives a restart ([#1040](https://github.com/cuongtranba/kanna/issues/1040)) ([bf613b7](https://github.com/cuongtranba/kanna/commit/bf613b78da2943aa432eb7494cfb826ee24c52b0))
* **stacks:** multi-project stacks — per-project instructions, peer-root rules, and card dependencies ([#1033](https://github.com/cuongtranba/kanna/issues/1033)) ([0d1d40d](https://github.com/cuongtranba/kanna/commit/0d1d40d9070a5b7843aa44f8a8f4855843614f2f))


### Bug Fixes

* **a11y:** raw semantic tokens are backgrounds, never ink ([#1034](https://github.com/cuongtranba/kanna/issues/1034)) ([0a29149](https://github.com/cuongtranba/kanna/commit/0a29149c0668038f9fddc8a2d2493f3c908f517f))
* **design:** act on the finish review — navbar overlap, pulsing dot, dead primitives ([#1037](https://github.com/cuongtranba/kanna/issues/1037)) ([fe4f1c7](https://github.com/cuongtranba/kanna/commit/fe4f1c72db697b88696d951c5e472f7ac3c65072))
* **design:** the boundary rule is drawn at a device pixel, and the gloss leaves the measure ([#1038](https://github.com/cuongtranba/kanna/issues/1038)) ([0b32649](https://github.com/cuongtranba/kanna/commit/0b3264938f1807d992cde8bc247ac57cc77d0929))
* **packages:** locate skills by path and offer a re-pin for pinned skills ([#1043](https://github.com/cuongtranba/kanna/issues/1043)) ([1ae06c0](https://github.com/cuongtranba/kanna/commit/1ae06c0969714fae5e230a5e0ef82585be898f96))

## [1.46.0](https://github.com/cuongtranba/kanna/compare/v1.45.0...v1.46.0) (2026-09-03)


### Features

* **cron:** edit an armed cron job from the cron view ([#1021](https://github.com/cuongtranba/kanna/issues/1021)) ([a57bd7d](https://github.com/cuongtranba/kanna/commit/a57bd7d12da07b8006ab2b1a1c7a184958d54130))
* **design:** sidebar sections get a running head that states a fact ([#1030](https://github.com/cuongtranba/kanna/issues/1030)) ([56f96cf](https://github.com/cuongtranba/kanna/commit/56f96cf2629ab9c488b28af5394baaac22519b77))
* **design:** the cron run pill becomes a mark, and the contrast catalog follows it ([#1028](https://github.com/cuongtranba/kanna/issues/1028)) ([4191087](https://github.com/cuongtranba/kanna/commit/4191087f77fc572be67a06576c3e7de4e7926ba5))
* **design:** the session badge is drawn, not four Unicode characters ([#1027](https://github.com/cuongtranba/kanna/issues/1027)) ([f692c73](https://github.com/cuongtranba/kanna/commit/f692c730d8c8871881aeeba0021623dc40c8b22c))
* **design:** the user prompt is a plate on the rail, not a bubble ([#1023](https://github.com/cuongtranba/kanna/issues/1023)) ([79cd13d](https://github.com/cuongtranba/kanna/commit/79cd13db26e74faf70f4a85827eb09ef49e4ed71))


### Bug Fixes

* **composer:** keyboard navigation of the / and @ pickers ([#1026](https://github.com/cuongtranba/kanna/issues/1026)) ([2974641](https://github.com/cuongtranba/kanna/commit/2974641ae8cdbe15e2d714edaa19d4dc6ff338a8)), closes [#1019](https://github.com/cuongtranba/kanna/issues/1019)
* **deps:** zod v4 type compatibility fixes ([#1031](https://github.com/cuongtranba/kanna/issues/1031)) ([8045ea2](https://github.com/cuongtranba/kanna/commit/8045ea2280dafafba4c561f38de3e044a6b92e79))
* **models:** a custom model override must not strip the built-in's 1M window ([#1032](https://github.com/cuongtranba/kanna/issues/1032)) ([6fc297f](https://github.com/cuongtranba/kanna/commit/6fc297f83f17580cac07b6521767d0f13d85b0ab))

## [1.45.0](https://github.com/cuongtranba/kanna/compare/v1.44.1...v1.45.0) (2026-09-03)


### Features

* **design:** plates instead of cards, and state as mark rather than hue ([#1012](https://github.com/cuongtranba/kanna/issues/1012)) ([eda7e7e](https://github.com/cuongtranba/kanna/commit/eda7e7e6b9e954cc06e378b21961649a816bcf2c))
* **plugins:** Paseo-parity plugin system — P0–P9 modules (WIP, P10 outstanding) ([#1009](https://github.com/cuongtranba/kanna/issues/1009)) ([6304bfb](https://github.com/cuongtranba/kanna/commit/6304bfb655d02148d5eab504d4c4caeaaa2f59e7))
* **sidebar:** add bulk chat selection and delete ([#1016](https://github.com/cuongtranba/kanna/issues/1016)) ([f7129b2](https://github.com/cuongtranba/kanna/commit/f7129b2a80422c0a4ad13866fe1f39b8e2fa1bc3))
* **subagents:** add OpenRouter provider and model selection ([#1006](https://github.com/cuongtranba/kanna/issues/1006)) ([608b5a5](https://github.com/cuongtranba/kanna/commit/608b5a5842592c3eb0b630b26aea5020f4781530))


### Bug Fixes

* **design:** the running turn gets its own tick in the session sigil ([#1015](https://github.com/cuongtranba/kanna/issues/1015)) ([d0db053](https://github.com/cuongtranba/kanna/commit/d0db053df2145702422b32576a89e17e278ebe30))
* **loop:** add per-chunk git commit and end-of-loop summary to worker prompt ([#1017](https://github.com/cuongtranba/kanna/issues/1017)) ([477d0f3](https://github.com/cuongtranba/kanna/commit/477d0f3a16c034215c120a72bf57ef7c96c0dca5))
* **packages:** honour checkEnabled master switch in start() and checkUpdates() ([#1000](https://github.com/cuongtranba/kanna/issues/1000)) ([e45a747](https://github.com/cuongtranba/kanna/commit/e45a747fbe601c5f8d3c6da090b73cf25426713e)), closes [#999](https://github.com/cuongtranba/kanna/issues/999)
* **transcript:** lower estimatedItemSize from 96 to 48 to prevent over-scroll on long chats ([#1018](https://github.com/cuongtranba/kanna/issues/1018)) ([2de1dd6](https://github.com/cuongtranba/kanna/commit/2de1dd6fcf2889ec5258e792afe5fdd62c999c90)), closes [#1014](https://github.com/cuongtranba/kanna/issues/1014)
* **transcript:** suppress MVCP scrollBy during touch gestures on mobile ([#1002](https://github.com/cuongtranba/kanna/issues/1002)) ([8b0ee05](https://github.com/cuongtranba/kanna/commit/8b0ee054e98e241d29d6f9912b5190fe30013ec5))

## [1.44.1](https://github.com/cuongtranba/kanna/compare/v1.44.0...v1.44.1) (2026-09-03)


### Bug Fixes

* **client:** resolve react-use-websocket's default export across CJS interops ([#997](https://github.com/cuongtranba/kanna/issues/997)) ([72988d3](https://github.com/cuongtranba/kanna/commit/72988d37c9882d6317a6a71b710fca64929afbbb))

## [1.44.0](https://github.com/cuongtranba/kanna/compare/v1.43.12...v1.44.0) (2026-09-02)


### Features

* **packages:** add OTel spans and metrics for update checks and applies ([#962](https://github.com/cuongtranba/kanna/issues/962)) ([#991](https://github.com/cuongtranba/kanna/issues/991)) ([c80538a](https://github.com/cuongtranba/kanna/commit/c80538a665ebee3e0d4fc2c03ada50f06732c66a))
* **packages:** apply updates for skills and both plugin ecosystems ([#956](https://github.com/cuongtranba/kanna/issues/956)) ([#989](https://github.com/cuongtranba/kanna/issues/989)) ([0c0f2b4](https://github.com/cuongtranba/kanna/commit/0c0f2b44fa38d5bb40f80ea93cb8ae88212dacce))
* **packages:** detect outdated Claude Code plugins ([#953](https://github.com/cuongtranba/kanna/issues/953)) ([#985](https://github.com/cuongtranba/kanna/issues/985)) ([c5a8ed3](https://github.com/cuongtranba/kanna/commit/c5a8ed30e1037e46697ea5c8bef6ce7b1eded269))
* **packages:** detect outdated Codex plugins ([#954](https://github.com/cuongtranba/kanna/issues/954)) ([#987](https://github.com/cuongtranba/kanna/issues/987)) ([cb831b7](https://github.com/cuongtranba/kanna/commit/cb831b7830ee4785416e726293b936ef0e389887))
* **packages:** detect outdated skills via GitHub Trees API ([#952](https://github.com/cuongtranba/kanna/issues/952)) ([#984](https://github.com/cuongtranba/kanna/issues/984)) ([ddf84c5](https://github.com/cuongtranba/kanna/commit/ddf84c5111aa9faa56f7d0aac90416bf00749d4c))
* **packages:** opt-in unattended auto-apply with safety rails ([#993](https://github.com/cuongtranba/kanna/issues/993)) ([b6716a8](https://github.com/cuongtranba/kanna/commit/b6716a8bde70b4432b0dad54d50420889795a4b2))
* **packages:** PackageUpdateManager — timer, projection, WS push ([#988](https://github.com/cuongtranba/kanna/issues/988)) ([e83d301](https://github.com/cuongtranba/kanna/commit/e83d301c0eb91ad0f1a48acb9a6fdaa84ac1f561))
* **packages:** typed inventory snapshot over skills, Claude Code plugins, and Codex plugins ([#951](https://github.com/cuongtranba/kanna/issues/951)) ([#983](https://github.com/cuongtranba/kanna/issues/983)) ([ec4ecdc](https://github.com/cuongtranba/kanna/commit/ec4ecdc44329e0113f4fee0a8ebf963f8343e099))
* **settings:** add packageUpdates settings block ([#986](https://github.com/cuongtranba/kanna/issues/986)) ([bbe2b93](https://github.com/cuongtranba/kanna/commit/bbe2b931d2fc9a4e284ea80cd45c8240c4e726ca)), closes [#957](https://github.com/cuongtranba/kanna/issues/957)
* **settings:** add Plugins section for Claude Code and Codex plugins ([#992](https://github.com/cuongtranba/kanna/issues/992)) ([4d8b1ee](https://github.com/cuongtranba/kanna/commit/4d8b1eeeab6caddbd3f7f6658d063195e8431dd3))
* **settings:** show update state and one-click Update in Skills section ([#990](https://github.com/cuongtranba/kanna/issues/990)) ([eb4350e](https://github.com/cuongtranba/kanna/commit/eb4350ee84e47d9c0aa19fe92dce89dfb2b91432))


### Bug Fixes

* **auto-continue:** cap loop_run_outcome events per arm window ([#994](https://github.com/cuongtranba/kanna/issues/994)) ([58e0fa5](https://github.com/cuongtranba/kanna/commit/58e0fa5a9dee46ac98e41b244cede94514688230)), closes [#948](https://github.com/cuongtranba/kanna/issues/948)
* **skills:** add codex to default agent targets and validate aliases ([#981](https://github.com/cuongtranba/kanna/issues/981)) ([8b7f628](https://github.com/cuongtranba/kanna/commit/8b7f6284ad7b5c6fb9634badd2642bce4bb18a18)), closes [#950](https://github.com/cuongtranba/kanna/issues/950)

## [1.43.12](https://github.com/cuongtranba/kanna/compare/v1.43.11...v1.43.12) (2026-08-30)


### Bug Fixes

* **loop:** make disarming a loop visible and undoable ([#944](https://github.com/cuongtranba/kanna/issues/944)) ([6a64d25](https://github.com/cuongtranba/kanna/commit/6a64d25e81ff05e9b44af73c2ad8b4f8151b9805))
* **loop:** re-arm an armed loop's wake when its orchestrator turn fails ([#942](https://github.com/cuongtranba/kanna/issues/942)) ([53d30d7](https://github.com/cuongtranba/kanna/commit/53d30d786aaddabc6dd48b3c81f199ed88403c64))

## [1.43.11](https://github.com/cuongtranba/kanna/compare/v1.43.10...v1.43.11) (2026-08-28)


### Bug Fixes

* **client:** stop chat snapshots from rewinding scrollback to the bottom ([#938](https://github.com/cuongtranba/kanna/issues/938)) ([deb340f](https://github.com/cuongtranba/kanna/commit/deb340f0bf0774be5711de80462763247245ac23))

## [1.43.10](https://github.com/cuongtranba/kanna/compare/v1.43.9...v1.43.10) (2026-08-27)


### Performance Improvements

* **event-store:** cap seenMessageIdsByChatId at 2000 entries per chat ([#935](https://github.com/cuongtranba/kanna/issues/935)) ([e671288](https://github.com/cuongtranba/kanna/commit/e6712883413044730140d18adda748f5e64f6ccb)), closes [#934](https://github.com/cuongtranba/kanna/issues/934)

## [1.43.9](https://github.com/cuongtranba/kanna/compare/v1.43.8...v1.43.9) (2026-08-26)


### Performance Improvements

* **event-store:** seed seenMessageIds from tail to avoid 524 MB RSS spike ([#932](https://github.com/cuongtranba/kanna/issues/932)) ([ad80559](https://github.com/cuongtranba/kanna/commit/ad805591325cb63498a22cd9fe66cf4ab2043826))

## [1.43.8](https://github.com/cuongtranba/kanna/compare/v1.43.7...v1.43.8) (2026-08-26)


### Bug Fixes

* **mcp:** introduce ok/fail helpers, hide expose_port when gateway absent ([#897](https://github.com/cuongtranba/kanna/issues/897)) ([#924](https://github.com/cuongtranba/kanna/issues/924)) ([0fe0462](https://github.com/cuongtranba/kanna/commit/0fe0462bd9ac3a841efcc09473a4570f6a5571aa))

## [1.43.7](https://github.com/cuongtranba/kanna/compare/v1.43.6...v1.43.7) (2026-08-26)


### Bug Fixes

* **codex:** reconcile protocol with codex-cli 0.147.0 — move developerInstructions to thread/start, remove collaborationMode from turn/start ([#920](https://github.com/cuongtranba/kanna/issues/920)) ([20b7770](https://github.com/cuongtranba/kanna/commit/20b7770bda4d63e548252801c8eb61dfffb31342)), closes [#916](https://github.com/cuongtranba/kanna/issues/916)

## [1.43.6](https://github.com/cuongtranba/kanna/compare/v1.43.5...v1.43.6) (2026-08-26)


### Bug Fixes

* **architecture:** count every spelling of a deps bundle, not just `interface` ([#917](https://github.com/cuongtranba/kanna/issues/917)) ([1438934](https://github.com/cuongtranba/kanna/commit/14389347ec7cb47979850494fd15f246079df534))

## [1.43.5](https://github.com/cuongtranba/kanna/compare/v1.43.4...v1.43.5) (2026-08-26)


### Bug Fixes

* **subagent:** forward maxTurns on PTY subagent path; remove SpawnStore dead code ([#909](https://github.com/cuongtranba/kanna/issues/909)) ([bd6bee2](https://github.com/cuongtranba/kanna/commit/bd6bee24bcd457fbde22c770d08a5fb7b0cf0610)), closes [#891](https://github.com/cuongtranba/kanna/issues/891)

## [1.43.4](https://github.com/cuongtranba/kanna/compare/v1.43.3...v1.43.4) (2026-08-26)


### Bug Fixes

* **import:** count and log exec-snippet regex misses per session ([#905](https://github.com/cuongtranba/kanna/issues/905)) ([f4ccb43](https://github.com/cuongtranba/kanna/commit/f4ccb43275f8b2083b69e89ecbbcbc97a04521e3)), closes [#880](https://github.com/cuongtranba/kanna/issues/880)

## [1.43.3](https://github.com/cuongtranba/kanna/compare/v1.43.2...v1.43.3) (2026-08-26)


### Bug Fixes

* **import:** warn on EACCES when scanning Codex sessions, not silently drop subtrees ([#903](https://github.com/cuongtranba/kanna/issues/903)) ([0890072](https://github.com/cuongtranba/kanna/commit/0890072caeeca14f52b13f1deceac1e256769b86)), closes [#879](https://github.com/cuongtranba/kanna/issues/879)

## [1.43.2](https://github.com/cuongtranba/kanna/compare/v1.43.1...v1.43.2) (2026-08-26)


### Bug Fixes

* **import:** map collab-agent function_call names onto CollabAgentToolCallItem ([#887](https://github.com/cuongtranba/kanna/issues/887)) ([cd4176c](https://github.com/cuongtranba/kanna/commit/cd4176cd121e69eb4d058a4ce49d107b96a5d019)), closes [#878](https://github.com/cuongtranba/kanna/issues/878)

## [1.43.1](https://github.com/cuongtranba/kanna/compare/v1.43.0...v1.43.1) (2026-08-26)


### Bug Fixes

* **import:** skip synthetic Claude CLI openers during title derivation ([#884](https://github.com/cuongtranba/kanna/issues/884)) ([e1dd0ba](https://github.com/cuongtranba/kanna/commit/e1dd0ba402b83d0bcc227f95eaa8067a96ee98a2)), closes [#877](https://github.com/cuongtranba/kanna/issues/877)

## [1.43.0](https://github.com/cuongtranba/kanna/compare/v1.42.0...v1.43.0) (2026-08-26)


### Features

* **effort-picker:** replace supportsEffort booleans with supportedEfforts list ([#882](https://github.com/cuongtranba/kanna/issues/882)) ([cc30461](https://github.com/cuongtranba/kanna/commit/cc30461c026d24c455d885ff1c94e03c937754fa))

## [1.42.0](https://github.com/cuongtranba/kanna/compare/v1.41.7...v1.42.0) (2026-08-25)


### Features

* **observability:** export per-turn and per-subagent token spend ([#874](https://github.com/cuongtranba/kanna/issues/874)) ([8bea0e4](https://github.com/cuongtranba/kanna/commit/8bea0e4991d825dc945c6c4861c69df326503f40))

## [1.41.7](https://github.com/cuongtranba/kanna/compare/v1.41.6...v1.41.7) (2026-08-25)


### Bug Fixes

* **ui:** close ui ux audit findings ([#872](https://github.com/cuongtranba/kanna/issues/872)) ([aad1ade](https://github.com/cuongtranba/kanna/commit/aad1ade679ca62838186d8256eaeb03d51f541ac))

## [1.41.6](https://github.com/cuongtranba/kanna/compare/v1.41.5...v1.41.6) (2026-08-22)


### Bug Fixes

* **event-store:** free per-chat private caches on chat deletion ([#868](https://github.com/cuongtranba/kanna/issues/868)) ([e8e0400](https://github.com/cuongtranba/kanna/commit/e8e0400fc562df7b4b113bfc7c7a77eede2d1d82)), closes [#863](https://github.com/cuongtranba/kanna/issues/863)

## [1.41.5](https://github.com/cuongtranba/kanna/compare/v1.41.4...v1.41.5) (2026-08-22)


### Bug Fixes

* **alerting:** scope a perf ticket to the condition, not the release ([#864](https://github.com/cuongtranba/kanna/issues/864)) ([b8003d9](https://github.com/cuongtranba/kanna/commit/b8003d920c4e2e13708109de369f57ddcaa3acf2))

## [1.41.4](https://github.com/cuongtranba/kanna/compare/v1.41.3...v1.41.4) (2026-08-22)


### Performance Improvements

* **transcript:** prevent repeated full-load spikes for oversized transcripts and trim dead loop events ([#865](https://github.com/cuongtranba/kanna/issues/865)) ([6d96f33](https://github.com/cuongtranba/kanna/commit/6d96f3332f8279f4659370f5c331238d3c0282b8)), closes [#863](https://github.com/cuongtranba/kanna/issues/863)

## [1.41.3](https://github.com/cuongtranba/kanna/compare/v1.41.2...v1.41.3) (2026-08-22)


### Bug Fixes

* **cancel:** orphaned SDK stream no longer re-arms selfWakeActive after Stop ([#861](https://github.com/cuongtranba/kanna/issues/861)) ([22bbf5c](https://github.com/cuongtranba/kanna/commit/22bbf5cb586cb404eaf0b4b044b0598ae5f00c1a)), closes [#860](https://github.com/cuongtranba/kanna/issues/860)

## [1.41.2](https://github.com/cuongtranba/kanna/compare/v1.41.1...v1.41.2) (2026-08-22)


### Performance Improvements

* **transcript-cache:** remove size&gt;1 evict guard pinning oversized transcripts ([ceee741](https://github.com/cuongtranba/kanna/commit/ceee741b4a96b05e52b02097bfae085043a17b88)), closes [#855](https://github.com/cuongtranba/kanna/issues/855)

## [1.41.1](https://github.com/cuongtranba/kanna/compare/v1.41.0...v1.41.1) (2026-08-22)


### Bug Fixes

* **ui:** silent icon overlaps live status text in sidebar and navbar ([#856](https://github.com/cuongtranba/kanna/issues/856)) ([d3cfc00](https://github.com/cuongtranba/kanna/commit/d3cfc005e64ba0cb5e203b231452112e0c19496b)), closes [#854](https://github.com/cuongtranba/kanna/issues/854)

## [1.41.0](https://github.com/cuongtranba/kanna/compare/v1.40.7...v1.41.0) (2026-08-22)


### Features

* **push:** per-chat silent toggle for push notifications ([#852](https://github.com/cuongtranba/kanna/issues/852)) ([3657b58](https://github.com/cuongtranba/kanna/commit/3657b581c1983baafd6c842b9bf06e9cb8300ee6)), closes [#851](https://github.com/cuongtranba/kanna/issues/851)

## [1.40.7](https://github.com/cuongtranba/kanna/compare/v1.40.6...v1.40.7) (2026-08-22)


### Performance Improvements

* fix TranscriptCache evict guard and full-transcript scope primer ([#848](https://github.com/cuongtranba/kanna/issues/848)) ([84d9980](https://github.com/cuongtranba/kanna/commit/84d9980ef074b4190df05202ebfdad11362c0a82)), closes [#844](https://github.com/cuongtranba/kanna/issues/844)

## [1.40.6](https://github.com/cuongtranba/kanna/compare/v1.40.5...v1.40.6) (2026-08-22)


### Bug Fixes

* **alerting:** reopen a perf ticket instead of filing one per alert flap ([#847](https://github.com/cuongtranba/kanna/issues/847)) ([2d0e102](https://github.com/cuongtranba/kanna/commit/2d0e10202e096c69c728915a4244bd8c83463dc6))


### Performance Improvements

* use getRecentRawEntries for history primer to avoid full transcript load per loop iteration ([#845](https://github.com/cuongtranba/kanna/issues/845)) ([64dabcd](https://github.com/cuongtranba/kanna/commit/64dabcdaa0779af07c19df39eee8399d465210b3)), closes [#843](https://github.com/cuongtranba/kanna/issues/843)

## [1.40.5](https://github.com/cuongtranba/kanna/compare/v1.40.4...v1.40.5) (2026-08-22)


### Performance Improvements

* cut RSS on auto-continue turns and subagent spawns ([#841](https://github.com/cuongtranba/kanna/issues/841)) ([ddf255c](https://github.com/cuongtranba/kanna/commit/ddf255c96c491cdd06def04f5eca8ec6b4bafe7c))

## [1.40.4](https://github.com/cuongtranba/kanna/compare/v1.40.3...v1.40.4) (2026-08-22)


### Performance Improvements

* **subagent:** cap entries[] per run at MAX_SUBAGENT_ENTRIES_PER_RUN ([#837](https://github.com/cuongtranba/kanna/issues/837)) ([2cad366](https://github.com/cuongtranba/kanna/commit/2cad36645ec4dcc0afed547ea2ddde05ab024287)), closes [#836](https://github.com/cuongtranba/kanna/issues/836)

## [1.40.3](https://github.com/cuongtranba/kanna/compare/v1.40.2...v1.40.3) (2026-08-22)


### Performance Improvements

* **subagent:** cap settled runs per chat at MAX_SUBAGENT_RUNS_PER_CHAT ([#834](https://github.com/cuongtranba/kanna/issues/834)) ([8f92116](https://github.com/cuongtranba/kanna/commit/8f92116103dfa8cc1197e70c5630c7b23e75deca)), closes [#833](https://github.com/cuongtranba/kanna/issues/833)

## [1.40.2](https://github.com/cuongtranba/kanna/compare/v1.40.1...v1.40.2) (2026-08-21)


### Bug Fixes

* **alerting:** update stale KannaMemoryPressure TranscriptCache code hint ([#831](https://github.com/cuongtranba/kanna/issues/831)) ([a3a7d0c](https://github.com/cuongtranba/kanna/commit/a3a7d0ceee3bba147c749867913c130d7e255b1c)), closes [#828](https://github.com/cuongtranba/kanna/issues/828)

## [1.40.1](https://github.com/cuongtranba/kanna/compare/v1.40.0...v1.40.1) (2026-08-21)


### Bug Fixes

* **transcript-cache:** never cache transcripts exceeding the byte budget ([#829](https://github.com/cuongtranba/kanna/issues/829)) ([2023e76](https://github.com/cuongtranba/kanna/commit/2023e766e9bb203f83b02a17a29fb69cff852571)), closes [#827](https://github.com/cuongtranba/kanna/issues/827)

## [1.40.0](https://github.com/cuongtranba/kanna/compare/v1.39.3...v1.40.0) (2026-08-21)


### Features

* **typography:** user-adjustable typography scale in Settings → General ([#825](https://github.com/cuongtranba/kanna/issues/825)) ([67c83d5](https://github.com/cuongtranba/kanna/commit/67c83d512a95459c916e34b4b7301098660b90e4))

## [1.39.3](https://github.com/cuongtranba/kanna/compare/v1.39.2...v1.39.3) (2026-08-21)


### Bug Fixes

* **runner:** suppress self-wake re-entry after Stop with pending background tasks ([#823](https://github.com/cuongtranba/kanna/issues/823)) ([4de21ae](https://github.com/cuongtranba/kanna/commit/4de21ae1c529d0e901e44c3292b8976f3794a6ed))

## [1.39.2](https://github.com/cuongtranba/kanna/compare/v1.39.1...v1.39.2) (2026-08-21)


### Bug Fixes

* **alerting:** correct stale src/server/transcript-cache.ts code hints ([#821](https://github.com/cuongtranba/kanna/issues/821)) ([6d8029d](https://github.com/cuongtranba/kanna/commit/6d8029d1ba1504172ad65c7c00a183cb035d6506)), closes [#818](https://github.com/cuongtranba/kanna/issues/818)

## [1.39.1](https://github.com/cuongtranba/kanna/compare/v1.39.0...v1.39.1) (2026-08-21)


### Bug Fixes

* **runner:** enrich background task entry with outputPath when SDK snapshot arrives first ([#811](https://github.com/cuongtranba/kanna/issues/811)) ([b5471f5](https://github.com/cuongtranba/kanna/commit/b5471f52d4e17af8558c2243ce0b5822efd61e54))
* **runner:** gate background task launch detection on tool_call provenance ([#816](https://github.com/cuongtranba/kanna/issues/816)) ([70ef598](https://github.com/cuongtranba/kanna/commit/70ef5981ffdb023eb828f25d611b48923856dc08)), closes [#814](https://github.com/cuongtranba/kanna/issues/814)

## [1.39.0](https://github.com/cuongtranba/kanna/compare/v1.38.1...v1.39.0) (2026-08-21)


### Features

* **observability:** open a GitHub ticket when the fleet regresses ([#799](https://github.com/cuongtranba/kanna/issues/799)) ([db6b9b8](https://github.com/cuongtranba/kanna/commit/db6b9b87850abffb721eff705296ae46ddbf584c))

## [1.38.1](https://github.com/cuongtranba/kanna/compare/v1.38.0...v1.38.1) (2026-08-21)


### Bug Fixes

* **watch:** fire once after arming to close the arming-window drop ([#801](https://github.com/cuongtranba/kanna/issues/801)) ([0a5e40f](https://github.com/cuongtranba/kanna/commit/0a5e40fa9b49a98f27490f312ad101a2873df8ad)), closes [#800](https://github.com/cuongtranba/kanna/issues/800)

## [1.38.0](https://github.com/cuongtranba/kanna/compare/v1.37.0...v1.38.0) (2026-08-20)


### Features

* **telemetry:** add service.version to OTel resource attributes ([#797](https://github.com/cuongtranba/kanna/issues/797)) ([005930e](https://github.com/cuongtranba/kanna/commit/005930e9d671e44582c931cd4f846847f57f0693)), closes [#796](https://github.com/cuongtranba/kanna/issues/796)

## [1.37.0](https://github.com/cuongtranba/kanna/compare/v1.36.0...v1.37.0) (2026-08-20)


### Features

* **cron:** add /cron update subcommand and update_cron MCP tool ([#794](https://github.com/cuongtranba/kanna/issues/794)) ([b2be044](https://github.com/cuongtranba/kanna/commit/b2be04454565a1c1e1b74c5ed414421ccf8fe5ee))

## [1.36.0](https://github.com/cuongtranba/kanna/compare/v1.35.0...v1.36.0) (2026-08-20)


### Features

* **boards:** card drawer — issue identity, Work section, GitHub read-only fields ([#792](https://github.com/cuongtranba/kanna/issues/792)) ([24544a9](https://github.com/cuongtranba/kanna/commit/24544a9e8b83465a86fc0141c482f1cb897cd020))
* **boards:** cardChatSignal → cardWorkSignal with 10-row precedence table ([#790](https://github.com/cuongtranba/kanna/issues/790)) ([b916e9f](https://github.com/cuongtranba/kanna/commit/b916e9f7968a15603b2742bc513f11874373839d))
* **boards:** connect every repo in a Stack, one repo to one board ([#782](https://github.com/cuongtranba/kanna/issues/782)) ([d5da225](https://github.com/cuongtranba/kanna/commit/d5da225693f9e3975940e8d9d933beb5480ef94d))

## [1.35.0](https://github.com/cuongtranba/kanna/compare/v1.34.0...v1.35.0) (2026-08-20)


### Features

* **background-tasks:** stream task output to the chat UI ([#788](https://github.com/cuongtranba/kanna/issues/788)) ([ea96c66](https://github.com/cuongtranba/kanna/commit/ea96c66bd687a4c6ca15a7fd214cae9da4625313))

## [1.34.0](https://github.com/cuongtranba/kanna/compare/v1.33.0...v1.34.0) (2026-08-20)


### Features

* **boards:** filter bar, move to top, and new-issue marker in the Inbox column ([#765](https://github.com/cuongtranba/kanna/issues/765)) ([#786](https://github.com/cuongtranba/kanna/issues/786)) ([76f6928](https://github.com/cuongtranba/kanna/commit/76f69280b7596560352cf28300d7904f8e5f01b5))

## [1.33.0](https://github.com/cuongtranba/kanna/compare/v1.32.1...v1.33.0) (2026-08-19)


### Features

* **boards:** one board, N sync bindings (getBinding → listBindings) ([#779](https://github.com/cuongtranba/kanna/issues/779)) ([67bd3cd](https://github.com/cuongtranba/kanna/commit/67bd3cdab5819ee8c0abdbba56e34c82b8323b8b)), closes [#758](https://github.com/cuongtranba/kanna/issues/758)


### Bug Fixes

* **cron:** settle every cron run, and stop tearing down sessions in use ([#777](https://github.com/cuongtranba/kanna/issues/777)) ([a8fb278](https://github.com/cuongtranba/kanna/commit/a8fb278624360e834a7c3bcc8abc56f4f2b4aeea))


### Performance Improvements

* **cron:** bound cron run events on the auto-continue log ([#781](https://github.com/cuongtranba/kanna/issues/781)) ([297e578](https://github.com/cuongtranba/kanna/commit/297e578e2f9bbdc73b1dcfde651fed9a50b37498))

## [1.32.1](https://github.com/cuongtranba/kanna/compare/v1.32.0...v1.32.1) (2026-08-19)


### Bug Fixes

* **cron:** give /cron its own scroll container ([#772](https://github.com/cuongtranba/kanna/issues/772)) ([#774](https://github.com/cuongtranba/kanna/issues/774)) ([49e543b](https://github.com/cuongtranba/kanna/commit/49e543b00f1a4c803e905a97afdb6bdf698c0cac))


### Performance Improvements

* **event-store:** read latest context-window usage from the transcript tail ([#775](https://github.com/cuongtranba/kanna/issues/775)) ([f1cd01e](https://github.com/cuongtranba/kanna/commit/f1cd01ee8093854d0dc784f5dc5fb643cc3863ad))

## [1.32.0](https://github.com/cuongtranba/kanna/compare/v1.31.0...v1.32.0) (2026-08-18)


### Features

* **boards:** give ownerKind "stack" a door (routes + sidebar + BoardsPage) ([#771](https://github.com/cuongtranba/kanna/issues/771)) ([6b6d045](https://github.com/cuongtranba/kanna/commit/6b6d045521f065641afc62689dd7d20a13c2fd21))
* **cron:** link spawned chat to originating card via onChatSpawned hook ([#763](https://github.com/cuongtranba/kanna/issues/763)) ([#769](https://github.com/cuongtranba/kanna/issues/769)) ([8f00884](https://github.com/cuongtranba/kanna/commit/8f008842068db1aa9157c72b886b87c24227bbb5))

## [1.31.0](https://github.com/cuongtranba/kanna/compare/v1.30.0...v1.31.0) (2026-08-18)


### Features

* **chat:** add ChatActivity to SidebarChatRow ([#761](https://github.com/cuongtranba/kanna/issues/761)) ([#767](https://github.com/cuongtranba/kanna/issues/767)) ([6cf7ad7](https://github.com/cuongtranba/kanna/commit/6cf7ad7b84ecbb6dac009dff5eb71a7897f23698))

## [1.30.0](https://github.com/cuongtranba/kanna/compare/v1.29.0...v1.30.0) (2026-08-18)


### Features

* **cron:** escalate typed /cron arm to a model review-and-confirm turn ([#744](https://github.com/cuongtranba/kanna/issues/744)) ([#755](https://github.com/cuongtranba/kanna/issues/755)) ([f1243c6](https://github.com/cuongtranba/kanna/commit/f1243c6e124f1b6604fccd25e7147e56239b06d7))

## [1.29.0](https://github.com/cuongtranba/kanna/compare/v1.28.0...v1.29.0) (2026-08-18)


### Features

* **cron:** arm_cron result includes job id and AskUserQuestion review instruction ([#743](https://github.com/cuongtranba/kanna/issues/743)) ([#753](https://github.com/cuongtranba/kanna/issues/753)) ([7e7f4a0](https://github.com/cuongtranba/kanna/commit/7e7f4a0c964dfbbba5be163073bf356503562c36))

## [1.28.0](https://github.com/cuongtranba/kanna/compare/v1.27.0...v1.28.0) (2026-08-18)


### Features

* **cron:** show full config on CronArmedMessage (model, fires, cwd, edit/disarm) ([#751](https://github.com/cuongtranba/kanna/issues/751)) ([e69c872](https://github.com/cuongtranba/kanna/commit/e69c872c6393ce3e89ad0308d5dd5a7aab275517)), closes [#742](https://github.com/cuongtranba/kanna/issues/742)

## [1.27.0](https://github.com/cuongtranba/kanna/compare/v1.26.8...v1.27.0) (2026-08-18)


### Features

* **cron:** extract CronArmSummary as structured review payload ([#741](https://github.com/cuongtranba/kanna/issues/741)) ([#749](https://github.com/cuongtranba/kanna/issues/749)) ([f045919](https://github.com/cuongtranba/kanna/commit/f045919fa97dc56f61ac65421f1fbc0823228222))

## [1.26.8](https://github.com/cuongtranba/kanna/compare/v1.26.7...v1.26.8) (2026-08-18)


### Bug Fixes

* **cron:** show 'running for' only during active runs, derived from firedAt ([#747](https://github.com/cuongtranba/kanna/issues/747)) ([bfe5f62](https://github.com/cuongtranba/kanna/commit/bfe5f627aa7fa56a6f3bb74eacbc9fbc8428217f)), closes [#739](https://github.com/cuongtranba/kanna/issues/739)

## [1.26.7](https://github.com/cuongtranba/kanna/compare/v1.26.6...v1.26.7) (2026-08-18)


### Bug Fixes

* **discovery:** default composer to Codex for Codex-only discovered projects ([#745](https://github.com/cuongtranba/kanna/issues/745)) ([8e2eb67](https://github.com/cuongtranba/kanna/commit/8e2eb6785561e7321708ed6754e662145b9070ba))

## [1.26.6](https://github.com/cuongtranba/kanna/compare/v1.26.5...v1.26.6) (2026-08-18)


### Bug Fixes

* **cron:** paused jobs show Paused indicator instead of Running ([#734](https://github.com/cuongtranba/kanna/issues/734)) ([67a9a4e](https://github.com/cuongtranba/kanna/commit/67a9a4e6d708290bf7617e46c51e1fd16ca82c1d)), closes [#733](https://github.com/cuongtranba/kanna/issues/733)

## [1.26.5](https://github.com/cuongtranba/kanna/compare/v1.26.4...v1.26.5) (2026-08-17)


### Bug Fixes

* **pty:** extend SessionEnd hook grace period before SIGTERM ([#730](https://github.com/cuongtranba/kanna/issues/730)) ([bc09e59](https://github.com/cuongtranba/kanna/commit/bc09e59b301a75084a624eeee1acb9adf7b839d8))

## [1.26.4](https://github.com/cuongtranba/kanna/compare/v1.26.3...v1.26.4) (2026-08-17)


### Bug Fixes

* **composer:** use project's most recent chat provider as hint on new chat creation ([#728](https://github.com/cuongtranba/kanna/issues/728)) ([27831da](https://github.com/cuongtranba/kanna/commit/27831da70c2fbd7b59aa06600e391091ce2f1d14))

## [1.26.3](https://github.com/cuongtranba/kanna/compare/v1.26.2...v1.26.3) (2026-08-17)


### Bug Fixes

* **composer:** guard Korean IME double-submission on macOS ([#726](https://github.com/cuongtranba/kanna/issues/726)) ([4c5e9f6](https://github.com/cuongtranba/kanna/commit/4c5e9f6cf14956d9e50b7b051642377f24e60044))

## [1.26.2](https://github.com/cuongtranba/kanna/compare/v1.26.1...v1.26.2) (2026-08-17)


### Bug Fixes

* **composer:** sync provider when runtime resolves after initial render ([#723](https://github.com/cuongtranba/kanna/issues/723)) ([b900a03](https://github.com/cuongtranba/kanna/commit/b900a03b81ba6c42d33585f5686f56d3ad24c394))
* **terminal:** pass --interactive to fish shell to bypass PTY foreground-pgid detection loop ([#724](https://github.com/cuongtranba/kanna/issues/724)) ([b12e264](https://github.com/cuongtranba/kanna/commit/b12e2646c2c5f409256b3d7a40d721005f792b0d))

## [1.26.1](https://github.com/cuongtranba/kanna/compare/v1.26.0...v1.26.1) (2026-08-17)


### Bug Fixes

* **codex:** pass shell:true on Windows so codex.cmd is resolved during spawn ([#720](https://github.com/cuongtranba/kanna/issues/720)) ([0cba3a3](https://github.com/cuongtranba/kanna/commit/0cba3a3374012618687875207e0929da85a5638e))
* **composer:** submit on Enter when iPad has external keyboard (Universal Control / Magic Keyboard) ([#716](https://github.com/cuongtranba/kanna/issues/716)) ([18f6be0](https://github.com/cuongtranba/kanna/commit/18f6be05b091918f5d5b6388fa136c5a8f7018a6))

## [1.26.0](https://github.com/cuongtranba/kanna/compare/v1.25.0...v1.26.0) (2026-08-17)


### Features

* **cron:** show model, created-at, and elapsed time per cron job ([#713](https://github.com/cuongtranba/kanna/issues/713)) ([a860113](https://github.com/cuongtranba/kanna/commit/a860113b7af1c6cddde81b560b2456229f68b33c))


### Bug Fixes

* **shutdown:** await session closed promises during dispose so SessionEnd hook fires ([#714](https://github.com/cuongtranba/kanna/issues/714)) ([1c5356b](https://github.com/cuongtranba/kanna/commit/1c5356b580218f412f7fe4acf4c0ba00e07d55af)), closes [#71](https://github.com/cuongtranba/kanna/issues/71)

## [1.25.0](https://github.com/cuongtranba/kanna/compare/v1.24.3...v1.25.0) (2026-08-17)


### Features

* **cron:** lock model picker while an unpaused cron job is armed ([#711](https://github.com/cuongtranba/kanna/issues/711)) ([f5e23e7](https://github.com/cuongtranba/kanna/commit/f5e23e77b2e82307201169cbf344964f9e371f48)), closes [#709](https://github.com/cuongtranba/kanna/issues/709)

## [1.24.3](https://github.com/cuongtranba/kanna/compare/v1.24.2...v1.24.3) (2026-08-17)


### Bug Fixes

* **process-utils:** make hasCommand cross-platform for Windows ([#707](https://github.com/cuongtranba/kanna/issues/707)) ([47a4f48](https://github.com/cuongtranba/kanna/commit/47a4f48f1377442f2a59bdbcd77aff3e00e11526))

## [1.24.2](https://github.com/cuongtranba/kanna/compare/v1.24.1...v1.24.2) (2026-08-17)


### Bug Fixes

* **composer:** track composition state via ref to guard Korean IME ghost-syllable edge case ([#705](https://github.com/cuongtranba/kanna/issues/705)) ([ea512a4](https://github.com/cuongtranba/kanna/commit/ea512a4c435f5fd2d75378c667bd39d9e5c1c53f))

## [1.24.1](https://github.com/cuongtranba/kanna/compare/v1.24.0...v1.24.1) (2026-08-17)


### Bug Fixes

* **composer:** guard Enter submit against active IME composition ([#702](https://github.com/cuongtranba/kanna/issues/702)) ([38c3cc1](https://github.com/cuongtranba/kanna/commit/38c3cc1e64b71ba8fd98a67ddfa10e03ca6edc67)), closes [#701](https://github.com/cuongtranba/kanna/issues/701)

## [1.24.0](https://github.com/cuongtranba/kanna/compare/v1.23.0...v1.24.0) (2026-08-17)


### Features

* **ports:** extract PushPort capability interface from DomPort ([#695](https://github.com/cuongtranba/kanna/issues/695)) ([012ef85](https://github.com/cuongtranba/kanna/commit/012ef8511c4d24dc0c615e1ad14bb241b1e8ce89)), closes [#679](https://github.com/cuongtranba/kanna/issues/679)

## [1.23.0](https://github.com/cuongtranba/kanna/compare/v1.22.0...v1.23.0) (2026-08-17)


### Features

* **settings:** extract push/telemetry/auth/uploads/cloudflare-tunnel into concept-owned domain modules ([#693](https://github.com/cuongtranba/kanna/issues/693)) ([ddfbb8a](https://github.com/cuongtranba/kanna/commit/ddfbb8a503bfa12f135345e0bab9453655355c85))

## [1.22.0](https://github.com/cuongtranba/kanna/compare/v1.21.4...v1.22.0) (2026-08-17)


### Features

* **c3:** add eval bindings so c3x lookup resolves all component owners ([#690](https://github.com/cuongtranba/kanna/issues/690)) ([70685d6](https://github.com/cuongtranba/kanna/commit/70685d67c9599d0ee7a7d56b0dd7fa017736a2cb))

## [1.21.4](https://github.com/cuongtranba/kanna/compare/v1.21.3...v1.21.4) (2026-08-17)


### Bug Fixes

* **design:** WCAG AA contrast for semantic tint pairings ([#684](https://github.com/cuongtranba/kanna/issues/684) [#685](https://github.com/cuongtranba/kanna/issues/685)) ([#688](https://github.com/cuongtranba/kanna/issues/688)) ([0d653be](https://github.com/cuongtranba/kanna/commit/0d653befb4ebe8a9039400428e65d35fad3b35a6))

## [1.21.3](https://github.com/cuongtranba/kanna/compare/v1.21.2...v1.21.3) (2026-08-17)


### Bug Fixes

* **cron:** prevent double-settle of queued runs at boot ([#686](https://github.com/cuongtranba/kanna/issues/686)) ([f25a199](https://github.com/cuongtranba/kanna/commit/f25a19969b5b448047684f0a62cab47c6774ecc2)), closes [#673](https://github.com/cuongtranba/kanna/issues/673)

## [1.21.2](https://github.com/cuongtranba/kanna/compare/v1.21.1...v1.21.2) (2026-08-17)


### Bug Fixes

* **cron:** graceful shutdown drains in-flight fires and cron outcomes ([#672](https://github.com/cuongtranba/kanna/issues/672)) ([#682](https://github.com/cuongtranba/kanna/issues/682)) ([72549c7](https://github.com/cuongtranba/kanna/commit/72549c779bb2526b110d4490e9cb05e7d0c3d93c))

## [1.21.1](https://github.com/cuongtranba/kanna/compare/v1.21.0...v1.21.1) (2026-08-17)


### Bug Fixes

* **cron:** let a multiline /cron message reach the self-repair escalation ([#670](https://github.com/cuongtranba/kanna/issues/670)) ([21f63d7](https://github.com/cuongtranba/kanna/commit/21f63d71c097e7ecd4647f47dd9164db40545ccf))

## [1.21.0](https://github.com/cuongtranba/kanna/compare/v1.20.0...v1.21.0) (2026-08-16)


### Features

* **cron:** sub-minute schedules, with skips coalesced into one counted row ([#668](https://github.com/cuongtranba/kanna/issues/668)) ([40576da](https://github.com/cuongtranba/kanna/commit/40576da7e1d0242fba2c70eadd81ab36d7d304c3))

## [1.20.0](https://github.com/cuongtranba/kanna/compare/v1.19.0...v1.20.0) (2026-08-16)


### Features

* **cron:** LLM self-repair for invalid /cron commands ([#665](https://github.com/cuongtranba/kanna/issues/665)) ([36dfcf9](https://github.com/cuongtranba/kanna/commit/36dfcf92c87fa1fe71a6037d159db44b000107fc))

## [1.19.0](https://github.com/cuongtranba/kanna/compare/v1.18.0...v1.19.0) (2026-08-16)


### Features

* **cron:** /cron builtin — scheduled instructions with inline and spawn run modes ([#662](https://github.com/cuongtranba/kanna/issues/662)) ([3671522](https://github.com/cuongtranba/kanna/commit/3671522558ebe85eb6e5e2a1da3f11bab1ac3b33))

## [1.18.0](https://github.com/cuongtranba/kanna/compare/v1.17.0...v1.18.0) (2026-08-14)


### Features

* **observability:** settings-gated telemetry with machine-named service ([#658](https://github.com/cuongtranba/kanna/issues/658)) ([01bb958](https://github.com/cuongtranba/kanna/commit/01bb9582d50c5cc24cc3b4f6225d5bf3a6423f4d))

## [1.17.0](https://github.com/cuongtranba/kanna/compare/v1.16.2...v1.17.0) (2026-08-14)


### Features

* **boards:** ask the agent to advance its own card when the work is done ([#652](https://github.com/cuongtranba/kanna/issues/652)) ([2c44f60](https://github.com/cuongtranba/kanna/commit/2c44f60047fb65bf534a52a7ad689830c633d7e3))
* **observability:** OTel traces + memory forensics, and recover armed-loop wakes at boot ([#657](https://github.com/cuongtranba/kanna/issues/657)) ([a447c6d](https://github.com/cuongtranba/kanna/commit/a447c6d871e5541b1ab8e0b7898858de889ea834))

## [1.16.2](https://github.com/cuongtranba/kanna/compare/v1.16.1...v1.16.2) (2026-08-13)


### Bug Fixes

* **loop:** survive a server restart mid-wake, and bound transcript memory ([#654](https://github.com/cuongtranba/kanna/issues/654)) ([5a5cbb9](https://github.com/cuongtranba/kanna/commit/5a5cbb96af4480945610c1378ba395b122ad9abb))

## [1.16.1](https://github.com/cuongtranba/kanna/compare/v1.16.0...v1.16.1) (2026-08-12)


### Bug Fixes

* **oauth-pool:** drop the 5-chat ceiling on per-token concurrency ([#650](https://github.com/cuongtranba/kanna/issues/650)) ([8c445e0](https://github.com/cuongtranba/kanna/commit/8c445e093856fe5853e64ec6a765335afb2be51d))

## [1.16.0](https://github.com/cuongtranba/kanna/compare/v1.15.0...v1.16.0) (2026-08-12)


### Features

* **boards:** kanban boards — Start work, SQLite store, GitHub sync, agent tools ([#645](https://github.com/cuongtranba/kanna/issues/645)) ([91b9f0a](https://github.com/cuongtranba/kanna/commit/91b9f0add1b280b9bd33d3f62f6ecf11adf9358e))
* **boards:** open a board in the workspace, show its chats, define its cards ([#646](https://github.com/cuongtranba/kanna/issues/646)) ([5bead4e](https://github.com/cuongtranba/kanna/commit/5bead4e25d2a326dd87ea8007efba6cd0acdb38f))
* **chat:** /clear and /compact [instructions] as real Kanna commands ([#649](https://github.com/cuongtranba/kanna/issues/649)) ([a193638](https://github.com/cuongtranba/kanna/commit/a193638eb664ae8b3b1ab222be4857490ed9a551))
* **panes:** close a tab with a middle click ([#648](https://github.com/cuongtranba/kanna/issues/648)) ([965d069](https://github.com/cuongtranba/kanna/commit/965d0696421ea56799f558ca94eeaba41f573971))
* **panes:** make pane resizing reachable — grabbable divider, keyboard nudges, tab width ([#647](https://github.com/cuongtranba/kanna/issues/647)) ([861bba4](https://github.com/cuongtranba/kanna/commit/861bba4c1f0710e931e7b6b0b932588907b165ea))


### Bug Fixes

* **codex:** keep transient turns alive and classify failure reasons ([#643](https://github.com/cuongtranba/kanna/issues/643)) ([a257391](https://github.com/cuongtranba/kanna/commit/a25739122fc0e9bb0fc3708e25791269a9364801))
* **mermaid:** validate the model's diagrams at creation instead of patching spellings ([#641](https://github.com/cuongtranba/kanna/issues/641)) ([6cb1445](https://github.com/cuongtranba/kanna/commit/6cb1445856e99b9c989dd1c40ca5c311853312ce))


### Performance Improvements

* **chat:** bound tab-open cost by bytes, cache the transcript tail, free chat slices ([#644](https://github.com/cuongtranba/kanna/issues/644)) ([b583c03](https://github.com/cuongtranba/kanna/commit/b583c0393e25724513d6a651ee101285c6436bde))

## [1.15.0](https://github.com/cuongtranba/kanna/compare/v1.14.1...v1.15.0) (2026-08-09)


### Features

* **client:** mirror the sidebar's chat status indicators onto pane tabs ([#639](https://github.com/cuongtranba/kanna/issues/639)) ([2322fa8](https://github.com/cuongtranba/kanna/commit/2322fa8b7b4100377c1251ed2ac775bf22d6e90b))


### Bug Fixes

* **client:** render mermaid diagrams a model spelled `-.x` instead of `-.-x` ([#637](https://github.com/cuongtranba/kanna/issues/637)) ([87fb17a](https://github.com/cuongtranba/kanna/commit/87fb17a8eaa5744bdd4753251ff5acb440c7c0cf))
* **test:** isolate paths-route data dir from the real ~/.kanna store ([#640](https://github.com/cuongtranba/kanna/issues/640)) ([7c08cbe](https://github.com/cuongtranba/kanna/commit/7c08cbe3017f6fd74c379560a7dd63b3e56ff034))

## [1.14.1](https://github.com/cuongtranba/kanna/compare/v1.14.0...v1.14.1) (2026-08-08)


### Bug Fixes

* **ci:** drop stray .claude/worktrees gitlinks, bump checkout/setup-node ([#635](https://github.com/cuongtranba/kanna/issues/635)) ([5f66be3](https://github.com/cuongtranba/kanna/commit/5f66be3c93372df3f1287b95ffe8d16c8281a209))

## [1.14.0](https://github.com/cuongtranba/kanna/compare/v1.13.0...v1.14.0) (2026-08-08)


### Features

* **client:** one shared pane workspace, not one per project ([#632](https://github.com/cuongtranba/kanna/issues/632)) ([91d7a0b](https://github.com/cuongtranba/kanna/commit/91d7a0b082a4dd1c204fc3568451300a1cc3fbda))


### Bug Fixes

* **agent:** trust the SDK background-task level signal, stop waking healthy tasks ([#634](https://github.com/cuongtranba/kanna/issues/634)) ([51dce6a](https://github.com/cuongtranba/kanna/commit/51dce6a69e99de0540f9d7a5323119e1f4b60662))

## [1.13.0](https://github.com/cuongtranba/kanna/compare/v1.12.0...v1.13.0) (2026-08-07)


### Features

* **loop:** list every loop step in the Progress panel, sourced from the tracking file ([#627](https://github.com/cuongtranba/kanna/issues/627)) ([fb59dff](https://github.com/cuongtranba/kanna/commit/fb59dffc3e3ed9257902f472bc90f8dfe167c1ed))
* **loop:** terminal whole-plan check + arm-time oracle audit ([#629](https://github.com/cuongtranba/kanna/issues/629)) ([6f1d83d](https://github.com/cuongtranba/kanna/commit/6f1d83d1aea995f19fe39b0e779604ca3a5fa54a))
* **panes:** scroll the tab strip on a phone, smoothly ([#630](https://github.com/cuongtranba/kanna/issues/630)) ([a58c3ef](https://github.com/cuongtranba/kanna/commit/a58c3ef47300a37c65301d7c35132e7d0fc21112))


### Bug Fixes

* **agent:** park pending tools in per-chat slots, kill ghost turns for good ([#631](https://github.com/cuongtranba/kanna/issues/631)) ([0ccfd51](https://github.com/cuongtranba/kanna/commit/0ccfd511c7047148dc4ec68e10d04c7c9f684d66))

## [1.12.0](https://github.com/cuongtranba/kanna/compare/v1.11.0...v1.12.0) (2026-08-06)


### Features

* **client:** session tabs — N open chats give N tabs, side by side ([#626](https://github.com/cuongtranba/kanna/issues/626)) ([3bad30e](https://github.com/cuongtranba/kanna/commit/3bad30e6787b550435d801b817b2ee5617960f5c))


### Bug Fixes

* **loop:** label Progress rows with the chunk being worked ([#622](https://github.com/cuongtranba/kanna/issues/622)) ([796c110](https://github.com/cuongtranba/kanna/commit/796c110171845c908a08b0639378dc52ff0336cf))
* **mermaid:** make a diagram parse error diagnosable ([#621](https://github.com/cuongtranba/kanna/issues/621)) ([63d44ca](https://github.com/cuongtranba/kanna/commit/63d44ca7325029c172b3431b34d06d721aa31e89))
* **pane-layout:** two findings from the pane-tree QA run ([#619](https://github.com/cuongtranba/kanna/issues/619)) ([5087153](https://github.com/cuongtranba/kanna/commit/5087153a36490907a63fc5bae7fffd423f62f09c))
* **shell:** put the sidebar header and the pane tab strip on one band ([#623](https://github.com/cuongtranba/kanna/issues/623)) ([e3b4ba1](https://github.com/cuongtranba/kanna/commit/e3b4ba102a9291ac116b4253cdf3ac20a488134c))

## [1.11.0](https://github.com/cuongtranba/kanna/compare/v1.10.0...v1.11.0) (2026-08-05)


### Features

* **client:** finish the pane tree — retention, phone view, keyboard, drag-and-drop ([#618](https://github.com/cuongtranba/kanna/issues/618)) ([fdf25a9](https://github.com/cuongtranba/kanna/commit/fdf25a9bd631341fcfe736703344fc2dfd5e1283))
* **client:** port paseo layout/IA foundations — breakpoints, sidebar clamp, transcript rhythm ([#614](https://github.com/cuongtranba/kanna/issues/614)) ([490d6b4](https://github.com/cuongtranba/kanna/commit/490d6b463c2abe55902d4c87419fa67b53e4af99))
* **client:** replace the chat route's fixed layout with a user-editable pane tree ([#616](https://github.com/cuongtranba/kanna/issues/616)) ([e71c5e7](https://github.com/cuongtranba/kanna/commit/e71c5e7279fed8d8f88db51732c2b37a2b3012c5))


### Bug Fixes

* a parked AskUserQuestion can no longer wedge a chat ([#613](https://github.com/cuongtranba/kanna/issues/613)) ([3afca2f](https://github.com/cuongtranba/kanna/commit/3afca2fc346cdbd035bcfcb7e10ba74fbb1a9e9f))
* **agent:** stop a turn on the first click, including mid-boot ([#611](https://github.com/cuongtranba/kanna/issues/611)) ([5f18484](https://github.com/cuongtranba/kanna/commit/5f18484954f06859d3d4799f43896bbd53f07f80))
* **loop:** gate GOAL MET on the plan, refuse bad setups at arm time ([#617](https://github.com/cuongtranba/kanna/issues/617)) ([63d4d0e](https://github.com/cuongtranba/kanna/commit/63d4d0e1b8b67f9f2906f64e6b6ed17edbca7b97))
* **subagent:** match the claude spawn gate to the main chat ([#615](https://github.com/cuongtranba/kanna/issues/615)) ([a03e24f](https://github.com/cuongtranba/kanna/commit/a03e24f6ef63b73566ea229e62a333719e58b95e))

## [1.10.0](https://github.com/cuongtranba/kanna/compare/v1.9.1...v1.10.0) (2026-08-04)


### Features

* **slash-picker:** serve the command catalog per project, not per chat ([#609](https://github.com/cuongtranba/kanna/issues/609)) ([80dd7b7](https://github.com/cuongtranba/kanna/commit/80dd7b77c408012eae027be2117e9fa226a4a430))

## [1.9.1](https://github.com/cuongtranba/kanna/compare/v1.9.0...v1.9.1) (2026-08-03)


### Bug Fixes

* **server:** 404 missing assets instead of serving the SPA shell ([#607](https://github.com/cuongtranba/kanna/issues/607)) ([b2ba0d7](https://github.com/cuongtranba/kanna/commit/b2ba0d784a6b5c652c384432ba41fe5753da5e94))

## [1.9.0](https://github.com/cuongtranba/kanna/compare/v1.8.2...v1.9.0) (2026-08-02)


### Features

* **agent:** surface self-wake status + live background task list ([#606](https://github.com/cuongtranba/kanna/issues/606)) ([d5a6512](https://github.com/cuongtranba/kanna/commit/d5a6512dc4ae1750714d5e1789d5e5cb18885da5))
* **client:** ban state-transition logic written inline in JSX props ([#605](https://github.com/cuongtranba/kanna/issues/605)) ([2adaa35](https://github.com/cuongtranba/kanna/commit/2adaa351e1491aefdc2e298a47dd43552c0262a5))


### Bug Fixes

* **sidebar:** label starred and unstarred project lists ([#603](https://github.com/cuongtranba/kanna/issues/603)) ([75ef663](https://github.com/cuongtranba/kanna/commit/75ef6633764e609a831a641222ac01238ff281ca))

## [1.8.2](https://github.com/cuongtranba/kanna/compare/v1.8.1...v1.8.2) (2026-08-02)


### Bug Fixes

* **event-store:** stop reading and truncating legacy orch.jsonl ([545bc8a](https://github.com/cuongtranba/kanna/commit/545bc8ab88704145cbc5958a4a45d2b58e67d0a2))

## [1.8.1](https://github.com/cuongtranba/kanna/compare/v1.8.0...v1.8.1) (2026-07-31)


### Bug Fixes

* **agent:** escalate expired background-task guards to visible wakes, never silent reaps ([c2f777e](https://github.com/cuongtranba/kanna/commit/c2f777ed8eb19313e46f62289d60d34a9eb89d84))
* **agent:** escalate expired background-task guards to visible wakes, never silent reaps ([3c9595b](https://github.com/cuongtranba/kanna/commit/3c9595b506f343ec9c3f892430f74465e1f592e5))

## [1.8.0](https://github.com/cuongtranba/kanna/compare/v1.7.1...v1.8.0) (2026-07-30)


### Features

* **client:** import dialog with paste-a-session-id ([7d32ce0](https://github.com/cuongtranba/kanna/commit/7d32ce0793ab3b5946dc4fb941808d0934d31320))
* **client:** live-tail WS push + following pill in chat header ([bf5b652](https://github.com/cuongtranba/kanna/commit/bf5b652c0fb6665dad0988b06edc22e3054d76ff))
* import dialog with paste-a-session-id ([7dea312](https://github.com/cuongtranba/kanna/commit/7dea312577954915a85b8c368fdc4033e0432916))
* import specific Claude sessions by id (foundation) ([79b9460](https://github.com/cuongtranba/kanna/commit/79b9460d7fcd46ea9f3ed978ee92b602830ec5f7))
* live tail for imported Claude sessions (PR C — WS-Live) ([a58fd5a](https://github.com/cuongtranba/kanna/commit/a58fd5ac3c9410a4ff91ffbe334414cc93e4b0c4))
* **server:** derive subagents dir for imported chats ([472681a](https://github.com/cuongtranba/kanna/commit/472681a20d849dbe3eb981791b48c0c2bf21f25e))
* **server:** followed-session registry (pure core) for live import tail ([bc9d103](https://github.com/cuongtranba/kanna/commit/bc9d103b7642468e485d579db8c816915f8223c1))
* **server:** import specific Claude sessions by id (sessions.importClaudeSession) ([cbd8c9b](https://github.com/cuongtranba/kanna/commit/cbd8c9b1582f2a031d1ce6e42c247265dcd48193))
* **server:** live tail for imported sessions (stat-poll delta) ([5eefce3](https://github.com/cuongtranba/kanna/commit/5eefce385192f6a65b1fc1727d9116b9fabb4236))
* **server:** locate one Claude session transcript by uuid ([4cdde5c](https://github.com/cuongtranba/kanna/commit/4cdde5cc4a1ac4deaea527aacd191a94d3b43456))
* **server:** subagent drill-in for imported chats (WS-Drill) ([b4a9278](https://github.com/cuongtranba/kanna/commit/b4a9278360382b6cd1921bd71b05a24c921b1313))
* **server:** subagent drill-in for imported chats via lazy dir derivation ([bae79ec](https://github.com/cuongtranba/kanna/commit/bae79ec52151e45c01fb359913fb9c08654b0388))
* **shared:** extract Claude session uuids from pasted text ([9c3f9ad](https://github.com/cuongtranba/kanna/commit/9c3f9ad96852bcc3d10de68292528e758e537f19))


### Bug Fixes

* **push:** make VAPID contact subject configurable; stop deleting devices on 403 ([#580](https://github.com/cuongtranba/kanna/issues/580)) ([55062e3](https://github.com/cuongtranba/kanna/commit/55062e3f1cb278c479f5821867dc60c4a7bf0306))
* **server:** enrich imported tool_result entries with toolUseResult debugRaw ([4d031df](https://github.com/cuongtranba/kanna/commit/4d031df4b819205637d7ac8ee0f397f4371f5c03))
* **test:** stop hardcoding a local absolute path in encodeCwd fixtures ([be79e2b](https://github.com/cuongtranba/kanna/commit/be79e2b3affb13f198153d87435b6d64bc13d4cc))

## [1.7.1](https://github.com/cuongtranba/kanna/compare/v1.7.0...v1.7.1) (2026-07-24)


### Bug Fixes

* **slash:** populate / picker from local project+user skills only, drop Claude CLI init ([#578](https://github.com/cuongtranba/kanna/issues/578)) ([ba2c5ac](https://github.com/cuongtranba/kanna/commit/ba2c5acd585d150321ae6c59e3a7da926885fa71))

## [1.7.0](https://github.com/cuongtranba/kanna/compare/v1.6.4...v1.7.0) (2026-07-24)


### Features

* **orch:** bound {{DIFF}} injection and structure adversarial-review output ([#575](https://github.com/cuongtranba/kanna/issues/575)) ([35cfe80](https://github.com/cuongtranba/kanna/commit/35cfe8022d524a5638c859ed86961fed6e3bbbbb))


### Bug Fixes

* **prompt:** guard workflow resume against dropped args ([#576](https://github.com/cuongtranba/kanna/issues/576)) ([e283ec9](https://github.com/cuongtranba/kanna/commit/e283ec997ce38d7320aabb3184b46018ca4e52e8))

## [1.6.4](https://github.com/cuongtranba/kanna/compare/v1.6.3...v1.6.4) (2026-07-24)


### Bug Fixes

* **external-open:** bridge open folder/default/terminal to Windows under WSL2 ([#573](https://github.com/cuongtranba/kanna/issues/573)) ([2e5bcd1](https://github.com/cuongtranba/kanna/commit/2e5bcd1aaf67615987091f97ec0b11468b8cc727))
* **plan:** render mermaid diagrams in ExitPlanMode plans ([#572](https://github.com/cuongtranba/kanna/issues/572)) ([a8c9671](https://github.com/cuongtranba/kanna/commit/a8c96717341675988944877e4e1d30df981fc64f))

## [1.6.3](https://github.com/cuongtranba/kanna/compare/v1.6.2...v1.6.3) (2026-07-22)


### Bug Fixes

* **agent:** keep session alive during background Agent runs ([#570](https://github.com/cuongtranba/kanna/issues/570)) ([a9350fb](https://github.com/cuongtranba/kanna/commit/a9350fb10b294fe898d554f404caaa4b5bf64071))

## [1.6.2](https://github.com/cuongtranba/kanna/compare/v1.6.1...v1.6.2) (2026-07-22)


### Bug Fixes

* **file-preview:** render markdown + mermaid in file viewer regardless of label ([#568](https://github.com/cuongtranba/kanna/issues/568)) ([058c1b7](https://github.com/cuongtranba/kanna/commit/058c1b7a9f60dde0d57c614ed1a599b42bb440e4))

## [1.6.1](https://github.com/cuongtranba/kanna/compare/v1.6.0...v1.6.1) (2026-07-21)


### Bug Fixes

* **wiki:** rename Screenshot pages .md-&gt;.mdx so imports/JSX render ([#566](https://github.com/cuongtranba/kanna/issues/566)) ([8ebdb96](https://github.com/cuongtranba/kanna/commit/8ebdb9671f830778b19b0f68e4543761574718d7))

## [1.6.0](https://github.com/cuongtranba/kanna/compare/v1.5.2...v1.6.0) (2026-07-21)


### Features

* **loop:** mdast structured tracking-file access to bound loop context ([#564](https://github.com/cuongtranba/kanna/issues/564)) ([f442766](https://github.com/cuongtranba/kanna/commit/f442766794bf784ccc1463b6178a24df5b651245))

## [1.5.2](https://github.com/cuongtranba/kanna/compare/v1.5.1...v1.5.2) (2026-07-20)


### Bug Fixes

* **client:** stop SocketBridge reconnect loop + ast-grep render-loop gates ([#562](https://github.com/cuongtranba/kanna/issues/562)) ([7ee3920](https://github.com/cuongtranba/kanna/commit/7ee392012ee486f45482543a61ba9556cb104b32))

## [1.5.1](https://github.com/cuongtranba/kanna/compare/v1.5.0...v1.5.1) (2026-07-20)


### Bug Fixes

* **deps:** bump claude-agent-sdk 0.2.140 -&gt; 0.3.215 ([#559](https://github.com/cuongtranba/kanna/issues/559)) ([e0b1a13](https://github.com/cuongtranba/kanna/commit/e0b1a13d7b278a08a0d354a55d92fa76e126bd90))

## [1.5.0](https://github.com/cuongtranba/kanna/compare/v1.4.0...v1.5.0) (2026-07-20)


### Features

* **loop:** defer 429 wake to quota reset when loop is armed ([#553](https://github.com/cuongtranba/kanna/issues/553)) ([0556374](https://github.com/cuongtranba/kanna/commit/0556374e3876a87ace246307fd91e4ac27a5b65d))


### Bug Fixes

* **messages:** show error badge when a Mermaid diagram fails to render ([51c9f78](https://github.com/cuongtranba/kanna/commit/51c9f784b2c5d0212005b076f922cfa07d597c4d))
* **messages:** show error badge when a Mermaid diagram fails to render ([80d2617](https://github.com/cuongtranba/kanna/commit/80d2617c2658b07ab62b1996e0a9e2e873e2d125))
* **slash-commands:** stop the / picker hanging on eternal loading ([#557](https://github.com/cuongtranba/kanna/issues/557)) ([279162d](https://github.com/cuongtranba/kanna/commit/279162d0be3b9eac19ddc7ebc8d9ad552a8bbfd0))

## [1.4.0](https://github.com/cuongtranba/kanna/compare/v1.3.1...v1.4.0) (2026-07-18)


### Features

* **client:** apply chat.ops deltas with gap-triggered resync ([7937e4a](https://github.com/cuongtranba/kanna/commit/7937e4a33e7d61f2bd42e0452fc8483ef008d32c))
* **protocol:** chat.ops event + since on chat topic ([a807472](https://github.com/cuongtranba/kanna/commit/a80747251bc1160ae04f12321c0e439cbd593d03))
* **server:** chat.ops delta broadcast with snapshot fallback ([32e7725](https://github.com/cuongtranba/kanna/commit/32e7725eee29ff0d1004e286cb63a573dc460ce1))
* **server:** ChatOpLog ring buffer with per-chat seq ([950cd92](https://github.com/cuongtranba/kanna/commit/950cd9254f7e3ffbcbfa6886d02b11e47dbd7267))
* **server:** pure chat meta diff -&gt; ops ([d08946c](https://github.com/cuongtranba/kanna/commit/d08946ce9a30e800c674ffdc8d896bcef4196279))
* **server:** record entries.append ops in appendMessage; stamp seq on chat snapshots ([1682abd](https://github.com/cuongtranba/kanna/commit/1682abd786fd96cb1bd2f5bd9f2212db4e8f9229))
* **shared:** chat op-log types + pure applyChatOps reducer ([7522aa6](https://github.com/cuongtranba/kanna/commit/7522aa66f45ae9026b18bfe4603e7466e2081ed2))


### Bug Fixes

* **server:** replace banned type assertion with typed literal in chat-ops-diff ([8c24b49](https://github.com/cuongtranba/kanna/commit/8c24b49bf272ebbd26ed46db04d14a6b39551ae8))


### Performance Improvements

* add long-session benchmark harness + baseline (DKR-1) ([152cb9d](https://github.com/cuongtranba/kanna/commit/152cb9d8596fe9d37a470c334cc09e4dbf9d3a4a))
* long-session performance — chat.ops delta stream, transcript LRU + tail-read, render windowing ([fad3b5d](https://github.com/cuongtranba/kanna/commit/fad3b5d77d852c51d23ab03709253cbc79814ccb))
* long-session performance — chat.ops delta stream, transcript LRU + tail-read, render windowing ([fad3b5d](https://github.com/cuongtranba/kanna/commit/fad3b5d77d852c51d23ab03709253cbc79814ccb))
* post-change bench numbers + KR verdict (KR1/KR2/KR4 met, KR3 flagged) ([019fed9](https://github.com/cuongtranba/kanna/commit/019fed9c1d58a1b352c500dbdd4bc320387cddb5))
* **server:** JSONL tail-read with byte-offset cursors for cold chat open (KR3) ([e6e02e2](https://github.com/cuongtranba/kanna/commit/e6e02e2e68001fb735c7ed44f4c2ae9fb0134a91))
* **server:** transcript LRU cache + window-only page cloning ([3e0dd5d](https://github.com/cuongtranba/kanna/commit/3e0dd5dc4b0093f27f47da70e739a0809519d983))
* **share:** content-visibility windowing on shared-session rows ([ee8affe](https://github.com/cuongtranba/kanna/commit/ee8affe58b3b47b6753c3a6086cc08a204136761))

## [1.3.1](https://github.com/cuongtranba/kanna/compare/v1.3.0...v1.3.1) (2026-07-18)


### Bug Fixes

* seed subagentRunsByChatId for chats restored from snapshot.json ([#549](https://github.com/cuongtranba/kanna/issues/549)) ([ca804f8](https://github.com/cuongtranba/kanna/commit/ca804f811c1c5f17cfaf797a601b0829bcb6962b))

## [1.3.0](https://github.com/cuongtranba/kanna/compare/v1.2.0...v1.3.0) (2026-07-17)


### Features

* **loop:** resume armed loops through usage limits + Loop Progress panel ([#544](https://github.com/cuongtranba/kanna/issues/544)) ([24d8c98](https://github.com/cuongtranba/kanna/commit/24d8c984e6d660155238dcf07fc7912b02c463df))


### Bug Fixes

* **client:** show loading state when steering a queued message ([#542](https://github.com/cuongtranba/kanna/issues/542)) ([3a02138](https://github.com/cuongtranba/kanna/commit/3a02138260a136ad08078e320670a9351aa14aab))

## [1.2.0](https://github.com/cuongtranba/kanna/compare/v1.1.5...v1.2.0) (2026-07-15)


### Features

* **events:** capture run config + model on turn_started for tracing ([#538](https://github.com/cuongtranba/kanna/issues/538)) ([2c08808](https://github.com/cuongtranba/kanna/commit/2c08808e51b164130f480e2221886fc4241f11aa))
* **orchestration:** make OrchestrationQueue user-callable (simple, linear, no-gate v1) ([#537](https://github.com/cuongtranba/kanna/issues/537)) ([34ac4aa](https://github.com/cuongtranba/kanna/commit/34ac4aaaea60291214077ee842bd7eb4eea110ea))


### Bug Fixes

* **agent:** gate background-task keep-alive on settle signal not deadline ([#539](https://github.com/cuongtranba/kanna/issues/539)) ([20c6e1f](https://github.com/cuongtranba/kanna/commit/20c6e1f01aefde45f350484e07ae4c4d35e2ed81))

## [1.1.5](https://github.com/cuongtranba/kanna/compare/v1.1.4...v1.1.5) (2026-07-13)


### Bug Fixes

* **settings:** proxy changelog releases through server ([#535](https://github.com/cuongtranba/kanna/issues/535)) ([0371717](https://github.com/cuongtranba/kanna/commit/03717174a45cc09777b762ad5046d9a8f609d26f))

## [1.1.4](https://github.com/cuongtranba/kanna/compare/v1.1.3...v1.1.4) (2026-07-13)


### Bug Fixes

* **loop:** deterministically reconcile existing tracking files in setup_loop ([#533](https://github.com/cuongtranba/kanna/issues/533)) ([4f10445](https://github.com/cuongtranba/kanna/commit/4f104454dda475b14b33017ba472aebd58050988))

## [1.1.3](https://github.com/cuongtranba/kanna/compare/v1.1.2...v1.1.3) (2026-07-13)


### Bug Fixes

* **agent:** self-heal poisoned Claude session tokens and make loop /clear stick ([#531](https://github.com/cuongtranba/kanna/issues/531)) ([e8f1701](https://github.com/cuongtranba/kanna/commit/e8f17013a42bc105829ec0188f61cc14f059328b))

## [1.1.2](https://github.com/cuongtranba/kanna/compare/v1.1.1...v1.1.2) (2026-07-12)


### Bug Fixes

* **composer:** swallow Tab auto-repeat keydowns after a snippet expansion ([#530](https://github.com/cuongtranba/kanna/issues/530)) ([00b8216](https://github.com/cuongtranba/kanna/commit/00b82163353d4f71d2526dac50a223bdacf3dafe))
* **subagent:** embed live roster in UNKNOWN_SUBAGENT errors and reject guessed ids before delegation ([#527](https://github.com/cuongtranba/kanna/issues/527)) ([30bd397](https://github.com/cuongtranba/kanna/commit/30bd3974886127c1bf17c8727260b6c79554d70a))

## [1.1.1](https://github.com/cuongtranba/kanna/compare/v1.1.0...v1.1.1) (2026-07-12)


### Bug Fixes

* **composer:** keep Tab snippet caret in editor by preventing default synchronously ([#524](https://github.com/cuongtranba/kanna/issues/524)) ([1d07c2c](https://github.com/cuongtranba/kanna/commit/1d07c2c097cac80eabf2ec577e580012d20c2ae3))
* **loop:** stall-watchdog timeout, armed-state re-injection, hard tool-block, deterministic worker ([#526](https://github.com/cuongtranba/kanna/issues/526)) ([bc32d6f](https://github.com/cuongtranba/kanna/commit/bc32d6f6aa6391d3d33d28e1192c75644ed9b1d5))

## [1.1.0](https://github.com/cuongtranba/kanna/compare/v1.0.1...v1.1.0) (2026-07-11)


### Features

* **agent:** notification-driven loop orchestration; remove schedule_wakeup ([#519](https://github.com/cuongtranba/kanna/issues/519)) ([2cb3470](https://github.com/cuongtranba/kanna/commit/2cb34707904000fc8b049a4557e7b791d6c091cf))
* **mcp:** setup_loop MCP tool with validated template ([#522](https://github.com/cuongtranba/kanna/issues/522)) ([3bb70f4](https://github.com/cuongtranba/kanna/commit/3bb70f46ffd3f00b86cd1eb1915a4ae83f6c83f3))

## [1.0.1](https://github.com/cuongtranba/kanna/compare/v1.0.0...v1.0.1) (2026-07-10)


### Bug Fixes

* **composer:** keep snippet-expand caret visible after Tab ([#517](https://github.com/cuongtranba/kanna/issues/517)) ([15fd450](https://github.com/cuongtranba/kanna/commit/15fd45089fff435dda2be8a7c54b7a0fbd24bb6f))

## [1.0.0](https://github.com/cuongtranba/kanna/compare/v0.108.2...v1.0.0) (2026-07-10)


### ⚠ BREAKING CHANGES

* **claude-pty:** Shannon-style TUI transport — drop --print, tail transcript JSONL ([#261](https://github.com/cuongtranba/kanna/issues/261))

### Features

* add full-page /workflows view with per-agent transcript drill-in ([#468](https://github.com/cuongtranba/kanna/issues/468)) ([#478](https://github.com/cuongtranba/kanna/issues/478)) ([a13cd75](https://github.com/cuongtranba/kanna/commit/a13cd758b189f28034f90cc1963f971d46d6f8a0))
* **agent:** inline file downloads via offer_download SDK MCP tool ([#42](https://github.com/cuongtranba/kanna/issues/42)) ([20b2d99](https://github.com/cuongtranba/kanna/commit/20b2d998e532860551b22bd7dcd4b30ff1e436ef))
* **agent:** label stack projects in the Claude system prompt ([#425](https://github.com/cuongtranba/kanna/issues/425)) ([a43e805](https://github.com/cuongtranba/kanna/commit/a43e80556b5e283835e35c23d0a7a3f2439c8b7f))
* **agent:** proactive /compact injection before context overflows ([#116](https://github.com/cuongtranba/kanna/issues/116)) ([1169e3e](https://github.com/cuongtranba/kanna/commit/1169e3e120946e8c0cfce5a76da6527e6b228356))
* **auth:** persist sessions across restart and browser close ([#10](https://github.com/cuongtranba/kanna/issues/10)) ([2734f51](https://github.com/cuongtranba/kanna/commit/2734f51a582ebf2d5895a2f7e8021e8274a99d4e))
* **bg-tasks:** visibility and stop control for background tasks ([#38](https://github.com/cuongtranba/kanna/issues/38)) ([416bab5](https://github.com/cuongtranba/kanna/commit/416bab580b0cede033f6a16e2bce29026d472e10))
* cancel individual subagent run ([#96](https://github.com/cuongtranba/kanna/issues/96)) ([b171ddf](https://github.com/cuongtranba/kanna/commit/b171ddf7cbf1b566b6df4aa0c82684364a29f704))
* **chat-navbar:** show worktree dir in branch label ([#69](https://github.com/cuongtranba/kanna/issues/69)) ([6dca7cc](https://github.com/cuongtranba/kanna/commit/6dca7cc70e3a950bf88713fe95add172ce00644e))
* **chat-ui:** show home-relative cwd + branch in navbar label ([#388](https://github.com/cuongtranba/kanna/issues/388)) ([74d080a](https://github.com/cuongtranba/kanna/commit/74d080a04325e488ec24633d456e6d6761c35a06))
* **chat-ui:** show local skills + slash commands in / picker ([#444](https://github.com/cuongtranba/kanna/issues/444)) ([d5e344b](https://github.com/cuongtranba/kanna/commit/d5e344b6e08e6d22748387543b352e12d7e90919))
* **chat-ui:** show session token total pill in composer ([#341](https://github.com/cuongtranba/kanna/issues/341)) ([23872d9](https://github.com/cuongtranba/kanna/commit/23872d99ee48539340f51ada184b8cd679690997))
* **claude-pty:** allowlist preflight + --tools flag (P3b) ([#110](https://github.com/cuongtranba/kanna/issues/110)) ([ba6b440](https://github.com/cuongtranba/kanna/commit/ba6b440ae53a6f47cd459d8e5d10750de04e246d))
* **claude-pty:** Linux bwrap sandbox parity (P4.1) ([#112](https://github.com/cuongtranba/kanna/issues/112)) ([713c1da](https://github.com/cuongtranba/kanna/commit/713c1da25cbbd9c933434920994e6aabf67d4023))
* **claude-pty:** macOS sandbox-exec wrapper (P4) ([#111](https://github.com/cuongtranba/kanna/issues/111)) ([b3a9e12](https://github.com/cuongtranba/kanna/commit/b3a9e1258c30057dce89f4aa6a68598948643f99))
* **claude-pty:** OAuth pool rotation via CLAUDE_CODE_OAUTH_TOKEN (P5) ([#114](https://github.com/cuongtranba/kanna/issues/114)) ([65c1542](https://github.com/cuongtranba/kanna/commit/65c1542e4e371a5109c2565679a45ad8dd9c945a))
* **claude-pty:** on-disk pid registry to reap crash orphans on next boot ([#267](https://github.com/cuongtranba/kanna/issues/267)) ([1817cde](https://github.com/cuongtranba/kanna/commit/1817cde883b2a5ad992d359a22be682ba134850c))
* **claude-pty:** P7 — driver toggle, lifecycle, sidebar badges, per-chat permissions ([#135](https://github.com/cuongtranba/kanna/issues/135)) ([1742ea7](https://github.com/cuongtranba/kanna/commit/1742ea775e419adfb43f01514557e6fc57241529))
* **claude-pty:** plan-mode exit via Shift+Tab (F1) + getSupportedCommands live list (F2) ([#262](https://github.com/cuongtranba/kanna/issues/262)) ([5d941a5](https://github.com/cuongtranba/kanna/commit/5d941a574f8686701ad87554ece7bbe9167ada1b))
* **claude-pty:** PTY core driver (P2 — flag off by default) ([#106](https://github.com/cuongtranba/kanna/issues/106)) ([0ece0ba](https://github.com/cuongtranba/kanna/commit/0ece0ba128c5fc16fd758e675a878f63f8b69095))
* **claude-pty:** session lifecycle + prompt-too-long recovery (P6) ([#122](https://github.com/cuongtranba/kanna/issues/122)) ([9239751](https://github.com/cuongtranba/kanna/commit/9239751d5af721c7807572e454c9e40228f25605))
* **claude-pty:** Shannon-style TUI transport — drop --print, tail transcript JSONL ([#261](https://github.com/cuongtranba/kanna/issues/261)) ([273386c](https://github.com/cuongtranba/kanna/commit/273386cdb8d63803bc863f0ebfcf26b208e84ed9))
* **client:** render &lt;thinking&gt; blocks as collapsible disclosure ([#250](https://github.com/cuongtranba/kanna/issues/250)) ([f91722d](https://github.com/cuongtranba/kanna/commit/f91722d64e640b74f800a6f5f52a5ec5be36926d))
* **codex:** auto-relocate ImageGeneration outputs into project ([#210](https://github.com/cuongtranba/kanna/issues/210)) ([d1fb494](https://github.com/cuongtranba/kanna/commit/d1fb494b664882ec58b9ab39773ab7469f77ed05))
* **composer:** add Tab-expand text snippets ([#511](https://github.com/cuongtranba/kanna/issues/511)) ([d93e1c8](https://github.com/cuongtranba/kanna/commit/d93e1c8ec2dd3de564767b69b751f9c708caa1b6))
* configurable model catalog (customModels in settings) ([#469](https://github.com/cuongtranba/kanna/issues/469)) ([4371f06](https://github.com/cuongtranba/kanna/commit/4371f0651f6efbacfcec6f7be960ea65a1b373a6))
* custom MCP servers in settings (SDK + PTY) ([#282](https://github.com/cuongtranba/kanna/issues/282)) ([996b732](https://github.com/cuongtranba/kanna/commit/996b732d6fffdaf42e07afe7ee513d7995813300))
* **file-preview:** mobile-first universal file preview sheet ([#143](https://github.com/cuongtranba/kanna/issues/143)) ([181e60a](https://github.com/cuongtranba/kanna/commit/181e60aca9877815da7fb95b84a9183889a593cd))
* in-chat file preview via mcp__kanna__preview_file tool ([#479](https://github.com/cuongtranba/kanna/issues/479)) ([93056ab](https://github.com/cuongtranba/kanna/commit/93056ab75e41373041868d6a52c9682c51c78dee))
* **kanna-mcp:** built-in tool shims (P3a — flag off by default) ([#107](https://github.com/cuongtranba/kanna/issues/107)) ([bbaed17](https://github.com/cuongtranba/kanna/commit/bbaed17c014bbe874b255aa871b1af5db1c2172b))
* Kanna-owned agent self-scheduled wake (ScheduleWakeup + pending-workflow harvest) ([#357](https://github.com/cuongtranba/kanna/issues/357)) ([51fd6fa](https://github.com/cuongtranba/kanna/commit/51fd6fafcf9bdf0c66e5fa823545e3d715c5d60d))
* **lexical:** migrate chat input and messages to Lexical 0.45 ([#446](https://github.com/cuongtranba/kanna/issues/446)) ([a5d3619](https://github.com/cuongtranba/kanna/commit/a5d3619fe2f7d34652ffd54533007b8c1c3c50c4))
* **lint:** ban side-effect imports in src/shared and src/client ([#283](https://github.com/cuongtranba/kanna/issues/283)) ([c5d6934](https://github.com/cuongtranba/kanna/commit/c5d69342fe6e96dec05a829c93a424743792ad48))
* **lint:** catch DB construction, process.exit, process.env in pure layers ([#286](https://github.com/cuongtranba/kanna/issues/286)) ([8977d83](https://github.com/cuongtranba/kanna/commit/8977d83caa1139394b933d2e6b726ec0ad257905))
* **lint:** ratchet side-effect call sites in src/server (warn + lower-only baseline) ([#287](https://github.com/cuongtranba/kanna/issues/287)) ([9ec4c7e](https://github.com/cuongtranba/kanna/commit/9ec4c7e528f200b69336bb21721d7067ca8fbe44))
* **mcp-tool-refactor:** durable approval protocol + permission-gate (P1 — flag off by default) ([#105](https://github.com/cuongtranba/kanna/issues/105)) ([d2b2cce](https://github.com/cuongtranba/kanna/commit/d2b2cce003191f5989520adfabeaea6a3de2a1eb))
* **messages:** always render file card for local file links ([#377](https://github.com/cuongtranba/kanna/issues/377)) ([e864cc6](https://github.com/cuongtranba/kanna/commit/e864cc66726c00a9bb9b5892e9aeedd026268a54))
* **messages:** mask OAuth key as primary AccountInfo identifier ([#257](https://github.com/cuongtranba/kanna/issues/257)) ([d91f880](https://github.com/cuongtranba/kanna/commit/d91f880747ccad444cbc04c8bf970f412d773a40))
* **messages:** render mermaid diagrams in transcript markdown ([#242](https://github.com/cuongtranba/kanna/issues/242)) ([c606355](https://github.com/cuongtranba/kanna/commit/c606355c6330175f6ccf170afdc228a90aeea943))
* **messages:** surface OAuth key in chat AccountInfoMessage ([#254](https://github.com/cuongtranba/kanna/issues/254)) ([e24ec3e](https://github.com/cuongtranba/kanna/commit/e24ec3e6c2ad96bfd65d12d420b25e26f30042d8))
* **mobile:** swipe to open/close sidebar ([#306](https://github.com/cuongtranba/kanna/issues/306)) ([3000d58](https://github.com/cuongtranba/kanna/commit/3000d589f4aadb9071f868be4af4abd65cd76f83))
* model-independent chat phase 1 (provider-switching) ([#77](https://github.com/cuongtranba/kanna/issues/77)) ([075000b](https://github.com/cuongtranba/kanna/commit/075000be0201cc59194a76415213784cec0f6db1))
* model-independent chat phase 2 (subagent CRUD + [@agent](https://github.com/agent) mentions) ([#81](https://github.com/cuongtranba/kanna/issues/81)) ([07955a8](https://github.com/cuongtranba/kanna/commit/07955a81ad07f16a24bbf69f0c325a7f21999337))
* **models:** add Claude Fable 5 to the Claude provider catalog ([#409](https://github.com/cuongtranba/kanna/issues/409)) ([ffd106f](https://github.com/cuongtranba/kanna/commit/ffd106ffc8d1e3da3a27f440b67d31a1c6a63480))
* **models:** add claude-opus-4-8 to provider catalog ([#335](https://github.com/cuongtranba/kanna/issues/335)) ([8d36fdb](https://github.com/cuongtranba/kanna/commit/8d36fdb392561bfcd91534a168aaa0bd4e16cd34))
* **notice-banner:** extract reusable shell notice primitive ([#256](https://github.com/cuongtranba/kanna/issues/256)) ([1d1539e](https://github.com/cuongtranba/kanna/commit/1d1539e300a094b98b7e71a805759ae35f37d216))
* OAuth 2.1 client for HTTP/SSE custom MCP servers ([#461](https://github.com/cuongtranba/kanna/issues/461)) ([924ba2e](https://github.com/cuongtranba/kanna/commit/924ba2e902de5010e344d1ef1f18b4d5532d29ad))
* OAuth token pool with automatic rotation on rate-limit ([#52](https://github.com/cuongtranba/kanna/issues/52)) ([219ecef](https://github.com/cuongtranba/kanna/commit/219ecefe4fb453525c6e4314413c976235e7806c))
* **oauth-pool:** add disabled token status to exclude accounts from pool ([#117](https://github.com/cuongtranba/kanna/issues/117)) ([1fb43ae](https://github.com/cuongtranba/kanna/commit/1fb43ae04b2e7e76282f83864fbdacf7e734cf86))
* **oauth-pool:** name contested chat in token-unavailable refusal ([#235](https://github.com/cuongtranba/kanna/issues/235)) ([eef731b](https://github.com/cuongtranba/kanna/commit/eef731bccd2301aad12bcc6dfa8a32f113a723a8))
* **oauth-pool:** per-token concurrency cap (share OAuth across chats) ([#275](https://github.com/cuongtranba/kanna/issues/275)) ([9fdbfdd](https://github.com/cuongtranba/kanna/commit/9fdbfdd142130aa032c4a0b842420e3cbc9772af))
* **orchestration:** durable multi-task orchestration engine (Plan A) ([#507](https://github.com/cuongtranba/kanna/issues/507)) ([05a75f1](https://github.com/cuongtranba/kanna/commit/05a75f10ae8ed35c1b317d29415bfcfa13bcb5c2))
* per-turn token cost across SDK/OpenRouter/Codex + cumulative session totals ([#460](https://github.com/cuongtranba/kanna/issues/460)) ([5e4c9d7](https://github.com/cuongtranba/kanna/commit/5e4c9d709bf3e5d8d356b8c0fa284cff99198958))
* phase 3 subagent orchestration + UI ([#83](https://github.com/cuongtranba/kanna/issues/83)) ([bca45b9](https://github.com/cuongtranba/kanna/commit/bca45b9098b292373b54dcfd1e2bda5f05a3efe9))
* phase 4 real provider integration for subagents ([#86](https://github.com/cuongtranba/kanna/issues/86)) ([52d22ce](https://github.com/cuongtranba/kanna/commit/52d22ce50335059cc52b3c8705e1608b573d8a70))
* **provider:** add OpenRouter as third agentic chat provider ([#435](https://github.com/cuongtranba/kanna/issues/435)) ([01b26a8](https://github.com/cuongtranba/kanna/commit/01b26a8c51ae551f4d2219e95d366b74bc068d8e))
* **pty:** D4 partial — runtime /plan enter via slash command ([#174](https://github.com/cuongtranba/kanna/issues/174)) ([f9ab062](https://github.com/cuongtranba/kanna/commit/f9ab062837d9135e97b31bc584d4d11591ba5bfc))
* **pty:** hide exited instances from status panel + TTL prune ([#313](https://github.com/cuongtranba/kanna/issues/313)) ([2efb78e](https://github.com/cuongtranba/kanna/commit/2efb78e54012b6ecd055a1f2570b704024dfaab2))
* **pty:** live status panel + cancel/kill actions ([#309](https://github.com/cuongtranba/kanna/issues/309)) ([e077d7a](https://github.com/cuongtranba/kanna/commit/e077d7a86639a8f9d60183f3ac26421757e465ec))
* **pty:** phase 1 parity wiring (B2 + B5) ([#164](https://github.com/cuongtranba/kanna/issues/164)) ([3781119](https://github.com/cuongtranba/kanna/commit/3781119ae70cf3b754da6f013ef9ac5e8207cc7e))
* **pty:** phase 2 — register kanna MCP server in PTY (B3 + B6) ([#168](https://github.com/cuongtranba/kanna/issues/168)) ([aa37c86](https://github.com/cuongtranba/kanna/commit/aa37c86717cd3d5bb8bd4ea3bd4f798470c7919e))
* **pty:** phase 3 — JSONL event parity (D1 + D2 + D3 + D4) ([#169](https://github.com/cuongtranba/kanna/issues/169)) ([f90384d](https://github.com/cuongtranba/kanna/commit/f90384dee08d457770d00c1505cdb412586a1195))
* **pty:** phase 4 — failure handling parity (B4 + D5 + D7) ([#170](https://github.com/cuongtranba/kanna/issues/170)) ([85a685d](https://github.com/cuongtranba/kanna/commit/85a685d7138609af9a576663a76cd8843e05b31f))
* **pty:** phase 5 — subagent routing + shared prompt + account (D6 + D8 + C1) ([#171](https://github.com/cuongtranba/kanna/issues/171)) ([0fa777d](https://github.com/cuongtranba/kanna/commit/0fa777d7b8f988ed6514f5b47c9211c335e1b3c8))
* **pty:** phase 6 — SDK ↔ PTY equivalence matrix + doc sweep ([#172](https://github.com/cuongtranba/kanna/issues/172)) ([043d82c](https://github.com/cuongtranba/kanna/commit/043d82cf6516752ae707e6272801df2aeb460434))
* **pty:** realtime memory tracking in live status panel ([#316](https://github.com/cuongtranba/kanna/issues/316)) ([8148302](https://github.com/cuongtranba/kanna/commit/814830259868c93183418de32af5ed9b031c2b2d))
* **pty:** surface live Claude TUI spinner status in chat header ([#389](https://github.com/cuongtranba/kanna/issues/389)) ([ac3b107](https://github.com/cuongtranba/kanna/commit/ac3b1079a3e593a8d215e03c680878b5191f3c34))
* **pty:** surface loaded CLAUDE.md / rule files in transcript ([#386](https://github.com/cuongtranba/kanna/issues/386)) ([5d4cc52](https://github.com/cuongtranba/kanna/commit/5d4cc527bb19d63aec02ff076614c9eb51a88887))
* **pty:** switch to --print stream-json + trust claude as source of truth ([#200](https://github.com/cuongtranba/kanna/issues/200)) ([ca62112](https://github.com/cuongtranba/kanna/commit/ca621122f39b22609d89782287dbcb8548ff164d))
* **push:** web push notifications for chat state changes ([#11](https://github.com/cuongtranba/kanna/issues/11)) ([8ecb9d1](https://github.com/cuongtranba/kanna/commit/8ecb9d1b76674a22482b086af033c6e2196bec1c))
* remove background tasks panel and related code ([#315](https://github.com/cuongtranba/kanna/issues/315)) ([a59079c](https://github.com/cuongtranba/kanna/commit/a59079c937c72e1e39c8d16b5b11dda0032cd5dd))
* **renderer:** linkify text references adjacent to URLs ([#456](https://github.com/cuongtranba/kanna/issues/456)) ([794d662](https://github.com/cuongtranba/kanna/commit/794d662cc31e4892bf28240b5ac3b15770144bc7))
* SDK↔PTY driver feature parity (keep-alive subagents, workflow panel) ([#418](https://github.com/cuongtranba/kanna/issues/418)) ([1742464](https://github.com/cuongtranba/kanna/commit/1742464a114611459be90f04dcb5be7e69da84e8))
* **settings:** add global prompt append for Claude + Codex turns ([#260](https://github.com/cuongtranba/kanna/issues/260)) ([f700d08](https://github.com/cuongtranba/kanna/commit/f700d085cd1d60249d582411a449ed25e14288f5))
* **settings:** subagent CRUD UI ([#166](https://github.com/cuongtranba/kanna/issues/166)) ([0f094ab](https://github.com/cuongtranba/kanna/commit/0f094ab7870fb311a84ec17b080923045923fe3a))
* **share:** derive share URL from request origin, drop tunnel gate ([#321](https://github.com/cuongtranba/kanna/issues/321)) ([24599e9](https://github.com/cuongtranba/kanna/commit/24599e9b12118c623c6730ba65244f5017ea18cd))
* **share:** read-only public session share ([#318](https://github.com/cuongtranba/kanna/issues/318)) ([c7a7245](https://github.com/cuongtranba/kanna/commit/c7a7245fcd21cc869c352c8a9a7d88b5a8749784))
* **sidebar:** add stack delete via dropdown + context menu ([#79](https://github.com/cuongtranba/kanna/issues/79)) ([f4843a1](https://github.com/cuongtranba/kanna/commit/f4843a1fc987cc05986fdfcb7fc276bb2c4a4702))
* **sidebar:** asterism separator between stacks ([#85](https://github.com/cuongtranba/kanna/issues/85)) ([002f39e](https://github.com/cuongtranba/kanna/commit/002f39ecb73173ee1b0fbcfe5bd1a34eb264d8ca))
* **skills:** add kanna-debug skill for transcript-driven debugging ([f6df21a](https://github.com/cuongtranba/kanna/commit/f6df21afbb27a5c4e41c7ac9b6ae9c7b946a00e6))
* **stacks:** Phase 1 — server, events, store, ws-router ([#48](https://github.com/cuongtranba/kanna/issues/48)) ([7abeff1](https://github.com/cuongtranba/kanna/commit/7abeff13a6a7293959d712a36b0480b5ea1e6787))
* **stacks:** Phase 2 — chat bindings + agent spawn wiring ([#50](https://github.com/cuongtranba/kanna/issues/50)) ([2295fc8](https://github.com/cuongtranba/kanna/commit/2295fc80f2a24815e9263040ab731d91efce8cab))
* **stacks:** Phase 3 — sidebar UI, chat creation, peer strip ([#55](https://github.com/cuongtranba/kanna/issues/55)) ([0a680c1](https://github.com/cuongtranba/kanna/commit/0a680c119688a9c069e747c5087df96ebe461645))
* **stacks:** Phase 3 — UI plan (draft, plan-only) ([#51](https://github.com/cuongtranba/kanna/issues/51)) ([4f52dac](https://github.com/cuongtranba/kanna/commit/4f52dace8ddc06f26c879b40a9b0151c0693031a))
* star projects in sidebar ([#74](https://github.com/cuongtranba/kanna/issues/74)) ([65c1b33](https://github.com/cuongtranba/kanna/commit/65c1b330b88c3c67157b8514b5fc3ae0e59efe60))
* **subagent:** add run_in_background delegation mode ([#420](https://github.com/cuongtranba/kanna/issues/420)) ([a10fc89](https://github.com/cuongtranba/kanna/commit/a10fc893847fae90613a20016805b3287acb0ce1))
* **subagent:** keep-alive multi-turn PTY sessions ([#338](https://github.com/cuongtranba/kanna/issues/338)) ([deb412b](https://github.com/cuongtranba/kanna/commit/deb412b2c321899375e235a1c4e6adff90235ac2))
* **subagent:** live UI broadcast + pending tool loading state ([#237](https://github.com/cuongtranba/kanna/issues/237)) ([65969ed](https://github.com/cuongtranba/kanna/commit/65969eda3382ae480d1b8e2bf968fdeb26c0d2e5))
* **subagent:** main agent delegates via mcp__kanna__delegate_subagent ([#205](https://github.com/cuongtranba/kanna/issues/205)) ([47466dc](https://github.com/cuongtranba/kanna/commit/47466dc7aff848baf0fc22d89a14149ee1c30148))
* **subagent:** per-subagent folder restriction (workingDir + allowedPaths) ([#404](https://github.com/cuongtranba/kanna/issues/404)) ([f4e5af3](https://github.com/cuongtranba/kanna/commit/f4e5af39ff7f4a40901781c7e83a71f613be1b35))
* **subagent:** per-subagent trigger mode (auto/manual) ([#429](https://github.com/cuongtranba/kanna/issues/429)) ([0a3a405](https://github.com/cuongtranba/kanna/commit/0a3a405c7da813b3666d22304dbbbe60244ea310))
* **subagent:** reactive activity label from latest entries ([#231](https://github.com/cuongtranba/kanna/issues/231)) ([08a41a5](https://github.com/cuongtranba/kanna/commit/08a41a58e23642a55b34b3786a1339219a6fe3f8))
* **subagent:** rich activity labels + MCP progress notifications ([#234](https://github.com/cuongtranba/kanna/issues/234)) ([493ef87](https://github.com/cuongtranba/kanna/commit/493ef87e809d09594c210e2f2f52475bef510f82))
* **timings:** chat session timings UI ([#28](https://github.com/cuongtranba/kanna/issues/28)) ([2f50b22](https://github.com/cuongtranba/kanna/commit/2f50b22d1f21b1b2760cb02f5af5c5d1a7e885cf))
* **transcript:** anchor subagent runs under their delegate_subagent call ([#339](https://github.com/cuongtranba/kanna/issues/339)) ([8e5e445](https://github.com/cuongtranba/kanna/commit/8e5e4451c31f7bf625e2c4200791c03d2002ea66))
* **transcript:** expandable nested child transcript for native Agent calls ([174d011](https://github.com/cuongtranba/kanna/commit/174d011083f76b04dd29fc1fcf0bc30c32fe0333))
* **transcript:** expandable nested child transcript for native Agent calls ([7a504f0](https://github.com/cuongtranba/kanna/commit/7a504f0a6862354c06cc6b8d833bf6143b97df59))
* **transcript:** render Claude CLI synthetic API errors as dedicated entry kind ([#273](https://github.com/cuongtranba/kanna/issues/273)) ([b2b1585](https://github.com/cuongtranba/kanna/commit/b2b158517f03c0be2f0993c2070db90745442e49))
* **transcript:** summary card for native Agent subagent tool calls ([69a44a2](https://github.com/cuongtranba/kanna/commit/69a44a25cc35257390c6ffe180b848cd3eb1158b))
* **transcript:** summary card for native Agent subagent tool calls ([dff35c0](https://github.com/cuongtranba/kanna/commit/dff35c0277687e2bd27cef2ac15956c36da72a66))
* **transcript:** surface Claude thinking blocks as assistant_thinking ([61b9f16](https://github.com/cuongtranba/kanna/commit/61b9f1613db287353ce4e94129c0bd4781668bb1))
* **transcript:** surface Claude thinking blocks as assistant_thinking ([43860b9](https://github.com/cuongtranba/kanna/commit/43860b93ec118cd0f1b9576cfac7a7cc73861812))
* **transcript:** syntax-highlight fenced code blocks in chat messages ([#276](https://github.com/cuongtranba/kanna/issues/276)) ([f966b56](https://github.com/cuongtranba/kanna/commit/f966b560dc4a5081d3c54fcd7019a6476c1a523c))
* **tunnel:** replace bash-detector with agent-callable expose_port tool ([#70](https://github.com/cuongtranba/kanna/issues/70)) ([24c6233](https://github.com/cuongtranba/kanna/commit/24c6233f3e0594c8ab0543485a312b62661a936b))
* **ui:** centralize app bootstrap loading state ([#206](https://github.com/cuongtranba/kanna/issues/206)) ([b4ada0e](https://github.com/cuongtranba/kanna/commit/b4ada0ef1504fad5c53471ceecdf016b2127a97b))
* **ui:** full-app loading overlay during redeploy/update restart ([#207](https://github.com/cuongtranba/kanna/issues/207)) ([c967cf2](https://github.com/cuongtranba/kanna/commit/c967cf21e0b733f06ea2d34f982f8e80ecb96a67))
* **ui:** unify AskUserQuestion slide UI across native + pending paths ([#229](https://github.com/cuongtranba/kanna/issues/229)) ([a565506](https://github.com/cuongtranba/kanna/commit/a5655068e415ead2389da36b40c1759f8b0635db))
* **update:** host-agnostic install with detection + KANNA_UPDATE_COMMAND override ([#119](https://github.com/cuongtranba/kanna/issues/119)) ([e9e66b2](https://github.com/cuongtranba/kanna/commit/e9e66b2d62b34751efacdc2b818db6733c986964))
* **update:** install any release from changelog UI ([#208](https://github.com/cuongtranba/kanna/issues/208)) ([8fd44e9](https://github.com/cuongtranba/kanna/commit/8fd44e9cdf91fe21b8686081b3dbfb38a549ff6b))
* **uploads:** configurable max file size + upload progress UI ([#37](https://github.com/cuongtranba/kanna/issues/37)) ([220d590](https://github.com/cuongtranba/kanna/commit/220d590f541d7e13bce1499484380f5d9be0c87b))
* **wiki:** Kanna documentation site at kanna-wiki.lowbit.link ([#249](https://github.com/cuongtranba/kanna/issues/249)) ([01a86a2](https://github.com/cuongtranba/kanna/commit/01a86a24c33e2af66ada7443373693180a06d040))
* workflow status panel (PTY disk-watch) ([#358](https://github.com/cuongtranba/kanna/issues/358)) ([1ab36a2](https://github.com/cuongtranba/kanna/commit/1ab36a2c3fcde805c8369baf882d3b7cc3611038))
* **workflow:** live per-agent detail for running runs (journal.jsonl) ([#367](https://github.com/cuongtranba/kanna/issues/367)) ([5ac6975](https://github.com/cuongtranba/kanna/commit/5ac6975bb347287e86a078658bc55357b218b0e7))
* **workflow:** richer per-agent journal detail in drill-in ([#372](https://github.com/cuongtranba/kanna/issues/372)) ([8d27627](https://github.com/cuongtranba/kanna/commit/8d27627e64ef02839accc8cb5781ced6a70e20c3))
* **workflow:** show in-flight runs as running in the status panel ([#363](https://github.com/cuongtranba/kanna/issues/363)) ([be3933d](https://github.com/cuongtranba/kanna/commit/be3933d879fa8a67cc7f660e3f1402d5d29a27f8))
* **worktrees:** server git wrapper (phase 1) ([#44](https://github.com/cuongtranba/kanna/issues/44)) ([8c1553c](https://github.com/cuongtranba/kanna/commit/8c1553c8c8e0b0bb3d64b70b4b23eae4acfb6299))


### Bug Fixes

* **agent:** clear stuck Running state after cancel-then-steer ([#39](https://github.com/cuongtranba/kanna/issues/39)) ([c951f1c](https://github.com/cuongtranba/kanna/commit/c951f1c8e941b300f488bda7db31189a2a36895a))
* **agent:** deliver OpenRouter prompts via the SDK session transport ([#443](https://github.com/cuongtranba/kanna/issues/443)) ([d826774](https://github.com/cuongtranba/kanna/commit/d8267748c7c1acca3161e0f8d86396d518f04653))
* **agent:** drop duplicate rate-limit body on trailing error result ([#434](https://github.com/cuongtranba/kanna/issues/434)) ([0274e27](https://github.com/cuongtranba/kanna/commit/0274e27129d621108dd5d40837024c4087d878d2))
* **agent:** fail-close OpenRouter turns whose SDK stream stalls before first entry ([#441](https://github.com/cuongtranba/kanna/issues/441)) ([7a10c59](https://github.com/cuongtranba/kanna/commit/7a10c59d1ec1e9f2eba1cae4809d8e5bc585ede7))
* **agent:** gate runClaudeSession finally activeTurn cleanup on isCurrentSession ([#115](https://github.com/cuongtranba/kanna/issues/115)) ([fad644a](https://github.com/cuongtranba/kanna/commit/fad644a87a2be63ebc7842cedea16621d7f39b0a))
* **agent:** keep PTY session alive while a background workflow is running ([#359](https://github.com/cuongtranba/kanna/issues/359)) ([8e7af80](https://github.com/cuongtranba/kanna/commit/8e7af80ee3b1fff0249bd7f4226d659e7ccaa281))
* **agent:** mirror PTY OAuth-pool account info in SDK driver ([#422](https://github.com/cuongtranba/kanna/issues/422)) ([ca347be](https://github.com/cuongtranba/kanna/commit/ca347beaf16e279a8a307c4415085d08fba93825))
* **agent:** preserve rotation reservation in closeClaudeSession ([#179](https://github.com/cuongtranba/kanna/issues/179)) ([102270c](https://github.com/cuongtranba/kanna/commit/102270c7f8e7b934e0ce2a40588a7f9529987224))
* **agent:** real workflow liveness via live run dir (corrects [#359](https://github.com/cuongtranba/kanna/issues/359) no-op) ([#361](https://github.com/cuongtranba/kanna/issues/361)) ([9707062](https://github.com/cuongtranba/kanna/commit/970706234ce75915d16e8f6f992449535391ae07))
* **agent:** recreate activeTurn on late canUseTool from SDK self-resume ([#148](https://github.com/cuongtranba/kanna/issues/148)) ([4114fc7](https://github.com/cuongtranba/kanna/commit/4114fc7c99944ee0e0f11a4dc8b5e4140d3c7a88))
* **agent:** run the selected OpenRouter model instead of collapsing to default ([#437](https://github.com/cuongtranba/kanna/issues/437)) ([f548d4a](https://github.com/cuongtranba/kanna/commit/f548d4adee96e47996173031b2c84ffe40711337))
* **agent:** set claude_code preset with trust context to stop spurious malware refusals ([a38ec31](https://github.com/cuongtranba/kanna/commit/a38ec3113391c4aef22530a0595d195ecc26ef19))
* **agent:** surface OpenRouter identity in account_info, not Anthropic source ([#436](https://github.com/cuongtranba/kanna/issues/436)) ([9970b04](https://github.com/cuongtranba/kanna/commit/9970b043baac59f8e86b0e6af6d363e983e8c44a))
* **agent:** surface SDK background-task completions in the transcript ([#453](https://github.com/cuongtranba/kanna/issues/453)) ([353bd26](https://github.com/cuongtranba/kanna/commit/353bd26a67eb954cf6ca5993954ffd27a0608d95))
* **agent:** swallow SDK interrupt tail error on cancel ([#424](https://github.com/cuongtranba/kanna/issues/424)) ([dfc52a6](https://github.com/cuongtranba/kanna/commit/dfc52a6fa18e2136c1640689d72dc50dd0e49c59))
* **app-settings:** atomic writes prevent OAuth token loss ([#60](https://github.com/cuongtranba/kanna/issues/60)) ([7619fb8](https://github.com/cuongtranba/kanna/commit/7619fb8e7c2d3ec30a1084704decb2db3dad9077))
* **auto-continue:** suppress noisy 'continue' bubble on rate-limit recovery ([#506](https://github.com/cuongtranba/kanna/issues/506)) ([16ed674](https://github.com/cuongtranba/kanna/commit/16ed674632f753579214a8bc8af248131ec9d698))
* **bg-tasks:** remove duplicate "Background tasks" header ([#53](https://github.com/cuongtranba/kanna/issues/53)) ([029c957](https://github.com/cuongtranba/kanna/commit/029c957f44208df6aa4e85ef7ea4e1a611a4c776))
* **chat-input:** prevent iOS Safari page-jump when tapping file picker ([#182](https://github.com/cuongtranba/kanna/issues/182)) ([d8cd8cd](https://github.com/cuongtranba/kanna/commit/d8cd8cdc30de476fdb3e6f3373f3a217c0784708))
* **chat-input:** prevent iOS Safari page-jump when tapping file picker ([#192](https://github.com/cuongtranba/kanna/issues/192)) ([e139eb8](https://github.com/cuongtranba/kanna/commit/e139eb83f5044fdc15fa711fd8afa4c4b46f61e4))
* **chat-input:** show attach button on desktop ([#35](https://github.com/cuongtranba/kanna/issues/35)) ([40c8c8e](https://github.com/cuongtranba/kanna/commit/40c8c8eb50ba95381a5279f0319b76b5d5c68643))
* **chat-preferences:** persist composer state + use providerDefaults for new chat ([#155](https://github.com/cuongtranba/kanna/issues/155)) ([54aa3e0](https://github.com/cuongtranba/kanna/commit/54aa3e0562158d965c80d4426ca90ab6489d2d10))
* **chat-preferences:** refresh new-chat composer when settings change ([#151](https://github.com/cuongtranba/kanna/issues/151)) ([ad7c3ac](https://github.com/cuongtranba/kanna/commit/ad7c3acd91efd437607f4c2617d5969d34d2a4bf))
* **chat-ui:** align session token readout with flat toolbar ([#349](https://github.com/cuongtranba/kanna/issues/349)) ([53a8e98](https://github.com/cuongtranba/kanna/commit/53a8e986207b2c30d74373634de4a3a4d0767174))
* **chat-ui:** clamp Selection back into textarea on iOS keyboard-trackpad drift ([#183](https://github.com/cuongtranba/kanna/issues/183)) ([2b55798](https://github.com/cuongtranba/kanna/commit/2b557987c9d23fcf60b152f125a30f8d77c1be98))
* **chat-ui:** keep session token pill visible on mobile ([#345](https://github.com/cuongtranba/kanna/issues/345)) ([3f5b30e](https://github.com/cuongtranba/kanna/commit/3f5b30e906096c5311088c70bf0e661e92def738))
* **chat-ui:** keep subagent message text selectable ([#407](https://github.com/cuongtranba/kanna/issues/407)) ([73f8121](https://github.com/cuongtranba/kanna/commit/73f8121bc26f83bd42a8e90397f5e7961ad519b0))
* **chat-ui:** make composer toolbar tappable on mobile ([#378](https://github.com/cuongtranba/kanna/issues/378)) ([73f1fd4](https://github.com/cuongtranba/kanna/commit/73f1fd40e655086c42cdb20bbf1d205c41003eb1))
* **chat-ui:** prevent composer toolbar / token readout overlap ([#354](https://github.com/cuongtranba/kanna/issues/354)) ([1e429b6](https://github.com/cuongtranba/kanna/commit/1e429b69ce122418dc364337fcb9c48dc00f7a7e))
* **chat-ui:** prevent iOS cursor-jump during hold-space cursor drag ([#180](https://github.com/cuongtranba/kanna/issues/180)) ([cf28ff0](https://github.com/cuongtranba/kanna/commit/cf28ff0ebf2730d54e306bf1927b1a61848b3b7a))
* **chat-ui:** stop crash on aborted-stream result with missing body ([#439](https://github.com/cuongtranba/kanna/issues/439)) ([3c398f3](https://github.com/cuongtranba/kanna/commit/3c398f33e52bd4d883ff75b4c5411d28f7b46bc4))
* **chat-ui:** surface subagent pending question at transcript footer ([#432](https://github.com/cuongtranba/kanna/issues/432)) ([ab6d0ac](https://github.com/cuongtranba/kanna/commit/ab6d0ac27a6e5237a73f1c915e3b94647a31222a))
* **chat:** seed composer provider from server snapshot on session reload ([#137](https://github.com/cuongtranba/kanna/issues/137)) ([9019c50](https://github.com/cuongtranba/kanna/commit/9019c509786b13153680dbd2342c39db46b17d06))
* **chat:** server-authoritative routing kills duplicate queued bubble ([#136](https://github.com/cuongtranba/kanna/issues/136)) ([5354454](https://github.com/cuongtranba/kanna/commit/535445437a7d08dde652c2b39b9a91bf71755bd8))
* **chat:** surface tool and action card errors in UI ([8533147](https://github.com/cuongtranba/kanna/commit/85331479c26018a5c07871ed0b3ffcf1fffc204a))
* **chat:** transcript not scrollable on mobile for long conversations ([#159](https://github.com/cuongtranba/kanna/issues/159)) ([22b273b](https://github.com/cuongtranba/kanna/commit/22b273b90301bef85df8c7b02b693c34bea2e4f1))
* **ci:diag:** capture stuck-process stack when bun test hangs ([#141](https://github.com/cuongtranba/kanna/issues/141)) ([4d83e9c](https://github.com/cuongtranba/kanna/commit/4d83e9cc25cd519aef38e522ca353f9287ad858b))
* **claude-pty, subagent:** adaptive paste-commit wait + clear stale cancel on new turn ([#265](https://github.com/cuongtranba/kanna/issues/265)) ([0782da4](https://github.com/cuongtranba/kanna/commit/0782da4bac0a30b03f2e4b1d7565c8d71204a3bd))
* **claude-pty:** detect turn end via stop_reason — CLI ≥2.1.x writes no system rows ([#411](https://github.com/cuongtranba/kanna/issues/411)) ([8889806](https://github.com/cuongtranba/kanna/commit/888980683922b4bd5546d4354db4b4b37b3d74dd))
* **claude-pty:** fail-close hung turns on stream-end + add lifecycle trace logs ([#268](https://github.com/cuongtranba/kanna/issues/268)) ([b321973](https://github.com/cuongtranba/kanna/commit/b3219739b0c81afa864c4f006fc6b4e5dda94889))
* **claude-pty:** follow transcript with pure tail-poll, drop fs.watch ([#392](https://github.com/cuongtranba/kanna/issues/392)) ([1b6f3f2](https://github.com/cuongtranba/kanna/commit/1b6f3f2cd2b62e1a219fe6525a3ac69494eee03e))
* **claude-pty:** multi-line paste submit + mtime-floor JSONL discovery ([#264](https://github.com/cuongtranba/kanna/issues/264)) ([d9d9052](https://github.com/cuongtranba/kanna/commit/d9d905207929351df42c33d512f586337895a952))
* **claude-pty:** PID registry JSONL discovery + cross-talk hardening ([#271](https://github.com/cuongtranba/kanna/issues/271)) ([9b5bbf8](https://github.com/cuongtranba/kanna/commit/9b5bbf87ff672be45ebd533c4119f5bc787c3f50))
* **claude-pty:** plug PTY resource leaks + harden graceful shutdown ([#266](https://github.com/cuongtranba/kanna/issues/266)) ([2dd5a16](https://github.com/cuongtranba/kanna/commit/2dd5a1625157896a4fb60ec67049b3a59969aded))
* **claude-pty:** route AskUserQuestion/ExitPlanMode to UI under PTY ([#216](https://github.com/cuongtranba/kanna/issues/216)) ([2316725](https://github.com/cuongtranba/kanna/commit/2316725845263948761e24d897d5eba5b03bcebb)), closes [#215](https://github.com/cuongtranba/kanna/issues/215)
* **claude-pty:** SIGINT on stop, drain queue after cancel ([#220](https://github.com/cuongtranba/kanna/issues/220)) ([f5a76ff](https://github.com/cuongtranba/kanna/commit/f5a76ff1d40e956e95a26d818172c19e2b6d436a))
* **claude-pty:** TUI prompt submission, turn-end marker, deterministic JSONL path ([#263](https://github.com/cuongtranba/kanna/issues/263)) ([57aa777](https://github.com/cuongtranba/kanna/commit/57aa77703f31ae9940f3c655e4d7bee7d1c76460))
* **cli-supervisor:** skip self-update after UI-triggered restart so rollback sticks ([#269](https://github.com/cuongtranba/kanna/issues/269)) ([91d1415](https://github.com/cuongtranba/kanna/commit/91d141510917add042c13a9995b9cd17674ff57c))
* **client:** include subagentRuns in chat-snapshot dedup compare ([#245](https://github.com/cuongtranba/kanna/issues/245)) ([76d7b45](https://github.com/cuongtranba/kanna/commit/76d7b4586d5705234983339996d9f77f52b2e463))
* **client:** only 404 disables download offer card ([#476](https://github.com/cuongtranba/kanna/issues/476)) ([54fbc13](https://github.com/cuongtranba/kanna/commit/54fbc1394304a86b47492f1ca7e90f6fd5a45071))
* **codex:** render ImageGeneration inline with project URL and populated prompt ([#132](https://github.com/cuongtranba/kanna/issues/132)) ([a9d4c39](https://github.com/cuongtranba/kanna/commit/a9d4c3911729984201b498acce32eead1f5263d2))
* **codex:** serve absolute-path generated images via /api/local-file ([#167](https://github.com/cuongtranba/kanna/issues/167)) ([61aa1de](https://github.com/cuongtranba/kanna/commit/61aa1de077404a2009ace01a46043c3d06452eb1))
* **codex:** surface image generation + unknown ThreadItems, suppress empty agent messages ([#125](https://github.com/cuongtranba/kanna/issues/125)) ([4130ba9](https://github.com/cuongtranba/kanna/commit/4130ba93d49d98138241a68a66a8798bf73f6af8))
* **compact:** finalize PTY proactive /compact turn on compact_boundary ([#402](https://github.com/cuongtranba/kanna/issues/402)) ([653c8f5](https://github.com/cuongtranba/kanna/commit/653c8f55cc7934938b7a84d880c8d64efc9f1c64))
* **compact:** persist proactive-compact circuit breaker + harden audit gaps ([#139](https://github.com/cuongtranba/kanna/issues/139)) ([81ed65b](https://github.com/cuongtranba/kanna/commit/81ed65b3db05a96134d4335ad2b32a56f48cb051))
* **compact:** protect queued message from accidental dequeue mid-compact ([#134](https://github.com/cuongtranba/kanna/issues/134)) ([e1c0c73](https://github.com/cuongtranba/kanna/commit/e1c0c73b79f770483fbdd509ae64d13646650959))
* **compact:** seed maxTokens from [1m] model id to stop premature compact ([#131](https://github.com/cuongtranba/kanna/issues/131)) ([1f7bc42](https://github.com/cuongtranba/kanna/commit/1f7bc42a483c5d8b65a5eb074c14c25422e4c0b4))
* **compact:** stop cumulative result.usage leaking into usedTokens ([#152](https://github.com/cuongtranba/kanna/issues/152)) ([3007810](https://github.com/cuongtranba/kanna/commit/30078108852aed9b147479b73cbba04e00271613))
* **composer:** paste/drop images upload to the project, not the chat ([#459](https://github.com/cuongtranba/kanna/issues/459)) ([6826647](https://github.com/cuongtranba/kanna/commit/68266473098018f994445da52e9e15f9a41d5d70))
* **diff-store:** harden git spawns and add CI test workflow ([#31](https://github.com/cuongtranba/kanna/issues/31)) ([fe874fb](https://github.com/cuongtranba/kanna/commit/fe874fbfdaa5c670d2c083c4e044b5984bd21028))
* **downloads:** render local-file markdown links as download cards ([#75](https://github.com/cuongtranba/kanna/issues/75)) ([67fb665](https://github.com/cuongtranba/kanna/commit/67fb6651788c5718bae2403e777c5db28d9e1667))
* **event-store:** coalesce context_window_updated in live window ([#387](https://github.com/cuongtranba/kanna/issues/387)) ([3f49d69](https://github.com/cuongtranba/kanna/commit/3f49d695e3dd7436b1fe858db0e13d5838c6c495))
* **event-store:** decouple subagent live progress from global writeChain ([#244](https://github.com/cuongtranba/kanna/issues/244)) ([21ea6e9](https://github.com/cuongtranba/kanna/commit/21ea6e9aefe497fcd66984bbbdbdf1346145faae))
* **event-store:** dedupe appendMessage by messageId (JSONL replay safety) ([#109](https://github.com/cuongtranba/kanna/issues/109)) ([b6d5c01](https://github.com/cuongtranba/kanna/commit/b6d5c01e3e733d3b3e4a9bad2413b55099edff56))
* **event-store:** forkChat preserves stack membership ([#87](https://github.com/cuongtranba/kanna/issues/87)) ([7f76ac9](https://github.com/cuongtranba/kanna/commit/7f76ac94bdb1d3f7558b8cfc92ad8deed91d2c26))
* **file-preview:** bound scroll region inside dialog for long content ([#330](https://github.com/cuongtranba/kanna/issues/330)) ([5d12c76](https://github.com/cuongtranba/kanna/commit/5d12c76d83d0c19384ec8bacafda6ffe8099a36e))
* **file-preview:** restore scroll inside @-triggered file sheet ([#305](https://github.com/cuongtranba/kanna/issues/305)) ([c388e5a](https://github.com/cuongtranba/kanna/commit/c388e5a06976f71d2b6579a5eebf8529f5f00f64))
* **image-gen:** tighten types, fix silent error, dedupe URL builder ([#138](https://github.com/cuongtranba/kanna/issues/138)) ([890ad71](https://github.com/cuongtranba/kanna/commit/890ad716ccf15b3484c3ad6192ae0b8feeb7b3d2))
* import Claude session titles ([#383](https://github.com/cuongtranba/kanna/issues/383)) ([b7e69c1](https://github.com/cuongtranba/kanna/commit/b7e69c18a5f6b91acc1d4ae0869105a5012a9abf))
* **local-catalog:** namespace marketplace skills by real plugin name ([#458](https://github.com/cuongtranba/kanna/issues/458)) ([42fa49e](https://github.com/cuongtranba/kanna/commit/42fa49e9802fe7c4d0f1329fd2167d884875b3e4))
* **local-file-link:** treat extension-less paths as editor links ([#129](https://github.com/cuongtranba/kanna/issues/129)) ([8a0c867](https://github.com/cuongtranba/kanna/commit/8a0c867d857f50374d9836988870e2decddebb59))
* **local-projects:** enable vertical scroll when projects overflow viewport ([#416](https://github.com/cuongtranba/kanna/issues/416)) ([bb721b7](https://github.com/cuongtranba/kanna/commit/bb721b7c038b0ec1c302856bc90053fc5d57ef5b))
* **mcp-oauth:** persist AS metadata so token refresh survives past TTL ([#463](https://github.com/cuongtranba/kanna/issues/463)) ([be82004](https://github.com/cuongtranba/kanna/commit/be8200498ca7ea76712e298067d32b01aa680e9b))
* **mcp:** forward customMcpServers through agent settings view ([#353](https://github.com/cuongtranba/kanna/issues/353)) ([7efa965](https://github.com/cuongtranba/kanna/commit/7efa965b8f889cad7537a4aa51c66f751dbf1292))
* **mcp:** inject fresh oauth bearer when testing authenticated MCP servers ([#465](https://github.com/cuongtranba/kanna/issues/465)) ([b187c39](https://github.com/cuongtranba/kanna/commit/b187c3986422e020c42929a6799fba2b6b3cd697))
* **mcp:** keep loopback MCP transport alive across idle gaps ([#351](https://github.com/cuongtranba/kanna/issues/351)) ([22f8bec](https://github.com/cuongtranba/kanna/commit/22f8bec92e6dafdbaeeaaa58ff7f200d3f95900c))
* **mobile:** left-edge swipe opens sidebar instead of going back ([#406](https://github.com/cuongtranba/kanna/issues/406)) ([cfe4452](https://github.com/cuongtranba/kanna/commit/cfe445222ff79412d041ecebc6e0e9ba25b9fcd6))
* **models:** honor custom model catalog when normalizing selections ([#472](https://github.com/cuongtranba/kanna/issues/472)) ([9fd134b](https://github.com/cuongtranba/kanna/commit/9fd134bb2b219edd12178952f9a3a7ddf6dd98da))
* **npm:** rename package scope to [@cuongtran001](https://github.com/cuongtran001) to match npm account ([bd2c0d0](https://github.com/cuongtranba/kanna/commit/bd2c0d0e3d6df02712017a0facd023a463412b87))
* **oauth-pool:** detect SDK-wrapped rate-limit and rotate tokens ([c0a30a9](https://github.com/cuongtranba/kanna/commit/c0a30a90122db3c15fd5c98a0c00d3e44b62f887))
* **oauth-pool:** keep "In use" badge on single line ([#278](https://github.com/cuongtranba/kanna/issues/278)) ([4aa2aa8](https://github.com/cuongtranba/kanna/commit/4aa2aa8d2a288ba588c665fa277989ac129ffcda))
* **oauth-pool:** persist refusal as transcript result entry ([#248](https://github.com/cuongtranba/kanna/issues/248)) ([adbf02d](https://github.com/cuongtranba/kanna/commit/adbf02d8a5f5f5d4ed7c7338117050c0fcf2aad2))
* **oauth-pool:** refuse spawn + rotate on 401 to stop keychain-fallback 401 loop ([#123](https://github.com/cuongtranba/kanna/issues/123)) ([99662fc](https://github.com/cuongtranba/kanna/commit/99662fca8cac12e53eaa8fc8019472ea73e5800c))
* **oauth-pool:** release token reservation on turn end so idle chats stop blocking ([#128](https://github.com/cuongtranba/kanna/issues/128)) ([086d60d](https://github.com/cuongtranba/kanna/commit/086d60da07199f8307071839fb946278729d6f24))
* **oauth-pool:** reserve token per chat to prevent concurrent rotation race ([#89](https://github.com/cuongtranba/kanna/issues/89)) ([686c6b8](https://github.com/cuongtranba/kanna/commit/686c6b8a7de31d02f31f85d52c1c00a6df1581c9))
* **oauth-pool:** stop turn-end release from leaking the rotation pin; OAuth-only PTY auth ([#227](https://github.com/cuongtranba/kanna/issues/227)) ([024e09b](https://github.com/cuongtranba/kanna/commit/024e09be2862fe5c2f7a8ccff1b4a76237626340))
* **oauth-pool:** tear down session on token rotation ([#72](https://github.com/cuongtranba/kanna/issues/72)) ([9f28a71](https://github.com/cuongtranba/kanna/commit/9f28a713bf78657cce14fbbc43cd22db806fb4f0))
* **oauth-pool:** TOCTOU-safe hasUsable, ephemeral lease, pure read loop ([#177](https://github.com/cuongtranba/kanna/issues/177)) ([561e074](https://github.com/cuongtranba/kanna/commit/561e074c4a1b313d29036009bc4847d013c72792))
* **permission-gate:** force ask for mcp__kanna__ask_user_question / exit_plan_mode ([#217](https://github.com/cuongtranba/kanna/issues/217)) ([941f92f](https://github.com/cuongtranba/kanna/commit/941f92f19f159fba83c07e94abf62d85adb4a438)), closes [#215](https://github.com/cuongtranba/kanna/issues/215)
* point the dynamic import at `./terminal-pid-registry.adapter`. ([54270c6](https://github.com/cuongtranba/kanna/commit/54270c63ebab9d1aa550818d3cddc65784d6362a))
* **pty/preflight:** fail-closed on throw, real invalidateAll, contract-versioned cache, poll vs sleep ([#176](https://github.com/cuongtranba/kanna/issues/176)) ([575011e](https://github.com/cuongtranba/kanna/commit/575011eee6c5ddd957808e489a184d8232a77b5e))
* **pty/preflight:** narrow TOCTOU window by re-verifying binary sha256 before spawn ([#178](https://github.com/cuongtranba/kanna/issues/178)) ([0404680](https://github.com/cuongtranba/kanna/commit/0404680e9a4c148874c075af6ddb697d5bd2c7dc))
* **pty/sandbox:** symlink resolution, glob surfacing, injection + signal ([#175](https://github.com/cuongtranba/kanna/issues/175)) ([378797f](https://github.com/cuongtranba/kanna/commit/378797f5578456410a002b0afc300918df416940))
* **pty:** bound transcript poll + quiet-period TUI ready gate ([#311](https://github.com/cuongtranba/kanna/issues/311)) ([e4b3bed](https://github.com/cuongtranba/kanna/commit/e4b3bed6ccafb8ecdacdac4bbd852b852b3caf0e))
* **pty:** cannot fork PTY-created conversations (session id collision) ([#352](https://github.com/cuongtranba/kanna/issues/352)) ([4b3852e](https://github.com/cuongtranba/kanna/commit/4b3852e22b7f10074ab6998ad4d981748e9020e9))
* **pty:** close mcp/tmp/tool-callbacks on every exit path ([#201](https://github.com/cuongtranba/kanna/issues/201)) ([26a13b8](https://github.com/cuongtranba/kanna/commit/26a13b8004b93bcafe2803f6ed442cd7e8fc61de))
* **pty:** deliver subagent prompt via MCP channel push (fail-fast) ([#333](https://github.com/cuongtranba/kanna/issues/333)) ([c93afc3](https://github.com/cuongtranba/kanna/commit/c93afc35a14d710b7bd2c8814e03323901e6c879))
* **pty:** drop credentials.json requirement when OAuth-pool token supplied ([#173](https://github.com/cuongtranba/kanna/issues/173)) ([6dc8f37](https://github.com/cuongtranba/kanna/commit/6dc8f37e8c3327f77f1a6bc09584b0c4954115b3))
* **pty:** gate follow-up prompt on TUI-ready to stop silent hang ([#401](https://github.com/cuongtranba/kanna/issues/401)) ([50bcf85](https://github.com/cuongtranba/kanna/commit/50bcf85ec965ee42931fdc39604f6e18f058c8fb))
* **pty:** ignore sidechain + background auto-wake lines in transcript parser ([#332](https://github.com/cuongtranba/kanna/issues/332)) ([216392b](https://github.com/cuongtranba/kanna/commit/216392b5ae8175682ed8ae11a083d4fb4cf51a75))
* **pty:** keep session warm while a background Bash task is pending ([#379](https://github.com/cuongtranba/kanna/issues/379)) ([3652234](https://github.com/cuongtranba/kanna/commit/36522341ce9b6d8849f7f9e12b8696fa72f69055))
* **pty:** read assistant usage from nested message.usage ([#344](https://github.com/cuongtranba/kanna/issues/344)) ([c387112](https://github.com/cuongtranba/kanna/commit/c387112ec7b715daebf9f34245b2dc584ba08a9c))
* **pty:** stop re-spawn from leaking an invisible PTY child ([#375](https://github.com/cuongtranba/kanna/issues/375)) ([a6fdbb0](https://github.com/cuongtranba/kanna/commit/a6fdbb0d54809ea21efd7d33c98b26bcc178e293))
* **push:** include diagnostic delivery logging in release ([fb549a9](https://github.com/cuongtranba/kanna/commit/fb549a9c6fb2a9ee91c603a797ddcb7dfe31f5b0))
* **push:** skip push when chat is currently open ([#41](https://github.com/cuongtranba/kanna/issues/41)) ([f6c6bf2](https://github.com/cuongtranba/kanna/commit/f6c6bf23b4ccb658a6ea81c048947bdc3a035050))
* **push:** use /chat singular route in notification payload ([#24](https://github.com/cuongtranba/kanna/issues/24)) ([f7ee018](https://github.com/cuongtranba/kanna/commit/f7ee01838df257cf6c650f8e96c8c3b2feca1d74))
* **push:** use real mailto for VAPID subject ([#18](https://github.com/cuongtranba/kanna/issues/18)) ([df5fd48](https://github.com/cuongtranba/kanna/commit/df5fd48878368cf4f71219a1d03d2cea11f1f057))
* **quick-response:** unblock Haiku title gen in nested CC sessions ([fff7fa4](https://github.com/cuongtranba/kanna/commit/fff7fa4e21aef17263cddd3506b1776e8a6682a2))
* remove PR assets ([#482](https://github.com/cuongtranba/kanna/issues/482)) ([2250d2a](https://github.com/cuongtranba/kanna/commit/2250d2aa82774a4bb4d49099e32c04fbd3699d3b))
* **server:** allow HEAD on /api/projects/:id/{files,uploads}/*/content ([#194](https://github.com/cuongtranba/kanna/issues/194)) ([330f33a](https://github.com/cuongtranba/kanna/commit/330f33a3adfa00e66889f263c1fa992ef95ddd71))
* **server:** dispose fs.watch managers before fallible shutdown awaits ([#146](https://github.com/cuongtranba/kanna/issues/146)) ([9460481](https://github.com/cuongtranba/kanna/commit/9460481145898b469605d4fd687b05dc6f242121))
* **server:** fall back to bundled cloudflared binary ([d539bae](https://github.com/cuongtranba/kanna/commit/d539bae7d87ccb3c7e8490dc1ac03d4b12e7dd07))
* **server:** serve arbitrary local files via /api/local-file ([#66](https://github.com/cuongtranba/kanna/issues/66)) ([dffbf01](https://github.com/cuongtranba/kanna/commit/dffbf0126b0faa49510dcda0a57eb7e7a1683e05))
* **session-panel:** merge Kanna subagents into system_init.agents ([#450](https://github.com/cuongtranba/kanna/issues/450)) ([ba899c8](https://github.com/cuongtranba/kanna/commit/ba899c8788e9eb45ffe5146b3c3413905f8a43bf))
* **settings/subagents:** remove duplicate copy in empty state and list ([#212](https://github.com/cuongtranba/kanna/issues/212)) ([55510cb](https://github.com/cuongtranba/kanna/commit/55510cbc8ef50bf3e62f03e641098d3e0e051450))
* **settings:** forward globalPromptAppend to agent spawn ([#281](https://github.com/cuongtranba/kanna/issues/281)) ([37e9fbd](https://github.com/cuongtranba/kanna/commit/37e9fbdb56766604bf7496f43eca0b7fb9569fba))
* **settings:** repair push notifications UI overflow ([#16](https://github.com/cuongtranba/kanna/issues/16)) ([ac39fcd](https://github.com/cuongtranba/kanna/commit/ac39fcdc27497e81aa8b36c1d9f95eaf6e1401ec))
* **settings:** reset model when switching LLM provider ([#452](https://github.com/cuongtranba/kanna/issues/452)) ([6fab63d](https://github.com/cuongtranba/kanna/commit/6fab63dd4cc1a76f3db6a9696f2ec0f683592999))
* **share:** include kind discriminant in share.* ws responses ([#323](https://github.com/cuongtranba/kanna/issues/323)) ([a115854](https://github.com/cuongtranba/kanna/commit/a1158541b42813fc675543179442230d63710a67))
* **share:** make share page scroll on overflow (mobile-safe) ([#347](https://github.com/cuongtranba/kanna/issues/347)) ([539b8e8](https://github.com/cuongtranba/kanna/commit/539b8e84fc9b83154f18a429bbc2a5f8e266d6c8))
* **share:** popover trigger + share-view rendering ([#325](https://github.com/cuongtranba/kanna/issues/325)) ([fd896ff](https://github.com/cuongtranba/kanna/commit/fd896ffcc574f649c1815b40e635e0bddcc89ec3))
* **share:** style share-view with Tailwind + shared markdown components ([#327](https://github.com/cuongtranba/kanna/issues/327)) ([3305bb3](https://github.com/cuongtranba/kanna/commit/3305bb3291a02676c54b88c49eda65c3aec5d44a))
* **sidebar:** make collapse-all chip a real affordance with semantic icon ([#369](https://github.com/cuongtranba/kanna/issues/369)) ([92cc071](https://github.com/cuongtranba/kanna/commit/92cc07127464e1e68edf5e3cdfa3d4e9a29a0ffa))
* **sidebar:** pin collapse-all toggle above scroll list ([#356](https://github.com/cuongtranba/kanna/issues/356)) ([abdb32b](https://github.com/cuongtranba/kanna/commit/abdb32b2c3195ba0146da0c66e0db6a85208a0d7))
* **stacks:** render stack chats inside expanded stack section ([#71](https://github.com/cuongtranba/kanna/issues/71)) ([d00f6a5](https://github.com/cuongtranba/kanna/commit/d00f6a555a7e51f03e979c3cb235a3014869e93b))
* **stacks:** stack chat create row layout on narrow widths ([#57](https://github.com/cuongtranba/kanna/issues/57)) ([95d83be](https://github.com/cuongtranba/kanna/commit/95d83bebfb6fbe82a464efe7ce80d68c33dd8888))
* **subagent:** cancel rejects pending resolvers even with no main turn ([#94](https://github.com/cuongtranba/kanna/issues/94)) ([9aac71d](https://github.com/cuongtranba/kanna/commit/9aac71dc226a62703568790bafd45974771c0167))
* **subagent:** clear pendingTool on terminal events + use /api/local-file ([#88](https://github.com/cuongtranba/kanna/issues/88)) ([e32db6f](https://github.com/cuongtranba/kanna/commit/e32db6fa264f5b5947bd524a3834fdce1890daa3))
* **subagent:** close 5 P1 concurrency / routing bugs (B1–B5) ([#199](https://github.com/cuongtranba/kanna/issues/199)) ([0775d69](https://github.com/cuongtranba/kanna/commit/0775d6948b63fc9c8629d97b059381fcf53c805b))
* **subagent:** forward user instruction + scan main reply for mentions ([#196](https://github.com/cuongtranba/kanna/issues/196)) ([0745f78](https://github.com/cuongtranba/kanna/commit/0745f78ac0dd19c153056c1cbec6ee9935e83e1b))
* **subagent:** inherit parent chat's OAuth-pool reservation ([#204](https://github.com/cuongtranba/kanna/issues/204)) ([007ece2](https://github.com/cuongtranba/kanna/commit/007ece27d2dcf4dc78ede815fd2bd9c0b2d9b79a))
* **subagent:** resolve delegate_subagent id by id or unambiguous name ([#427](https://github.com/cuongtranba/kanna/issues/427)) ([2d89d39](https://github.com/cuongtranba/kanna/commit/2d89d39d8e561ed3ada3ab7dfd471d9e9dd48663))
* **subagent:** resolver leaks, full restart recovery, harden cap ([#93](https://github.com/cuongtranba/kanna/issues/93)) ([7bb3d92](https://github.com/cuongtranba/kanna/commit/7bb3d923c84e012a2716aa428d624ec70c519c3a))
* **subagents:** centralize model catalog with customModels merge ([#474](https://github.com/cuongtranba/kanna/issues/474)) ([f3a7367](https://github.com/cuongtranba/kanna/commit/f3a73672fb2dc5d7bfae3873d88b06d5d8baef7c))
* **terminals:** stop dev process leaks on project remove, shell exit, SIGHUP, and crash ([#33](https://github.com/cuongtranba/kanna/issues/33)) ([7d872c1](https://github.com/cuongtranba/kanna/commit/7d872c1dbfa967baae5ccae8f390adb23c6753eb))
* **test:** dispose AppSettingsManager FSWatchers via centralized afterEach ([#144](https://github.com/cuongtranba/kanna/issues/144)) ([9b7c0be](https://github.com/cuongtranba/kanna/commit/9b7c0be4717167b1c5208db63c8a2c172fe6f91f))
* **test:** make pushClient tests robust to readonly globalThis.window ([#20](https://github.com/cuongtranba/kanna/issues/20)) ([18451f0](https://github.com/cuongtranba/kanna/commit/18451f08d90296c79192300f4dbcd3c68d692cf7))
* **test:** register happy-dom in preload so Radix portals render deterministically ([#414](https://github.com/cuongtranba/kanna/issues/414)) ([5981875](https://github.com/cuongtranba/kanna/commit/59818753912c2494c0af0437ddde0010f44c824c))
* **tests:** force NODE_ENV=test via bunfig preload to load React dev bundle ([#127](https://github.com/cuongtranba/kanna/issues/127)) ([b38d32f](https://github.com/cuongtranba/kanna/commit/b38d32f036ecd0d502b10311990c2db18276fafc))
* **test:** update dynamic import after terminal-pid-registry rename ([#291](https://github.com/cuongtranba/kanna/issues/291)) ([54270c6](https://github.com/cuongtranba/kanna/commit/54270c63ebab9d1aa550818d3cddc65784d6362a))
* **tool-callback test:** flush background persists before tmpdir cleanup ([#113](https://github.com/cuongtranba/kanna/issues/113)) ([dd0387a](https://github.com/cuongtranba/kanna/commit/dd0387a06b16f2df7bae471aa81a0c9db2b7c951))
* **tool-callback:** dedup duplicate AskUserQuestion prompts on long wait ([46c4dac](https://github.com/cuongtranba/kanna/commit/46c4dacdbccd99ad4a819f1c908ea02cb1dda5ef))
* **tool-callback:** dedup duplicate AskUserQuestion prompts on long wait ([6f7c0cb](https://github.com/cuongtranba/kanna/commit/6f7c0cb245bb1a724a2ae65e7f31ad201167cfd3))
* **tool-callback:** live broadcast + stop cancel-on-rotation + drop ask timeout ([#343](https://github.com/cuongtranba/kanna/issues/343)) ([0af2ff8](https://github.com/cuongtranba/kanna/commit/0af2ff837b4e0a575af57d18d281898a5872205e))
* **tools:** normalize mcp__kanna__ask_user_question text→question field ([#222](https://github.com/cuongtranba/kanna/issues/222)) ([b11741d](https://github.com/cuongtranba/kanna/commit/b11741dbd1ec604adf4f41d8d05a540db04e7747))
* **tools:** peel MCP CallToolResult envelope when hydrating ask_user_question ([#225](https://github.com/cuongtranba/kanna/issues/225)) ([fc106c1](https://github.com/cuongtranba/kanna/commit/fc106c1f0c4ca369b18493dfc4b56ae3bc1fcc0a))
* **transcript:** drop synthetic 'No response requested.' + surface Usage-Policy refusals ([#394](https://github.com/cuongtranba/kanna/issues/394)) ([07df860](https://github.com/cuongtranba/kanna/commit/07df8607af541309e7421a94e391a15fbe18f946))
* **transcript:** keep offer_download/image cards out of collapsed tool groups ([#455](https://github.com/cuongtranba/kanna/issues/455)) ([fc15009](https://github.com/cuongtranba/kanna/commit/fc150099ab5247316f9b4d553062ae70ca283f31))
* **transcript:** stop rendering benign synthetic turn-end markers as API errors ([#374](https://github.com/cuongtranba/kanna/issues/374)) ([6206239](https://github.com/cuongtranba/kanna/commit/62062395f4d12da847b0a9481a70dc465171e728))
* **tunnel:** hide card when dismissing a proposed tunnel ([097cc23](https://github.com/cuongtranba/kanna/commit/097cc2323e6cdea8bf2ec4ebebbd2513141d209b))
* **ui:** align PTY driver banner with floating sidebar chrome ([#239](https://github.com/cuongtranba/kanna/issues/239)) ([855b80d](https://github.com/cuongtranba/kanna/commit/855b80d5221bd0572a1e78ad18ab92c83b62077a))
* **ui:** normalize mcp__kanna__ask_user_question text→question in pending card ([#223](https://github.com/cuongtranba/kanna/issues/223)) ([3610f9b](https://github.com/cuongtranba/kanna/commit/3610f9b2cbf46510d8db0b3910d8a1cd87e07d0b))
* **ui:** surface question header + chosen option description in ask-user-question card ([#329](https://github.com/cuongtranba/kanna/issues/329)) ([fd9acb4](https://github.com/cuongtranba/kanna/commit/fd9acb4d265a2f3c071e7b2e91feb056e8033645))
* **update:** drop pm2 IPC reload to avoid "Reload in progress" error ([0629f04](https://github.com/cuongtranba/kanna/commit/0629f04f7b02615297dac67fb530c64c3843a394))
* **update:** instant overlay + per-button loading for install/rollback/redeploy ([#213](https://github.com/cuongtranba/kanna/issues/213)) ([e2f0801](https://github.com/cuongtranba/kanna/commit/e2f0801810ae12ee704e67d2eb375e8c5f387a24))
* **update:** re-deploy installs current version when latest is stale ([7deece0](https://github.com/cuongtranba/kanna/commit/7deece0e12556ce4f252d3e16acd6a3963a43980))
* **uploads:** raise Bun maxRequestBodySize to upload max ([#45](https://github.com/cuongtranba/kanna/issues/45)) ([68752f4](https://github.com/cuongtranba/kanna/commit/68752f4344c6ecf0dd6d760ef8aa238f4b2bfbf6))
* **useKannaState:** drop optimistic user_prompt when chat.send acks queued ([#133](https://github.com/cuongtranba/kanna/issues/133)) ([554b492](https://github.com/cuongtranba/kanna/commit/554b492bcee57f70a41fcf5f6573052ffc345b4e))
* **wiki:** editorial home page, WCAG AA gray ramp, Starlight cascade ([#252](https://github.com/cuongtranba/kanna/issues/252)) ([ed2acf3](https://github.com/cuongtranba/kanna/commit/ed2acf32b78ffb417178455e49552553251eaa27))
* **workflow-watch:** poll fallback for missed parent-arm FSEvents ([7f69c20](https://github.com/cuongtranba/kanna/commit/7f69c20d0ddeacfc94da12bcfdc907250221b36c))
* **workflow:** getRun returns synthetic running run (drill-in no longer flickers) ([#365](https://github.com/cuongtranba/kanna/issues/365)) ([243f8fd](https://github.com/cuongtranba/kanna/commit/243f8fd55bfe17efeec8389de7f5677f0c27b7ee))
* **workflow:** stop pending_workflow harvest wake re-arming forever ([#381](https://github.com/cuongtranba/kanna/issues/381)) ([5110cbc](https://github.com/cuongtranba/kanna/commit/5110cbc261e50dad1be267ea00ac8be2b883615c))
* **workflow:** surface a live re-run that reused a crashed run's runId ([#370](https://github.com/cuongtranba/kanna/issues/370)) ([bef730e](https://github.com/cuongtranba/kanna/commit/bef730e864bc03e6e029822e76d1e6f2d036c27e))
* **ws-router:** strip timings from chat snapshot dedup signature ([#90](https://github.com/cuongtranba/kanna/issues/90)) ([ee3548a](https://github.com/cuongtranba/kanna/commit/ee3548a9ece5c4785aeaaed5e4d9de465fb00668))


### Performance Improvements

* **diff-sidebar:** virtualize the changes file list ([#510](https://github.com/cuongtranba/kanna/issues/510)) ([8bc882f](https://github.com/cuongtranba/kanna/commit/8bc882f7608c17ad91e64f2f9565d36981150756))
* **transcript:** stabilize markdown props + memoize message components ([#157](https://github.com/cuongtranba/kanna/issues/157)) ([6ed1531](https://github.com/cuongtranba/kanna/commit/6ed153168686afc6d05fc2f858adcdadbec4209f))


### Reverts

* restore chat input + version to 0.57.0 state ([#186](https://github.com/cuongtranba/kanna/issues/186)) ([cb0495a](https://github.com/cuongtranba/kanna/commit/cb0495aaf94d974a1fdb16689ab8edf89c98d5c0))


### Miscellaneous Chores

* release 0.57.3 to publish reverted baseline to npm ([#190](https://github.com/cuongtranba/kanna/issues/190)) ([5dd8b88](https://github.com/cuongtranba/kanna/commit/5dd8b884921079df6115eef74c2f4f2b1a37f3e7))
* release as 1.0.0 ([5f0b5cc](https://github.com/cuongtranba/kanna/commit/5f0b5ccb1a11968b4a6387c1bcc2b7ad1e5ed5db))

## [0.107.0](https://github.com/cuongtranba/kanna/compare/v0.106.0...v0.107.0) (2026-07-10)


### Features

* **composer:** add Tab-expand text snippets ([#511](https://github.com/cuongtranba/kanna/issues/511)) ([d93e1c8](https://github.com/cuongtranba/kanna/commit/d93e1c8ec2dd3de564767b69b751f9c708caa1b6))

## [0.106.0](https://github.com/cuongtranba/kanna/compare/v0.105.0...v0.106.0) (2026-07-10)


### Features

* **orchestration:** durable multi-task orchestration engine (Plan A) ([#507](https://github.com/cuongtranba/kanna/issues/507)) ([05a75f1](https://github.com/cuongtranba/kanna/commit/05a75f10ae8ed35c1b317d29415bfcfa13bcb5c2))


### Bug Fixes

* **auto-continue:** suppress noisy 'continue' bubble on rate-limit recovery ([#506](https://github.com/cuongtranba/kanna/issues/506)) ([16ed674](https://github.com/cuongtranba/kanna/commit/16ed674632f753579214a8bc8af248131ec9d698))


### Performance Improvements

* **diff-sidebar:** virtualize the changes file list ([#510](https://github.com/cuongtranba/kanna/issues/510)) ([8bc882f](https://github.com/cuongtranba/kanna/commit/8bc882f7608c17ad91e64f2f9565d36981150756))

## [0.105.0](https://github.com/cuongtranba/kanna/compare/v0.104.0...v0.105.0) (2026-07-04)

**This is the current version of Kanna after the 2026-07-10 rollback.**

### New

* **Preview files right in the chat.** The assistant can now show a file inline
  in the conversation (via the `preview_file` tool) so you can read it without
  leaving the chat. ([#479](https://github.com/cuongtranba/kanna/issues/479)) ([93056ab](https://github.com/cuongtranba/kanna/commit/93056ab75e41373041868d6a52c9682c51c78dee))

### Fixes

* **Cleaner releases.** Stopped bundling extra PR attachment files into the
  release. ([#482](https://github.com/cuongtranba/kanna/issues/482)) ([2250d2a](https://github.com/cuongtranba/kanna/commit/2250d2aa82774a4bb4d49099e32c04fbd3699d3b))

## [0.104.0](https://github.com/cuongtranba/kanna/compare/v0.103.2...v0.104.0) (2026-07-03)


### Features

* add full-page /workflows view with per-agent transcript drill-in ([#468](https://github.com/cuongtranba/kanna/issues/468)) ([#478](https://github.com/cuongtranba/kanna/issues/478)) ([a13cd75](https://github.com/cuongtranba/kanna/commit/a13cd758b189f28034f90cc1963f971d46d6f8a0))


### Bug Fixes

* **client:** only 404 disables download offer card ([#476](https://github.com/cuongtranba/kanna/issues/476)) ([54fbc13](https://github.com/cuongtranba/kanna/commit/54fbc1394304a86b47492f1ca7e90f6fd5a45071))

## [0.103.2](https://github.com/cuongtranba/kanna/compare/v0.103.1...v0.103.2) (2026-07-01)


### Bug Fixes

* **subagents:** centralize model catalog with customModels merge ([#474](https://github.com/cuongtranba/kanna/issues/474)) ([f3a7367](https://github.com/cuongtranba/kanna/commit/f3a73672fb2dc5d7bfae3873d88b06d5d8baef7c))

## [0.103.1](https://github.com/cuongtranba/kanna/compare/v0.103.0...v0.103.1) (2026-07-01)


### Bug Fixes

* **models:** honor custom model catalog when normalizing selections ([#472](https://github.com/cuongtranba/kanna/issues/472)) ([9fd134b](https://github.com/cuongtranba/kanna/commit/9fd134bb2b219edd12178952f9a3a7ddf6dd98da))

## [0.103.0](https://github.com/cuongtranba/kanna/compare/v0.102.2...v0.103.0) (2026-07-01)


### Features

* configurable model catalog (customModels in settings) ([#469](https://github.com/cuongtranba/kanna/issues/469)) ([4371f06](https://github.com/cuongtranba/kanna/commit/4371f0651f6efbacfcec6f7be960ea65a1b373a6))

## [0.102.2](https://github.com/cuongtranba/kanna/compare/v0.102.1...v0.102.2) (2026-06-30)


### Bug Fixes

* **mcp:** inject fresh oauth bearer when testing authenticated MCP servers ([#465](https://github.com/cuongtranba/kanna/issues/465)) ([b187c39](https://github.com/cuongtranba/kanna/commit/b187c3986422e020c42929a6799fba2b6b3cd697))

## [0.102.1](https://github.com/cuongtranba/kanna/compare/v0.102.0...v0.102.1) (2026-06-30)


### Bug Fixes

* **mcp-oauth:** persist AS metadata so token refresh survives past TTL ([#463](https://github.com/cuongtranba/kanna/issues/463)) ([be82004](https://github.com/cuongtranba/kanna/commit/be8200498ca7ea76712e298067d32b01aa680e9b))

## [0.102.0](https://github.com/cuongtranba/kanna/compare/v0.101.0...v0.102.0) (2026-06-29)


### Features

* OAuth 2.1 client for HTTP/SSE custom MCP servers ([#461](https://github.com/cuongtranba/kanna/issues/461)) ([924ba2e](https://github.com/cuongtranba/kanna/commit/924ba2e902de5010e344d1ef1f18b4d5532d29ad))

## [0.101.0](https://github.com/cuongtranba/kanna/compare/v0.100.0...v0.101.0) (2026-06-26)


### Features

* per-turn token cost across SDK/OpenRouter/Codex + cumulative session totals ([#460](https://github.com/cuongtranba/kanna/issues/460)) ([5e4c9d7](https://github.com/cuongtranba/kanna/commit/5e4c9d709bf3e5d8d356b8c0fa284cff99198958))


### Bug Fixes

* **composer:** paste/drop images upload to the project, not the chat ([#459](https://github.com/cuongtranba/kanna/issues/459)) ([6826647](https://github.com/cuongtranba/kanna/commit/68266473098018f994445da52e9e15f9a41d5d70))
* **local-catalog:** namespace marketplace skills by real plugin name ([#458](https://github.com/cuongtranba/kanna/issues/458)) ([42fa49e](https://github.com/cuongtranba/kanna/commit/42fa49e9802fe7c4d0f1329fd2167d884875b3e4))
* **settings:** reset model when switching LLM provider ([#452](https://github.com/cuongtranba/kanna/issues/452)) ([6fab63d](https://github.com/cuongtranba/kanna/commit/6fab63dd4cc1a76f3db6a9696f2ec0f683592999))

## [0.100.0](https://github.com/cuongtranba/kanna/compare/v0.99.0...v0.100.0) (2026-06-25)


### Features

* **renderer:** linkify text references adjacent to URLs ([#456](https://github.com/cuongtranba/kanna/issues/456)) ([794d662](https://github.com/cuongtranba/kanna/commit/794d662cc31e4892bf28240b5ac3b15770144bc7))


### Bug Fixes

* **agent:** surface SDK background-task completions in the transcript ([#453](https://github.com/cuongtranba/kanna/issues/453)) ([353bd26](https://github.com/cuongtranba/kanna/commit/353bd26a67eb954cf6ca5993954ffd27a0608d95))
* **transcript:** keep offer_download/image cards out of collapsed tool groups ([#455](https://github.com/cuongtranba/kanna/issues/455)) ([fc15009](https://github.com/cuongtranba/kanna/commit/fc150099ab5247316f9b4d553062ae70ca283f31))

## [0.99.0](https://github.com/cuongtranba/kanna/compare/v0.98.0...v0.99.0) (2026-06-24)


### Features

* **lexical:** migrate chat input and messages to Lexical 0.45 ([#446](https://github.com/cuongtranba/kanna/issues/446)) ([a5d3619](https://github.com/cuongtranba/kanna/commit/a5d3619fe2f7d34652ffd54533007b8c1c3c50c4))


### Bug Fixes

* **session-panel:** merge Kanna subagents into system_init.agents ([#450](https://github.com/cuongtranba/kanna/issues/450)) ([ba899c8](https://github.com/cuongtranba/kanna/commit/ba899c8788e9eb45ffe5146b3c3413905f8a43bf))

## [0.98.0](https://github.com/cuongtranba/kanna/compare/v0.97.3...v0.98.0) (2026-06-22)


### Features

* **chat-ui:** show local skills + slash commands in / picker ([#444](https://github.com/cuongtranba/kanna/issues/444)) ([d5e344b](https://github.com/cuongtranba/kanna/commit/d5e344b6e08e6d22748387543b352e12d7e90919))

## [0.97.3](https://github.com/cuongtranba/kanna/compare/v0.97.2...v0.97.3) (2026-06-20)


### Bug Fixes

* **agent:** deliver OpenRouter prompts via the SDK session transport ([#443](https://github.com/cuongtranba/kanna/issues/443)) ([d826774](https://github.com/cuongtranba/kanna/commit/d8267748c7c1acca3161e0f8d86396d518f04653))
* **agent:** fail-close OpenRouter turns whose SDK stream stalls before first entry ([#441](https://github.com/cuongtranba/kanna/issues/441)) ([7a10c59](https://github.com/cuongtranba/kanna/commit/7a10c59d1ec1e9f2eba1cae4809d8e5bc585ede7))

## [0.97.2](https://github.com/cuongtranba/kanna/compare/v0.97.1...v0.97.2) (2026-06-20)


### Bug Fixes

* **chat-ui:** stop crash on aborted-stream result with missing body ([#439](https://github.com/cuongtranba/kanna/issues/439)) ([3c398f3](https://github.com/cuongtranba/kanna/commit/3c398f33e52bd4d883ff75b4c5411d28f7b46bc4))

## [0.97.1](https://github.com/cuongtranba/kanna/compare/v0.97.0...v0.97.1) (2026-06-19)


### Bug Fixes

* **agent:** run the selected OpenRouter model instead of collapsing to default ([#437](https://github.com/cuongtranba/kanna/issues/437)) ([f548d4a](https://github.com/cuongtranba/kanna/commit/f548d4adee96e47996173031b2c84ffe40711337))
* **agent:** surface OpenRouter identity in account_info, not Anthropic source ([#436](https://github.com/cuongtranba/kanna/issues/436)) ([9970b04](https://github.com/cuongtranba/kanna/commit/9970b043baac59f8e86b0e6af6d363e983e8c44a))

## [0.97.0](https://github.com/cuongtranba/kanna/compare/v0.96.0...v0.97.0) (2026-06-18)


### Features

* **provider:** add OpenRouter as third agentic chat provider ([#435](https://github.com/cuongtranba/kanna/issues/435)) ([01b26a8](https://github.com/cuongtranba/kanna/commit/01b26a8c51ae551f4d2219e95d366b74bc068d8e))


### Bug Fixes

* **agent:** drop duplicate rate-limit body on trailing error result ([#434](https://github.com/cuongtranba/kanna/issues/434)) ([0274e27](https://github.com/cuongtranba/kanna/commit/0274e27129d621108dd5d40837024c4087d878d2))
* **chat-ui:** surface subagent pending question at transcript footer ([#432](https://github.com/cuongtranba/kanna/issues/432)) ([ab6d0ac](https://github.com/cuongtranba/kanna/commit/ab6d0ac27a6e5237a73f1c915e3b94647a31222a))

## [0.96.0](https://github.com/cuongtranba/kanna/compare/v0.95.1...v0.96.0) (2026-06-17)


### Features

* **subagent:** per-subagent trigger mode (auto/manual) ([#429](https://github.com/cuongtranba/kanna/issues/429)) ([0a3a405](https://github.com/cuongtranba/kanna/commit/0a3a405c7da813b3666d22304dbbbe60244ea310))

## [0.95.1](https://github.com/cuongtranba/kanna/compare/v0.95.0...v0.95.1) (2026-06-17)


### Bug Fixes

* **subagent:** resolve delegate_subagent id by id or unambiguous name ([#427](https://github.com/cuongtranba/kanna/issues/427)) ([2d89d39](https://github.com/cuongtranba/kanna/commit/2d89d39d8e561ed3ada3ab7dfd471d9e9dd48663))

## [0.95.0](https://github.com/cuongtranba/kanna/compare/v0.94.1...v0.95.0) (2026-06-17)


### Features

* **agent:** label stack projects in the Claude system prompt ([#425](https://github.com/cuongtranba/kanna/issues/425)) ([a43e805](https://github.com/cuongtranba/kanna/commit/a43e80556b5e283835e35c23d0a7a3f2439c8b7f))

## [0.94.1](https://github.com/cuongtranba/kanna/compare/v0.94.0...v0.94.1) (2026-06-16)


### Bug Fixes

* **agent:** mirror PTY OAuth-pool account info in SDK driver ([#422](https://github.com/cuongtranba/kanna/issues/422)) ([ca347be](https://github.com/cuongtranba/kanna/commit/ca347beaf16e279a8a307c4415085d08fba93825))
* **agent:** swallow SDK interrupt tail error on cancel ([#424](https://github.com/cuongtranba/kanna/issues/424)) ([dfc52a6](https://github.com/cuongtranba/kanna/commit/dfc52a6fa18e2136c1640689d72dc50dd0e49c59))

## [0.94.0](https://github.com/cuongtranba/kanna/compare/v0.93.0...v0.94.0) (2026-06-16)


### Features

* **subagent:** add run_in_background delegation mode ([#420](https://github.com/cuongtranba/kanna/issues/420)) ([a10fc89](https://github.com/cuongtranba/kanna/commit/a10fc893847fae90613a20016805b3287acb0ce1))

## [0.93.0](https://github.com/cuongtranba/kanna/compare/v0.92.3...v0.93.0) (2026-06-16)


### Features

* SDK↔PTY driver feature parity (keep-alive subagents, workflow panel) ([#418](https://github.com/cuongtranba/kanna/issues/418)) ([1742464](https://github.com/cuongtranba/kanna/commit/1742464a114611459be90f04dcb5be7e69da84e8))

## [0.92.3](https://github.com/cuongtranba/kanna/compare/v0.92.2...v0.92.3) (2026-06-12)


### Bug Fixes

* **local-projects:** enable vertical scroll when projects overflow viewport ([#416](https://github.com/cuongtranba/kanna/issues/416)) ([bb721b7](https://github.com/cuongtranba/kanna/commit/bb721b7c038b0ec1c302856bc90053fc5d57ef5b))

## [0.92.2](https://github.com/cuongtranba/kanna/compare/v0.92.1...v0.92.2) (2026-06-12)


### Bug Fixes

* **test:** register happy-dom in preload so Radix portals render deterministically ([#414](https://github.com/cuongtranba/kanna/issues/414)) ([5981875](https://github.com/cuongtranba/kanna/commit/59818753912c2494c0af0437ddde0010f44c824c))

## [0.92.1](https://github.com/cuongtranba/kanna/compare/v0.92.0...v0.92.1) (2026-06-11)


### Bug Fixes

* **claude-pty:** detect turn end via stop_reason — CLI ≥2.1.x writes no system rows ([#411](https://github.com/cuongtranba/kanna/issues/411)) ([8889806](https://github.com/cuongtranba/kanna/commit/888980683922b4bd5546d4354db4b4b37b3d74dd))

## [0.92.0](https://github.com/cuongtranba/kanna/compare/v0.91.0...v0.92.0) (2026-06-09)


### Features

* **models:** add Claude Fable 5 to the Claude provider catalog ([#409](https://github.com/cuongtranba/kanna/issues/409)) ([ffd106f](https://github.com/cuongtranba/kanna/commit/ffd106ffc8d1e3da3a27f440b67d31a1c6a63480))


### Bug Fixes

* **chat-ui:** keep subagent message text selectable ([#407](https://github.com/cuongtranba/kanna/issues/407)) ([73f8121](https://github.com/cuongtranba/kanna/commit/73f8121bc26f83bd42a8e90397f5e7961ad519b0))

## [0.91.0](https://github.com/cuongtranba/kanna/compare/v0.90.1...v0.91.0) (2026-06-08)


### Features

* **subagent:** per-subagent folder restriction (workingDir + allowedPaths) ([#404](https://github.com/cuongtranba/kanna/issues/404)) ([f4e5af3](https://github.com/cuongtranba/kanna/commit/f4e5af39ff7f4a40901781c7e83a71f613be1b35))


### Bug Fixes

* **mobile:** left-edge swipe opens sidebar instead of going back ([#406](https://github.com/cuongtranba/kanna/issues/406)) ([cfe4452](https://github.com/cuongtranba/kanna/commit/cfe445222ff79412d041ecebc6e0e9ba25b9fcd6))

## [0.90.1](https://github.com/cuongtranba/kanna/compare/v0.90.0...v0.90.1) (2026-06-08)


### Bug Fixes

* **compact:** finalize PTY proactive /compact turn on compact_boundary ([#402](https://github.com/cuongtranba/kanna/issues/402)) ([653c8f5](https://github.com/cuongtranba/kanna/commit/653c8f55cc7934938b7a84d880c8d64efc9f1c64))

## [0.90.0](https://github.com/cuongtranba/kanna/compare/v0.89.0...v0.90.0) (2026-06-07)


### Features

* **transcript:** expandable nested child transcript for native Agent calls ([174d011](https://github.com/cuongtranba/kanna/commit/174d011083f76b04dd29fc1fcf0bc30c32fe0333))
* **transcript:** expandable nested child transcript for native Agent calls ([7a504f0](https://github.com/cuongtranba/kanna/commit/7a504f0a6862354c06cc6b8d833bf6143b97df59))
* **transcript:** summary card for native Agent subagent tool calls ([69a44a2](https://github.com/cuongtranba/kanna/commit/69a44a25cc35257390c6ffe180b848cd3eb1158b))
* **transcript:** summary card for native Agent subagent tool calls ([dff35c0](https://github.com/cuongtranba/kanna/commit/dff35c0277687e2bd27cef2ac15956c36da72a66))


### Bug Fixes

* **pty:** gate follow-up prompt on TUI-ready to stop silent hang ([#401](https://github.com/cuongtranba/kanna/issues/401)) ([50bcf85](https://github.com/cuongtranba/kanna/commit/50bcf85ec965ee42931fdc39604f6e18f058c8fb))
* **tool-callback:** dedup duplicate AskUserQuestion prompts on long wait ([46c4dac](https://github.com/cuongtranba/kanna/commit/46c4dacdbccd99ad4a819f1c908ea02cb1dda5ef))
* **tool-callback:** dedup duplicate AskUserQuestion prompts on long wait ([6f7c0cb](https://github.com/cuongtranba/kanna/commit/6f7c0cb245bb1a724a2ae65e7f31ad201167cfd3))

## [0.89.0](https://github.com/cuongtranba/kanna/compare/v0.88.1...v0.89.0) (2026-06-07)


### Features

* **transcript:** surface Claude thinking blocks as assistant_thinking ([61b9f16](https://github.com/cuongtranba/kanna/commit/61b9f1613db287353ce4e94129c0bd4781668bb1))
* **transcript:** surface Claude thinking blocks as assistant_thinking ([43860b9](https://github.com/cuongtranba/kanna/commit/43860b93ec118cd0f1b9576cfac7a7cc73861812))


### Bug Fixes

* **transcript:** drop synthetic 'No response requested.' + surface Usage-Policy refusals ([#394](https://github.com/cuongtranba/kanna/issues/394)) ([07df860](https://github.com/cuongtranba/kanna/commit/07df8607af541309e7421a94e391a15fbe18f946))
* **workflow-watch:** poll fallback for missed parent-arm FSEvents ([7f69c20](https://github.com/cuongtranba/kanna/commit/7f69c20d0ddeacfc94da12bcfdc907250221b36c))

## [0.88.1](https://github.com/cuongtranba/kanna/compare/v0.88.0...v0.88.1) (2026-06-07)


### Bug Fixes

* **claude-pty:** follow transcript with pure tail-poll, drop fs.watch ([#392](https://github.com/cuongtranba/kanna/issues/392)) ([1b6f3f2](https://github.com/cuongtranba/kanna/commit/1b6f3f2cd2b62e1a219fe6525a3ac69494eee03e))

## [0.88.0](https://github.com/cuongtranba/kanna/compare/v0.87.0...v0.88.0) (2026-06-06)


### Features

* **chat-ui:** show home-relative cwd + branch in navbar label ([#388](https://github.com/cuongtranba/kanna/issues/388)) ([74d080a](https://github.com/cuongtranba/kanna/commit/74d080a04325e488ec24633d456e6d6761c35a06))
* **pty:** surface live Claude TUI spinner status in chat header ([#389](https://github.com/cuongtranba/kanna/issues/389)) ([ac3b107](https://github.com/cuongtranba/kanna/commit/ac3b1079a3e593a8d215e03c680878b5191f3c34))

## [0.87.0](https://github.com/cuongtranba/kanna/compare/v0.86.0...v0.87.0) (2026-06-06)


### Features

* **pty:** surface loaded CLAUDE.md / rule files in transcript ([#386](https://github.com/cuongtranba/kanna/issues/386)) ([5d4cc52](https://github.com/cuongtranba/kanna/commit/5d4cc527bb19d63aec02ff076614c9eb51a88887))


### Bug Fixes

* **event-store:** coalesce context_window_updated in live window ([#387](https://github.com/cuongtranba/kanna/issues/387)) ([3f49d69](https://github.com/cuongtranba/kanna/commit/3f49d695e3dd7436b1fe858db0e13d5838c6c495))
* import Claude session titles ([#383](https://github.com/cuongtranba/kanna/issues/383)) ([b7e69c1](https://github.com/cuongtranba/kanna/commit/b7e69c18a5f6b91acc1d4ae0869105a5012a9abf))

## [0.86.0](https://github.com/cuongtranba/kanna/compare/v0.85.2...v0.86.0) (2026-06-05)


### Features

* **messages:** always render file card for local file links ([#377](https://github.com/cuongtranba/kanna/issues/377)) ([e864cc6](https://github.com/cuongtranba/kanna/commit/e864cc66726c00a9bb9b5892e9aeedd026268a54))


### Bug Fixes

* **chat-ui:** make composer toolbar tappable on mobile ([#378](https://github.com/cuongtranba/kanna/issues/378)) ([73f1fd4](https://github.com/cuongtranba/kanna/commit/73f1fd40e655086c42cdb20bbf1d205c41003eb1))

## [0.85.2](https://github.com/cuongtranba/kanna/compare/v0.85.1...v0.85.2) (2026-06-04)


### Bug Fixes

* **pty:** keep session warm while a background Bash task is pending ([#379](https://github.com/cuongtranba/kanna/issues/379)) ([3652234](https://github.com/cuongtranba/kanna/commit/36522341ce9b6d8849f7f9e12b8696fa72f69055))
* **workflow:** stop pending_workflow harvest wake re-arming forever ([#381](https://github.com/cuongtranba/kanna/issues/381)) ([5110cbc](https://github.com/cuongtranba/kanna/commit/5110cbc261e50dad1be267ea00ac8be2b883615c))

## [0.85.1](https://github.com/cuongtranba/kanna/compare/v0.85.0...v0.85.1) (2026-06-04)


### Bug Fixes

* **pty:** stop re-spawn from leaking an invisible PTY child ([#375](https://github.com/cuongtranba/kanna/issues/375)) ([a6fdbb0](https://github.com/cuongtranba/kanna/commit/a6fdbb0d54809ea21efd7d33c98b26bcc178e293))

## [0.85.0](https://github.com/cuongtranba/kanna/compare/v0.84.1...v0.85.0) (2026-06-04)


### Features

* **workflow:** richer per-agent journal detail in drill-in ([#372](https://github.com/cuongtranba/kanna/issues/372)) ([8d27627](https://github.com/cuongtranba/kanna/commit/8d27627e64ef02839accc8cb5781ced6a70e20c3))


### Bug Fixes

* **transcript:** stop rendering benign synthetic turn-end markers as API errors ([#374](https://github.com/cuongtranba/kanna/issues/374)) ([6206239](https://github.com/cuongtranba/kanna/commit/62062395f4d12da847b0a9481a70dc465171e728))

## [0.84.1](https://github.com/cuongtranba/kanna/compare/v0.84.0...v0.84.1) (2026-06-04)


### Bug Fixes

* **workflow:** surface a live re-run that reused a crashed run's runId ([#370](https://github.com/cuongtranba/kanna/issues/370)) ([bef730e](https://github.com/cuongtranba/kanna/commit/bef730e864bc03e6e029822e76d1e6f2d036c27e))

## [0.84.0](https://github.com/cuongtranba/kanna/compare/v0.83.1...v0.84.0) (2026-06-04)


### Features

* **workflow:** live per-agent detail for running runs (journal.jsonl) ([#367](https://github.com/cuongtranba/kanna/issues/367)) ([5ac6975](https://github.com/cuongtranba/kanna/commit/5ac6975bb347287e86a078658bc55357b218b0e7))


### Bug Fixes

* **sidebar:** make collapse-all chip a real affordance with semantic icon ([#369](https://github.com/cuongtranba/kanna/issues/369)) ([92cc071](https://github.com/cuongtranba/kanna/commit/92cc07127464e1e68edf5e3cdfa3d4e9a29a0ffa))

## [0.83.1](https://github.com/cuongtranba/kanna/compare/v0.83.0...v0.83.1) (2026-06-03)


### Bug Fixes

* **workflow:** getRun returns synthetic running run (drill-in no longer flickers) ([#365](https://github.com/cuongtranba/kanna/issues/365)) ([243f8fd](https://github.com/cuongtranba/kanna/commit/243f8fd55bfe17efeec8389de7f5677f0c27b7ee))

## [0.83.0](https://github.com/cuongtranba/kanna/compare/v0.82.2...v0.83.0) (2026-06-03)


### Features

* **workflow:** show in-flight runs as running in the status panel ([#363](https://github.com/cuongtranba/kanna/issues/363)) ([be3933d](https://github.com/cuongtranba/kanna/commit/be3933d879fa8a67cc7f660e3f1402d5d29a27f8))

## [0.82.2](https://github.com/cuongtranba/kanna/compare/v0.82.1...v0.82.2) (2026-06-03)


### Bug Fixes

* **agent:** real workflow liveness via live run dir (corrects [#359](https://github.com/cuongtranba/kanna/issues/359) no-op) ([#361](https://github.com/cuongtranba/kanna/issues/361)) ([9707062](https://github.com/cuongtranba/kanna/commit/970706234ce75915d16e8f6f992449535391ae07))

## [0.82.1](https://github.com/cuongtranba/kanna/compare/v0.82.0...v0.82.1) (2026-06-03)


### Bug Fixes

* **agent:** keep PTY session alive while a background workflow is running ([#359](https://github.com/cuongtranba/kanna/issues/359)) ([8e7af80](https://github.com/cuongtranba/kanna/commit/8e7af80ee3b1fff0249bd7f4226d659e7ccaa281))

## [0.82.0](https://github.com/cuongtranba/kanna/compare/v0.81.3...v0.82.0) (2026-06-03)


### Features

* Kanna-owned agent self-scheduled wake (ScheduleWakeup + pending-workflow harvest) ([#357](https://github.com/cuongtranba/kanna/issues/357)) ([51fd6fa](https://github.com/cuongtranba/kanna/commit/51fd6fafcf9bdf0c66e5fa823545e3d715c5d60d))
* workflow status panel (PTY disk-watch) ([#358](https://github.com/cuongtranba/kanna/issues/358)) ([1ab36a2](https://github.com/cuongtranba/kanna/commit/1ab36a2c3fcde805c8369baf882d3b7cc3611038))


### Bug Fixes

* **chat-ui:** prevent composer toolbar / token readout overlap ([#354](https://github.com/cuongtranba/kanna/issues/354)) ([1e429b6](https://github.com/cuongtranba/kanna/commit/1e429b69ce122418dc364337fcb9c48dc00f7a7e))
* **sidebar:** pin collapse-all toggle above scroll list ([#356](https://github.com/cuongtranba/kanna/issues/356)) ([abdb32b](https://github.com/cuongtranba/kanna/commit/abdb32b2c3195ba0146da0c66e0db6a85208a0d7))

## [0.81.3](https://github.com/cuongtranba/kanna/compare/v0.81.2...v0.81.3) (2026-06-03)


### Bug Fixes

* **chat-ui:** align session token readout with flat toolbar ([#349](https://github.com/cuongtranba/kanna/issues/349)) ([53a8e98](https://github.com/cuongtranba/kanna/commit/53a8e986207b2c30d74373634de4a3a4d0767174))
* **mcp:** forward customMcpServers through agent settings view ([#353](https://github.com/cuongtranba/kanna/issues/353)) ([7efa965](https://github.com/cuongtranba/kanna/commit/7efa965b8f889cad7537a4aa51c66f751dbf1292))
* **mcp:** keep loopback MCP transport alive across idle gaps ([#351](https://github.com/cuongtranba/kanna/issues/351)) ([22f8bec](https://github.com/cuongtranba/kanna/commit/22f8bec92e6dafdbaeeaaa58ff7f200d3f95900c))
* **pty:** cannot fork PTY-created conversations (session id collision) ([#352](https://github.com/cuongtranba/kanna/issues/352)) ([4b3852e](https://github.com/cuongtranba/kanna/commit/4b3852e22b7f10074ab6998ad4d981748e9020e9))

## [0.81.2](https://github.com/cuongtranba/kanna/compare/v0.81.1...v0.81.2) (2026-06-02)


### Bug Fixes

* **share:** make share page scroll on overflow (mobile-safe) ([#347](https://github.com/cuongtranba/kanna/issues/347)) ([539b8e8](https://github.com/cuongtranba/kanna/commit/539b8e84fc9b83154f18a429bbc2a5f8e266d6c8))

## [0.81.1](https://github.com/cuongtranba/kanna/compare/v0.81.0...v0.81.1) (2026-06-02)


### Bug Fixes

* **chat-ui:** keep session token pill visible on mobile ([#345](https://github.com/cuongtranba/kanna/issues/345)) ([3f5b30e](https://github.com/cuongtranba/kanna/commit/3f5b30e906096c5311088c70bf0e661e92def738))
* **pty:** read assistant usage from nested message.usage ([#344](https://github.com/cuongtranba/kanna/issues/344)) ([c387112](https://github.com/cuongtranba/kanna/commit/c387112ec7b715daebf9f34245b2dc584ba08a9c))

## [0.81.0](https://github.com/cuongtranba/kanna/compare/v0.80.0...v0.81.0) (2026-06-01)


### Features

* **chat-ui:** show session token total pill in composer ([#341](https://github.com/cuongtranba/kanna/issues/341)) ([23872d9](https://github.com/cuongtranba/kanna/commit/23872d99ee48539340f51ada184b8cd679690997))


### Bug Fixes

* **tool-callback:** live broadcast + stop cancel-on-rotation + drop ask timeout ([#343](https://github.com/cuongtranba/kanna/issues/343)) ([0af2ff8](https://github.com/cuongtranba/kanna/commit/0af2ff837b4e0a575af57d18d281898a5872205e))

## [0.80.0](https://github.com/cuongtranba/kanna/compare/v0.79.0...v0.80.0) (2026-05-31)


### Features

* **transcript:** anchor subagent runs under their delegate_subagent call ([#339](https://github.com/cuongtranba/kanna/issues/339)) ([8e5e445](https://github.com/cuongtranba/kanna/commit/8e5e4451c31f7bf625e2c4200791c03d2002ea66))

## [0.79.0](https://github.com/cuongtranba/kanna/compare/v0.78.0...v0.79.0) (2026-05-30)


### Features

* **subagent:** keep-alive multi-turn PTY sessions ([#338](https://github.com/cuongtranba/kanna/issues/338)) ([deb412b](https://github.com/cuongtranba/kanna/commit/deb412b2c321899375e235a1c4e6adff90235ac2))


### Bug Fixes

* **pty:** deliver subagent prompt via MCP channel push (fail-fast) ([#333](https://github.com/cuongtranba/kanna/issues/333)) ([c93afc3](https://github.com/cuongtranba/kanna/commit/c93afc35a14d710b7bd2c8814e03323901e6c879))

## [0.78.0](https://github.com/cuongtranba/kanna/compare/v0.77.3...v0.78.0) (2026-05-29)


### Features

* **models:** add claude-opus-4-8 to provider catalog ([#335](https://github.com/cuongtranba/kanna/issues/335)) ([8d36fdb](https://github.com/cuongtranba/kanna/commit/8d36fdb392561bfcd91534a168aaa0bd4e16cd34))

## [0.77.3](https://github.com/cuongtranba/kanna/compare/v0.77.2...v0.77.3) (2026-05-28)


### Bug Fixes

* **file-preview:** bound scroll region inside dialog for long content ([#330](https://github.com/cuongtranba/kanna/issues/330)) ([5d12c76](https://github.com/cuongtranba/kanna/commit/5d12c76d83d0c19384ec8bacafda6ffe8099a36e))
* **pty:** ignore sidechain + background auto-wake lines in transcript parser ([#332](https://github.com/cuongtranba/kanna/issues/332)) ([216392b](https://github.com/cuongtranba/kanna/commit/216392b5ae8175682ed8ae11a083d4fb4cf51a75))
* **share:** style share-view with Tailwind + shared markdown components ([#327](https://github.com/cuongtranba/kanna/issues/327)) ([3305bb3](https://github.com/cuongtranba/kanna/commit/3305bb3291a02676c54b88c49eda65c3aec5d44a))
* **ui:** surface question header + chosen option description in ask-user-question card ([#329](https://github.com/cuongtranba/kanna/issues/329)) ([fd9acb4](https://github.com/cuongtranba/kanna/commit/fd9acb4d265a2f3c071e7b2e91feb056e8033645))

## [0.77.2](https://github.com/cuongtranba/kanna/compare/v0.77.1...v0.77.2) (2026-05-25)


### Bug Fixes

* **share:** popover trigger + share-view rendering ([#325](https://github.com/cuongtranba/kanna/issues/325)) ([fd896ff](https://github.com/cuongtranba/kanna/commit/fd896ffcc574f649c1815b40e635e0bddcc89ec3))

## [0.77.1](https://github.com/cuongtranba/kanna/compare/v0.77.0...v0.77.1) (2026-05-25)


### Bug Fixes

* **share:** include kind discriminant in share.* ws responses ([#323](https://github.com/cuongtranba/kanna/issues/323)) ([a115854](https://github.com/cuongtranba/kanna/commit/a1158541b42813fc675543179442230d63710a67))

## [0.77.0](https://github.com/cuongtranba/kanna/compare/v0.76.0...v0.77.0) (2026-05-25)


### Features

* **share:** derive share URL from request origin, drop tunnel gate ([#321](https://github.com/cuongtranba/kanna/issues/321)) ([24599e9](https://github.com/cuongtranba/kanna/commit/24599e9b12118c623c6730ba65244f5017ea18cd))

## [0.76.0](https://github.com/cuongtranba/kanna/compare/v0.75.0...v0.76.0) (2026-05-24)


### Features

* **share:** read-only public session share ([#318](https://github.com/cuongtranba/kanna/issues/318)) ([c7a7245](https://github.com/cuongtranba/kanna/commit/c7a7245fcd21cc869c352c8a9a7d88b5a8749784))

## [0.75.0](https://github.com/cuongtranba/kanna/compare/v0.74.0...v0.75.0) (2026-05-24)


### Features

* **pty:** realtime memory tracking in live status panel ([#316](https://github.com/cuongtranba/kanna/issues/316)) ([8148302](https://github.com/cuongtranba/kanna/commit/814830259868c93183418de32af5ed9b031c2b2d))

## [0.74.0](https://github.com/cuongtranba/kanna/compare/v0.73.1...v0.74.0) (2026-05-23)


### Features

* **pty:** hide exited instances from status panel + TTL prune ([#313](https://github.com/cuongtranba/kanna/issues/313)) ([2efb78e](https://github.com/cuongtranba/kanna/commit/2efb78e54012b6ecd055a1f2570b704024dfaab2))
* remove background tasks panel and related code ([#315](https://github.com/cuongtranba/kanna/issues/315)) ([a59079c](https://github.com/cuongtranba/kanna/commit/a59079c937c72e1e39c8d16b5b11dda0032cd5dd))

## [0.73.1](https://github.com/cuongtranba/kanna/compare/v0.73.0...v0.73.1) (2026-05-23)


### Bug Fixes

* **pty:** bound transcript poll + quiet-period TUI ready gate ([#311](https://github.com/cuongtranba/kanna/issues/311)) ([e4b3bed](https://github.com/cuongtranba/kanna/commit/e4b3bed6ccafb8ecdacdac4bbd852b852b3caf0e))

## [0.73.0](https://github.com/cuongtranba/kanna/compare/v0.72.0...v0.73.0) (2026-05-23)


### Features

* **pty:** live status panel + cancel/kill actions ([#309](https://github.com/cuongtranba/kanna/issues/309)) ([e077d7a](https://github.com/cuongtranba/kanna/commit/e077d7a86639a8f9d60183f3ac26421757e465ec))

## [0.72.0](https://github.com/cuongtranba/kanna/compare/v0.71.0...v0.72.0) (2026-05-23)


### Features

* **mobile:** swipe to open/close sidebar ([#306](https://github.com/cuongtranba/kanna/issues/306)) ([3000d58](https://github.com/cuongtranba/kanna/commit/3000d589f4aadb9071f868be4af4abd65cd76f83))

## [0.71.0](https://github.com/cuongtranba/kanna/compare/v0.70.0...v0.71.0) (2026-05-23)


### Features

* custom MCP servers in settings (SDK + PTY) ([#282](https://github.com/cuongtranba/kanna/issues/282)) ([996b732](https://github.com/cuongtranba/kanna/commit/996b732d6fffdaf42e07afe7ee513d7995813300))
* **lint:** ban side-effect imports in src/shared and src/client ([#283](https://github.com/cuongtranba/kanna/issues/283)) ([c5d6934](https://github.com/cuongtranba/kanna/commit/c5d69342fe6e96dec05a829c93a424743792ad48))
* **lint:** catch DB construction, process.exit, process.env in pure layers ([#286](https://github.com/cuongtranba/kanna/issues/286)) ([8977d83](https://github.com/cuongtranba/kanna/commit/8977d83caa1139394b933d2e6b726ec0ad257905))
* **lint:** ratchet side-effect call sites in src/server (warn + lower-only baseline) ([#287](https://github.com/cuongtranba/kanna/issues/287)) ([9ec4c7e](https://github.com/cuongtranba/kanna/commit/9ec4c7e528f200b69336bb21721d7067ca8fbe44))


### Bug Fixes

* **file-preview:** restore scroll inside @-triggered file sheet ([#305](https://github.com/cuongtranba/kanna/issues/305)) ([c388e5a](https://github.com/cuongtranba/kanna/commit/c388e5a06976f71d2b6579a5eebf8529f5f00f64))
* **oauth-pool:** keep "In use" badge on single line ([#278](https://github.com/cuongtranba/kanna/issues/278)) ([4aa2aa8](https://github.com/cuongtranba/kanna/commit/4aa2aa8d2a288ba588c665fa277989ac129ffcda))
* point the dynamic import at `./terminal-pid-registry.adapter`. ([54270c6](https://github.com/cuongtranba/kanna/commit/54270c63ebab9d1aa550818d3cddc65784d6362a))
* **settings:** forward globalPromptAppend to agent spawn ([#281](https://github.com/cuongtranba/kanna/issues/281)) ([37e9fbd](https://github.com/cuongtranba/kanna/commit/37e9fbdb56766604bf7496f43eca0b7fb9569fba))
* **test:** update dynamic import after terminal-pid-registry rename ([#291](https://github.com/cuongtranba/kanna/issues/291)) ([54270c6](https://github.com/cuongtranba/kanna/commit/54270c63ebab9d1aa550818d3cddc65784d6362a))

## [0.70.0](https://github.com/cuongtranba/kanna/compare/v0.69.0...v0.70.0) (2026-05-22)


### Features

* **transcript:** syntax-highlight fenced code blocks in chat messages ([#276](https://github.com/cuongtranba/kanna/issues/276)) ([f966b56](https://github.com/cuongtranba/kanna/commit/f966b560dc4a5081d3c54fcd7019a6476c1a523c))

## [0.69.0](https://github.com/cuongtranba/kanna/compare/v0.68.1...v0.69.0) (2026-05-22)


### Features

* **oauth-pool:** per-token concurrency cap (share OAuth across chats) ([#275](https://github.com/cuongtranba/kanna/issues/275)) ([9fdbfdd](https://github.com/cuongtranba/kanna/commit/9fdbfdd142130aa032c4a0b842420e3cbc9772af))
* **transcript:** render Claude CLI synthetic API errors as dedicated entry kind ([#273](https://github.com/cuongtranba/kanna/issues/273)) ([b2b1585](https://github.com/cuongtranba/kanna/commit/b2b158517f03c0be2f0993c2070db90745442e49))

## [0.68.1](https://github.com/cuongtranba/kanna/compare/v0.68.0...v0.68.1) (2026-05-21)


### Bug Fixes

* **claude-pty:** PID registry JSONL discovery + cross-talk hardening ([#271](https://github.com/cuongtranba/kanna/issues/271)) ([9b5bbf8](https://github.com/cuongtranba/kanna/commit/9b5bbf87ff672be45ebd533c4119f5bc787c3f50))
* **cli-supervisor:** skip self-update after UI-triggered restart so rollback sticks ([#269](https://github.com/cuongtranba/kanna/issues/269)) ([91d1415](https://github.com/cuongtranba/kanna/commit/91d141510917add042c13a9995b9cd17674ff57c))

## [0.68.0](https://github.com/cuongtranba/kanna/compare/v0.67.0...v0.68.0) (2026-05-21)


### ⚠ BREAKING CHANGES

* **claude-pty:** Shannon-style TUI transport — drop --print, tail transcript JSONL ([#261](https://github.com/cuongtranba/kanna/issues/261))

### Features

* **claude-pty:** on-disk pid registry to reap crash orphans on next boot ([#267](https://github.com/cuongtranba/kanna/issues/267)) ([1817cde](https://github.com/cuongtranba/kanna/commit/1817cde883b2a5ad992d359a22be682ba134850c))
* **claude-pty:** plan-mode exit via Shift+Tab (F1) + getSupportedCommands live list (F2) ([#262](https://github.com/cuongtranba/kanna/issues/262)) ([5d941a5](https://github.com/cuongtranba/kanna/commit/5d941a574f8686701ad87554ece7bbe9167ada1b))
* **claude-pty:** Shannon-style TUI transport — drop --print, tail transcript JSONL ([#261](https://github.com/cuongtranba/kanna/issues/261)) ([273386c](https://github.com/cuongtranba/kanna/commit/273386cdb8d63803bc863f0ebfcf26b208e84ed9))
* **messages:** mask OAuth key as primary AccountInfo identifier ([#257](https://github.com/cuongtranba/kanna/issues/257)) ([d91f880](https://github.com/cuongtranba/kanna/commit/d91f880747ccad444cbc04c8bf970f412d773a40))
* **notice-banner:** extract reusable shell notice primitive ([#256](https://github.com/cuongtranba/kanna/issues/256)) ([1d1539e](https://github.com/cuongtranba/kanna/commit/1d1539e300a094b98b7e71a805759ae35f37d216))
* **settings:** add global prompt append for Claude + Codex turns ([#260](https://github.com/cuongtranba/kanna/issues/260)) ([f700d08](https://github.com/cuongtranba/kanna/commit/f700d085cd1d60249d582411a449ed25e14288f5))


### Bug Fixes

* **claude-pty, subagent:** adaptive paste-commit wait + clear stale cancel on new turn ([#265](https://github.com/cuongtranba/kanna/issues/265)) ([0782da4](https://github.com/cuongtranba/kanna/commit/0782da4bac0a30b03f2e4b1d7565c8d71204a3bd))
* **claude-pty:** fail-close hung turns on stream-end + add lifecycle trace logs ([#268](https://github.com/cuongtranba/kanna/issues/268)) ([b321973](https://github.com/cuongtranba/kanna/commit/b3219739b0c81afa864c4f006fc6b4e5dda94889))
* **claude-pty:** multi-line paste submit + mtime-floor JSONL discovery ([#264](https://github.com/cuongtranba/kanna/issues/264)) ([d9d9052](https://github.com/cuongtranba/kanna/commit/d9d905207929351df42c33d512f586337895a952))
* **claude-pty:** plug PTY resource leaks + harden graceful shutdown ([#266](https://github.com/cuongtranba/kanna/issues/266)) ([2dd5a16](https://github.com/cuongtranba/kanna/commit/2dd5a1625157896a4fb60ec67049b3a59969aded))
* **claude-pty:** TUI prompt submission, turn-end marker, deterministic JSONL path ([#263](https://github.com/cuongtranba/kanna/issues/263)) ([57aa777](https://github.com/cuongtranba/kanna/commit/57aa77703f31ae9940f3c655e4d7bee7d1c76460))

## [0.67.0](https://github.com/cuongtranba/kanna/compare/v0.66.1...v0.67.0) (2026-05-20)


### Features

* **messages:** surface OAuth key in chat AccountInfoMessage ([#254](https://github.com/cuongtranba/kanna/issues/254)) ([e24ec3e](https://github.com/cuongtranba/kanna/commit/e24ec3e6c2ad96bfd65d12d420b25e26f30042d8))

## [0.66.1](https://github.com/cuongtranba/kanna/compare/v0.66.0...v0.66.1) (2026-05-20)


### Bug Fixes

* **wiki:** editorial home page, WCAG AA gray ramp, Starlight cascade ([#252](https://github.com/cuongtranba/kanna/issues/252)) ([ed2acf3](https://github.com/cuongtranba/kanna/commit/ed2acf32b78ffb417178455e49552553251eaa27))

## [0.66.0](https://github.com/cuongtranba/kanna/compare/v0.65.1...v0.66.0) (2026-05-20)


### Features

* **client:** render &lt;thinking&gt; blocks as collapsible disclosure ([#250](https://github.com/cuongtranba/kanna/issues/250)) ([f91722d](https://github.com/cuongtranba/kanna/commit/f91722d64e640b74f800a6f5f52a5ec5be36926d))
* **wiki:** Kanna documentation site at kanna-wiki.lowbit.link ([#249](https://github.com/cuongtranba/kanna/issues/249)) ([01a86a2](https://github.com/cuongtranba/kanna/commit/01a86a24c33e2af66ada7443373693180a06d040))

## [0.65.1](https://github.com/cuongtranba/kanna/compare/v0.65.0...v0.65.1) (2026-05-19)


### Bug Fixes

* **client:** include subagentRuns in chat-snapshot dedup compare ([#245](https://github.com/cuongtranba/kanna/issues/245)) ([76d7b45](https://github.com/cuongtranba/kanna/commit/76d7b4586d5705234983339996d9f77f52b2e463))
* **oauth-pool:** persist refusal as transcript result entry ([#248](https://github.com/cuongtranba/kanna/issues/248)) ([adbf02d](https://github.com/cuongtranba/kanna/commit/adbf02d8a5f5f5d4ed7c7338117050c0fcf2aad2))

## [0.65.0](https://github.com/cuongtranba/kanna/compare/v0.64.0...v0.65.0) (2026-05-19)


### Features

* **messages:** render mermaid diagrams in transcript markdown ([#242](https://github.com/cuongtranba/kanna/issues/242)) ([c606355](https://github.com/cuongtranba/kanna/commit/c606355c6330175f6ccf170afdc228a90aeea943))


### Bug Fixes

* **event-store:** decouple subagent live progress from global writeChain ([#244](https://github.com/cuongtranba/kanna/issues/244)) ([21ea6e9](https://github.com/cuongtranba/kanna/commit/21ea6e9aefe497fcd66984bbbdbdf1346145faae))

## [0.64.0](https://github.com/cuongtranba/kanna/compare/v0.63.0...v0.64.0) (2026-05-19)


### Features

* **oauth-pool:** name contested chat in token-unavailable refusal ([#235](https://github.com/cuongtranba/kanna/issues/235)) ([eef731b](https://github.com/cuongtranba/kanna/commit/eef731bccd2301aad12bcc6dfa8a32f113a723a8))
* **subagent:** live UI broadcast + pending tool loading state ([#237](https://github.com/cuongtranba/kanna/issues/237)) ([65969ed](https://github.com/cuongtranba/kanna/commit/65969eda3382ae480d1b8e2bf968fdeb26c0d2e5))


### Bug Fixes

* **ui:** align PTY driver banner with floating sidebar chrome ([#239](https://github.com/cuongtranba/kanna/issues/239)) ([855b80d](https://github.com/cuongtranba/kanna/commit/855b80d5221bd0572a1e78ad18ab92c83b62077a))

## [0.63.0](https://github.com/cuongtranba/kanna/compare/v0.62.0...v0.63.0) (2026-05-19)


### Features

* **subagent:** reactive activity label from latest entries ([#231](https://github.com/cuongtranba/kanna/issues/231)) ([08a41a5](https://github.com/cuongtranba/kanna/commit/08a41a58e23642a55b34b3786a1339219a6fe3f8))
* **subagent:** rich activity labels + MCP progress notifications ([#234](https://github.com/cuongtranba/kanna/issues/234)) ([493ef87](https://github.com/cuongtranba/kanna/commit/493ef87e809d09594c210e2f2f52475bef510f82))

## [0.62.0](https://github.com/cuongtranba/kanna/compare/v0.61.5...v0.62.0) (2026-05-19)


### Features

* **ui:** unify AskUserQuestion slide UI across native + pending paths ([#229](https://github.com/cuongtranba/kanna/issues/229)) ([a565506](https://github.com/cuongtranba/kanna/commit/a5655068e415ead2389da36b40c1759f8b0635db))


### Bug Fixes

* **oauth-pool:** stop turn-end release from leaking the rotation pin; OAuth-only PTY auth ([#227](https://github.com/cuongtranba/kanna/issues/227)) ([024e09b](https://github.com/cuongtranba/kanna/commit/024e09be2862fe5c2f7a8ccff1b4a76237626340))

## [0.61.5](https://github.com/cuongtranba/kanna/compare/v0.61.4...v0.61.5) (2026-05-19)


### Bug Fixes

* **tools:** peel MCP CallToolResult envelope when hydrating ask_user_question ([#225](https://github.com/cuongtranba/kanna/issues/225)) ([fc106c1](https://github.com/cuongtranba/kanna/commit/fc106c1f0c4ca369b18493dfc4b56ae3bc1fcc0a))

## [0.61.4](https://github.com/cuongtranba/kanna/compare/v0.61.3...v0.61.4) (2026-05-18)


### Bug Fixes

* **ui:** normalize mcp__kanna__ask_user_question text→question in pending card ([#223](https://github.com/cuongtranba/kanna/issues/223)) ([3610f9b](https://github.com/cuongtranba/kanna/commit/3610f9b2cbf46510d8db0b3910d8a1cd87e07d0b))

## [0.61.3](https://github.com/cuongtranba/kanna/compare/v0.61.2...v0.61.3) (2026-05-18)


### Bug Fixes

* **claude-pty:** SIGINT on stop, drain queue after cancel ([#220](https://github.com/cuongtranba/kanna/issues/220)) ([f5a76ff](https://github.com/cuongtranba/kanna/commit/f5a76ff1d40e956e95a26d818172c19e2b6d436a))
* **tools:** normalize mcp__kanna__ask_user_question text→question field ([#222](https://github.com/cuongtranba/kanna/issues/222)) ([b11741d](https://github.com/cuongtranba/kanna/commit/b11741dbd1ec604adf4f41d8d05a540db04e7747))

## [0.61.2](https://github.com/cuongtranba/kanna/compare/v0.61.1...v0.61.2) (2026-05-18)


### Bug Fixes

* **permission-gate:** force ask for mcp__kanna__ask_user_question / exit_plan_mode ([#217](https://github.com/cuongtranba/kanna/issues/217)) ([941f92f](https://github.com/cuongtranba/kanna/commit/941f92f19f159fba83c07e94abf62d85adb4a438)), closes [#215](https://github.com/cuongtranba/kanna/issues/215)

## [0.61.1](https://github.com/cuongtranba/kanna/compare/v0.61.0...v0.61.1) (2026-05-18)


### Bug Fixes

* **claude-pty:** route AskUserQuestion/ExitPlanMode to UI under PTY ([#216](https://github.com/cuongtranba/kanna/issues/216)) ([2316725](https://github.com/cuongtranba/kanna/commit/2316725845263948761e24d897d5eba5b03bcebb)), closes [#215](https://github.com/cuongtranba/kanna/issues/215)
* **update:** instant overlay + per-button loading for install/rollback/redeploy ([#213](https://github.com/cuongtranba/kanna/issues/213)) ([e2f0801](https://github.com/cuongtranba/kanna/commit/e2f0801810ae12ee704e67d2eb375e8c5f387a24))

## [0.61.0](https://github.com/cuongtranba/kanna/compare/v0.60.0...v0.61.0) (2026-05-18)


### Features

* **codex:** auto-relocate ImageGeneration outputs into project ([#210](https://github.com/cuongtranba/kanna/issues/210)) ([d1fb494](https://github.com/cuongtranba/kanna/commit/d1fb494b664882ec58b9ab39773ab7469f77ed05))


### Bug Fixes

* **settings/subagents:** remove duplicate copy in empty state and list ([#212](https://github.com/cuongtranba/kanna/issues/212)) ([55510cb](https://github.com/cuongtranba/kanna/commit/55510cbc8ef50bf3e62f03e641098d3e0e051450))

## [0.60.0](https://github.com/cuongtranba/kanna/compare/v0.59.0...v0.60.0) (2026-05-18)


### Features

* **ui:** full-app loading overlay during redeploy/update restart ([#207](https://github.com/cuongtranba/kanna/issues/207)) ([c967cf2](https://github.com/cuongtranba/kanna/commit/c967cf21e0b733f06ea2d34f982f8e80ecb96a67))
* **update:** install any release from changelog UI ([#208](https://github.com/cuongtranba/kanna/issues/208)) ([8fd44e9](https://github.com/cuongtranba/kanna/commit/8fd44e9cdf91fe21b8686081b3dbfb38a549ff6b))

## [0.59.0](https://github.com/cuongtranba/kanna/compare/v0.58.0...v0.59.0) (2026-05-18)


### Features

* **subagent:** main agent delegates via mcp__kanna__delegate_subagent ([#205](https://github.com/cuongtranba/kanna/issues/205)) ([47466dc](https://github.com/cuongtranba/kanna/commit/47466dc7aff848baf0fc22d89a14149ee1c30148))
* **ui:** centralize app bootstrap loading state ([#206](https://github.com/cuongtranba/kanna/issues/206)) ([b4ada0e](https://github.com/cuongtranba/kanna/commit/b4ada0ef1504fad5c53471ceecdf016b2127a97b))


### Bug Fixes

* **pty:** close mcp/tmp/tool-callbacks on every exit path ([#201](https://github.com/cuongtranba/kanna/issues/201)) ([26a13b8](https://github.com/cuongtranba/kanna/commit/26a13b8004b93bcafe2803f6ed442cd7e8fc61de))
* **subagent:** inherit parent chat's OAuth-pool reservation ([#204](https://github.com/cuongtranba/kanna/issues/204)) ([007ece2](https://github.com/cuongtranba/kanna/commit/007ece27d2dcf4dc78ede815fd2bd9c0b2d9b79a))

## [0.58.0](https://github.com/cuongtranba/kanna/compare/v0.57.5...v0.58.0) (2026-05-18)


### Features

* **pty:** switch to --print stream-json + trust claude as source of truth ([#200](https://github.com/cuongtranba/kanna/issues/200)) ([ca62112](https://github.com/cuongtranba/kanna/commit/ca621122f39b22609d89782287dbcb8548ff164d))


### Bug Fixes

* **subagent:** close 5 P1 concurrency / routing bugs (B1–B5) ([#199](https://github.com/cuongtranba/kanna/issues/199)) ([0775d69](https://github.com/cuongtranba/kanna/commit/0775d6948b63fc9c8629d97b059381fcf53c805b))
* **subagent:** forward user instruction + scan main reply for mentions ([#196](https://github.com/cuongtranba/kanna/issues/196)) ([0745f78](https://github.com/cuongtranba/kanna/commit/0745f78ac0dd19c153056c1cbec6ee9935e83e1b))

## [0.57.5](https://github.com/cuongtranba/kanna/compare/v0.57.4...v0.57.5) (2026-05-18)


### Bug Fixes

* **server:** allow HEAD on /api/projects/:id/{files,uploads}/*/content ([#194](https://github.com/cuongtranba/kanna/issues/194)) ([330f33a](https://github.com/cuongtranba/kanna/commit/330f33a3adfa00e66889f263c1fa992ef95ddd71))

## [0.57.4](https://github.com/cuongtranba/kanna/compare/v0.57.3...v0.57.4) (2026-05-17)


### Bug Fixes

* **chat-input:** prevent iOS Safari page-jump when tapping file picker ([#192](https://github.com/cuongtranba/kanna/issues/192)) ([e139eb8](https://github.com/cuongtranba/kanna/commit/e139eb83f5044fdc15fa711fd8afa4c4b46f61e4))

## [0.57.3](https://github.com/cuongtranba/kanna/compare/v0.57.2...v0.57.3) (2026-05-17)


### Miscellaneous Chores

* release 0.57.3 to publish reverted baseline to npm ([#190](https://github.com/cuongtranba/kanna/issues/190)) ([5dd8b88](https://github.com/cuongtranba/kanna/commit/5dd8b884921079df6115eef74c2f4f2b1a37f3e7))

## [0.57.2](https://github.com/cuongtranba/kanna/compare/v0.57.1...v0.57.2) (2026-05-17)


### Chores

* bump to 0.57.2 to bypass tag clash with the prior v0.57.1 release (v0.57.1 was reverted in #186 but the git tag still points at the old release commit)

## [0.57.1](https://github.com/cuongtranba/kanna/compare/v0.57.0...v0.57.1) (2026-05-17)


### Bug Fixes

* **chat-input:** prevent iOS Safari page-jump when tapping file picker ([#182](https://github.com/cuongtranba/kanna/issues/182)) ([d8cd8cd](https://github.com/cuongtranba/kanna/commit/d8cd8cdc30de476fdb3e6f3373f3a217c0784708))
* **chat-ui:** clamp Selection back into textarea on iOS keyboard-trackpad drift ([#183](https://github.com/cuongtranba/kanna/issues/183)) ([2b55798](https://github.com/cuongtranba/kanna/commit/2b557987c9d23fcf60b152f125a30f8d77c1be98))


### Reverts

* restore chat input + version to 0.57.0 state ([#186](https://github.com/cuongtranba/kanna/issues/186)) ([cb0495a](https://github.com/cuongtranba/kanna/commit/cb0495aaf94d974a1fdb16689ab8edf89c98d5c0))

## [0.57.0](https://github.com/cuongtranba/kanna/compare/v0.56.4...v0.57.0) (2026-05-17)


### Features

* **pty:** D4 partial — runtime /plan enter via slash command ([#174](https://github.com/cuongtranba/kanna/issues/174)) ([f9ab062](https://github.com/cuongtranba/kanna/commit/f9ab062837d9135e97b31bc584d4d11591ba5bfc))
* **pty:** phase 1 parity wiring (B2 + B5) ([#164](https://github.com/cuongtranba/kanna/issues/164)) ([3781119](https://github.com/cuongtranba/kanna/commit/3781119ae70cf3b754da6f013ef9ac5e8207cc7e))
* **pty:** phase 2 — register kanna MCP server in PTY (B3 + B6) ([#168](https://github.com/cuongtranba/kanna/issues/168)) ([aa37c86](https://github.com/cuongtranba/kanna/commit/aa37c86717cd3d5bb8bd4ea3bd4f798470c7919e))
* **pty:** phase 3 — JSONL event parity (D1 + D2 + D3 + D4) ([#169](https://github.com/cuongtranba/kanna/issues/169)) ([f90384d](https://github.com/cuongtranba/kanna/commit/f90384dee08d457770d00c1505cdb412586a1195))
* **pty:** phase 4 — failure handling parity (B4 + D5 + D7) ([#170](https://github.com/cuongtranba/kanna/issues/170)) ([85a685d](https://github.com/cuongtranba/kanna/commit/85a685d7138609af9a576663a76cd8843e05b31f))
* **pty:** phase 5 — subagent routing + shared prompt + account (D6 + D8 + C1) ([#171](https://github.com/cuongtranba/kanna/issues/171)) ([0fa777d](https://github.com/cuongtranba/kanna/commit/0fa777d7b8f988ed6514f5b47c9211c335e1b3c8))
* **pty:** phase 6 — SDK ↔ PTY equivalence matrix + doc sweep ([#172](https://github.com/cuongtranba/kanna/issues/172)) ([043d82c](https://github.com/cuongtranba/kanna/commit/043d82cf6516752ae707e6272801df2aeb460434))
* **settings:** subagent CRUD UI ([#166](https://github.com/cuongtranba/kanna/issues/166)) ([0f094ab](https://github.com/cuongtranba/kanna/commit/0f094ab7870fb311a84ec17b080923045923fe3a))
* **skills:** add kanna-debug skill for transcript-driven debugging ([f6df21a](https://github.com/cuongtranba/kanna/commit/f6df21afbb27a5c4e41c7ac9b6ae9c7b946a00e6))


### Bug Fixes

* **agent:** preserve rotation reservation in closeClaudeSession ([#179](https://github.com/cuongtranba/kanna/issues/179)) ([102270c](https://github.com/cuongtranba/kanna/commit/102270c7f8e7b934e0ce2a40588a7f9529987224))
* **chat-ui:** prevent iOS cursor-jump during hold-space cursor drag ([#180](https://github.com/cuongtranba/kanna/issues/180)) ([cf28ff0](https://github.com/cuongtranba/kanna/commit/cf28ff0ebf2730d54e306bf1927b1a61848b3b7a))
* **codex:** serve absolute-path generated images via /api/local-file ([#167](https://github.com/cuongtranba/kanna/issues/167)) ([61aa1de](https://github.com/cuongtranba/kanna/commit/61aa1de077404a2009ace01a46043c3d06452eb1))
* **oauth-pool:** TOCTOU-safe hasUsable, ephemeral lease, pure read loop ([#177](https://github.com/cuongtranba/kanna/issues/177)) ([561e074](https://github.com/cuongtranba/kanna/commit/561e074c4a1b313d29036009bc4847d013c72792))
* **pty/preflight:** fail-closed on throw, real invalidateAll, contract-versioned cache, poll vs sleep ([#176](https://github.com/cuongtranba/kanna/issues/176)) ([575011e](https://github.com/cuongtranba/kanna/commit/575011eee6c5ddd957808e489a184d8232a77b5e))
* **pty/preflight:** narrow TOCTOU window by re-verifying binary sha256 before spawn ([#178](https://github.com/cuongtranba/kanna/issues/178)) ([0404680](https://github.com/cuongtranba/kanna/commit/0404680e9a4c148874c075af6ddb697d5bd2c7dc))
* **pty/sandbox:** symlink resolution, glob surfacing, injection + signal ([#175](https://github.com/cuongtranba/kanna/issues/175)) ([378797f](https://github.com/cuongtranba/kanna/commit/378797f5578456410a002b0afc300918df416940))
* **pty:** drop credentials.json requirement when OAuth-pool token supplied ([#173](https://github.com/cuongtranba/kanna/issues/173)) ([6dc8f37](https://github.com/cuongtranba/kanna/commit/6dc8f37e8c3327f77f1a6bc09584b0c4954115b3))

## [0.56.4](https://github.com/cuongtranba/kanna/compare/v0.56.3...v0.56.4) (2026-05-16)


### Bug Fixes

* **chat:** transcript not scrollable on mobile for long conversations ([#159](https://github.com/cuongtranba/kanna/issues/159)) ([22b273b](https://github.com/cuongtranba/kanna/commit/22b273b90301bef85df8c7b02b693c34bea2e4f1))

## [0.56.3](https://github.com/cuongtranba/kanna/compare/v0.56.2...v0.56.3) (2026-05-16)


### Performance Improvements

* **transcript:** stabilize markdown props + memoize message components ([#157](https://github.com/cuongtranba/kanna/issues/157)) ([6ed1531](https://github.com/cuongtranba/kanna/commit/6ed153168686afc6d05fc2f858adcdadbec4209f))

## [0.56.2](https://github.com/cuongtranba/kanna/compare/v0.56.1...v0.56.2) (2026-05-16)


### Bug Fixes

* **chat-preferences:** persist composer state + use providerDefaults for new chat ([#155](https://github.com/cuongtranba/kanna/issues/155)) ([54aa3e0](https://github.com/cuongtranba/kanna/commit/54aa3e0562158d965c80d4426ca90ab6489d2d10))

## [0.56.1](https://github.com/cuongtranba/kanna/compare/v0.56.0...v0.56.1) (2026-05-16)


### Bug Fixes

* **chat-preferences:** refresh new-chat composer when settings change ([#151](https://github.com/cuongtranba/kanna/issues/151)) ([ad7c3ac](https://github.com/cuongtranba/kanna/commit/ad7c3acd91efd437607f4c2617d5969d34d2a4bf))
* **compact:** stop cumulative result.usage leaking into usedTokens ([#152](https://github.com/cuongtranba/kanna/issues/152)) ([3007810](https://github.com/cuongtranba/kanna/commit/30078108852aed9b147479b73cbba04e00271613))

## [0.56.0](https://github.com/cuongtranba/kanna/compare/v0.55.3...v0.56.0) (2026-05-16)


### Features

* **file-preview:** mobile-first universal file preview sheet ([#143](https://github.com/cuongtranba/kanna/issues/143)) ([181e60a](https://github.com/cuongtranba/kanna/commit/181e60aca9877815da7fb95b84a9183889a593cd))


### Bug Fixes

* **agent:** recreate activeTurn on late canUseTool from SDK self-resume ([#148](https://github.com/cuongtranba/kanna/issues/148)) ([4114fc7](https://github.com/cuongtranba/kanna/commit/4114fc7c99944ee0e0f11a4dc8b5e4140d3c7a88))

## [0.55.3](https://github.com/cuongtranba/kanna/compare/v0.55.2...v0.55.3) (2026-05-16)


### Bug Fixes

* **server:** dispose fs.watch managers before fallible shutdown awaits ([#146](https://github.com/cuongtranba/kanna/issues/146)) ([9460481](https://github.com/cuongtranba/kanna/commit/9460481145898b469605d4fd687b05dc6f242121))

## [0.55.2](https://github.com/cuongtranba/kanna/compare/v0.55.1...v0.55.2) (2026-05-16)


### Bug Fixes

* **test:** dispose AppSettingsManager FSWatchers via centralized afterEach ([#144](https://github.com/cuongtranba/kanna/issues/144)) ([9b7c0be](https://github.com/cuongtranba/kanna/commit/9b7c0be4717167b1c5208db63c8a2c172fe6f91f))

## [0.55.1](https://github.com/cuongtranba/kanna/compare/v0.55.0...v0.55.1) (2026-05-16)


### Bug Fixes

* **ci:diag:** capture stuck-process stack when bun test hangs ([#141](https://github.com/cuongtranba/kanna/issues/141)) ([4d83e9c](https://github.com/cuongtranba/kanna/commit/4d83e9cc25cd519aef38e522ca353f9287ad858b))

## [0.55.0](https://github.com/cuongtranba/kanna/compare/v0.54.0...v0.55.0) (2026-05-16)


### Features

* **claude-pty:** P7 — driver toggle, lifecycle, sidebar badges, per-chat permissions ([#135](https://github.com/cuongtranba/kanna/issues/135)) ([1742ea7](https://github.com/cuongtranba/kanna/commit/1742ea775e419adfb43f01514557e6fc57241529))


### Bug Fixes

* **chat:** seed composer provider from server snapshot on session reload ([#137](https://github.com/cuongtranba/kanna/issues/137)) ([9019c50](https://github.com/cuongtranba/kanna/commit/9019c509786b13153680dbd2342c39db46b17d06))
* **chat:** server-authoritative routing kills duplicate queued bubble ([#136](https://github.com/cuongtranba/kanna/issues/136)) ([5354454](https://github.com/cuongtranba/kanna/commit/535445437a7d08dde652c2b39b9a91bf71755bd8))
* **codex:** render ImageGeneration inline with project URL and populated prompt ([#132](https://github.com/cuongtranba/kanna/issues/132)) ([a9d4c39](https://github.com/cuongtranba/kanna/commit/a9d4c3911729984201b498acce32eead1f5263d2))
* **compact:** persist proactive-compact circuit breaker + harden audit gaps ([#139](https://github.com/cuongtranba/kanna/issues/139)) ([81ed65b](https://github.com/cuongtranba/kanna/commit/81ed65b3db05a96134d4335ad2b32a56f48cb051))
* **compact:** protect queued message from accidental dequeue mid-compact ([#134](https://github.com/cuongtranba/kanna/issues/134)) ([e1c0c73](https://github.com/cuongtranba/kanna/commit/e1c0c73b79f770483fbdd509ae64d13646650959))
* **compact:** seed maxTokens from [1m] model id to stop premature compact ([#131](https://github.com/cuongtranba/kanna/issues/131)) ([1f7bc42](https://github.com/cuongtranba/kanna/commit/1f7bc42a483c5d8b65a5eb074c14c25422e4c0b4))
* **image-gen:** tighten types, fix silent error, dedupe URL builder ([#138](https://github.com/cuongtranba/kanna/issues/138)) ([890ad71](https://github.com/cuongtranba/kanna/commit/890ad716ccf15b3484c3ad6192ae0b8feeb7b3d2))
* **local-file-link:** treat extension-less paths as editor links ([#129](https://github.com/cuongtranba/kanna/issues/129)) ([8a0c867](https://github.com/cuongtranba/kanna/commit/8a0c867d857f50374d9836988870e2decddebb59))
* **useKannaState:** drop optimistic user_prompt when chat.send acks queued ([#133](https://github.com/cuongtranba/kanna/issues/133)) ([554b492](https://github.com/cuongtranba/kanna/commit/554b492bcee57f70a41fcf5f6573052ffc345b4e))

## [0.54.0](https://github.com/cuongtranba/kanna/compare/v0.53.0...v0.54.0) (2026-05-15)


### Features

* **claude-pty:** session lifecycle + prompt-too-long recovery (P6) ([#122](https://github.com/cuongtranba/kanna/issues/122)) ([9239751](https://github.com/cuongtranba/kanna/commit/9239751d5af721c7807572e454c9e40228f25605))


### Bug Fixes

* **codex:** surface image generation + unknown ThreadItems, suppress empty agent messages ([#125](https://github.com/cuongtranba/kanna/issues/125)) ([4130ba9](https://github.com/cuongtranba/kanna/commit/4130ba93d49d98138241a68a66a8798bf73f6af8))
* **oauth-pool:** release token reservation on turn end so idle chats stop blocking ([#128](https://github.com/cuongtranba/kanna/issues/128)) ([086d60d](https://github.com/cuongtranba/kanna/commit/086d60da07199f8307071839fb946278729d6f24))
* **tests:** force NODE_ENV=test via bunfig preload to load React dev bundle ([#127](https://github.com/cuongtranba/kanna/issues/127)) ([b38d32f](https://github.com/cuongtranba/kanna/commit/b38d32f036ecd0d502b10311990c2db18276fafc))

## [0.53.0](https://github.com/cuongtranba/kanna/compare/v0.52.0...v0.53.0) (2026-05-15)


### Features

* **oauth-pool:** add disabled token status to exclude accounts from pool ([#117](https://github.com/cuongtranba/kanna/issues/117)) ([1fb43ae](https://github.com/cuongtranba/kanna/commit/1fb43ae04b2e7e76282f83864fbdacf7e734cf86))
* **update:** host-agnostic install with detection + KANNA_UPDATE_COMMAND override ([#119](https://github.com/cuongtranba/kanna/issues/119)) ([e9e66b2](https://github.com/cuongtranba/kanna/commit/e9e66b2d62b34751efacdc2b818db6733c986964))


### Bug Fixes

* **oauth-pool:** refuse spawn + rotate on 401 to stop keychain-fallback 401 loop ([#123](https://github.com/cuongtranba/kanna/issues/123)) ([99662fc](https://github.com/cuongtranba/kanna/commit/99662fca8cac12e53eaa8fc8019472ea73e5800c))

## [0.52.0](https://github.com/cuongtranba/kanna/compare/v0.51.0...v0.52.0) (2026-05-15)


### Features

* **agent:** proactive /compact injection before context overflows ([#116](https://github.com/cuongtranba/kanna/issues/116)) ([1169e3e](https://github.com/cuongtranba/kanna/commit/1169e3e120946e8c0cfce5a76da6527e6b228356))
* cancel individual subagent run ([#96](https://github.com/cuongtranba/kanna/issues/96)) ([b171ddf](https://github.com/cuongtranba/kanna/commit/b171ddf7cbf1b566b6df4aa0c82684364a29f704))
* **claude-pty:** allowlist preflight + --tools flag (P3b) ([#110](https://github.com/cuongtranba/kanna/issues/110)) ([ba6b440](https://github.com/cuongtranba/kanna/commit/ba6b440ae53a6f47cd459d8e5d10750de04e246d))
* **claude-pty:** Linux bwrap sandbox parity (P4.1) ([#112](https://github.com/cuongtranba/kanna/issues/112)) ([713c1da](https://github.com/cuongtranba/kanna/commit/713c1da25cbbd9c933434920994e6aabf67d4023))
* **claude-pty:** macOS sandbox-exec wrapper (P4) ([#111](https://github.com/cuongtranba/kanna/issues/111)) ([b3a9e12](https://github.com/cuongtranba/kanna/commit/b3a9e1258c30057dce89f4aa6a68598948643f99))
* **claude-pty:** OAuth pool rotation via CLAUDE_CODE_OAUTH_TOKEN (P5) ([#114](https://github.com/cuongtranba/kanna/issues/114)) ([65c1542](https://github.com/cuongtranba/kanna/commit/65c1542e4e371a5109c2565679a45ad8dd9c945a))
* **claude-pty:** PTY core driver (P2 — flag off by default) ([#106](https://github.com/cuongtranba/kanna/issues/106)) ([0ece0ba](https://github.com/cuongtranba/kanna/commit/0ece0ba128c5fc16fd758e675a878f63f8b69095))
* **kanna-mcp:** built-in tool shims (P3a — flag off by default) ([#107](https://github.com/cuongtranba/kanna/issues/107)) ([bbaed17](https://github.com/cuongtranba/kanna/commit/bbaed17c014bbe874b255aa871b1af5db1c2172b))
* **mcp-tool-refactor:** durable approval protocol + permission-gate (P1 — flag off by default) ([#105](https://github.com/cuongtranba/kanna/issues/105)) ([d2b2cce](https://github.com/cuongtranba/kanna/commit/d2b2cce003191f5989520adfabeaea6a3de2a1eb))


### Bug Fixes

* **agent:** gate runClaudeSession finally activeTurn cleanup on isCurrentSession ([#115](https://github.com/cuongtranba/kanna/issues/115)) ([fad644a](https://github.com/cuongtranba/kanna/commit/fad644a87a2be63ebc7842cedea16621d7f39b0a))
* **event-store:** dedupe appendMessage by messageId (JSONL replay safety) ([#109](https://github.com/cuongtranba/kanna/issues/109)) ([b6d5c01](https://github.com/cuongtranba/kanna/commit/b6d5c01e3e733d3b3e4a9bad2413b55099edff56))
* **subagent:** cancel rejects pending resolvers even with no main turn ([#94](https://github.com/cuongtranba/kanna/issues/94)) ([9aac71d](https://github.com/cuongtranba/kanna/commit/9aac71dc226a62703568790bafd45974771c0167))
* **tool-callback test:** flush background persists before tmpdir cleanup ([#113](https://github.com/cuongtranba/kanna/issues/113)) ([dd0387a](https://github.com/cuongtranba/kanna/commit/dd0387a06b16f2df7bae471aa81a0c9db2b7c951))

## [0.51.0](https://github.com/cuongtranba/kanna/compare/v0.50.0...v0.51.0) (2026-05-14)


### Features

* phase 3 subagent orchestration + UI ([#83](https://github.com/cuongtranba/kanna/issues/83)) ([bca45b9](https://github.com/cuongtranba/kanna/commit/bca45b9098b292373b54dcfd1e2bda5f05a3efe9))
* phase 4 real provider integration for subagents ([#86](https://github.com/cuongtranba/kanna/issues/86)) ([52d22ce](https://github.com/cuongtranba/kanna/commit/52d22ce50335059cc52b3c8705e1608b573d8a70))
* **sidebar:** asterism separator between stacks ([#85](https://github.com/cuongtranba/kanna/issues/85)) ([002f39e](https://github.com/cuongtranba/kanna/commit/002f39ecb73173ee1b0fbcfe5bd1a34eb264d8ca))


### Bug Fixes

* **event-store:** forkChat preserves stack membership ([#87](https://github.com/cuongtranba/kanna/issues/87)) ([7f76ac9](https://github.com/cuongtranba/kanna/commit/7f76ac94bdb1d3f7558b8cfc92ad8deed91d2c26))
* **oauth-pool:** reserve token per chat to prevent concurrent rotation race ([#89](https://github.com/cuongtranba/kanna/issues/89)) ([686c6b8](https://github.com/cuongtranba/kanna/commit/686c6b8a7de31d02f31f85d52c1c00a6df1581c9))
* **subagent:** clear pendingTool on terminal events + use /api/local-file ([#88](https://github.com/cuongtranba/kanna/issues/88)) ([e32db6f](https://github.com/cuongtranba/kanna/commit/e32db6fa264f5b5947bd524a3834fdce1890daa3))
* **subagent:** resolver leaks, full restart recovery, harden cap ([#93](https://github.com/cuongtranba/kanna/issues/93)) ([7bb3d92](https://github.com/cuongtranba/kanna/commit/7bb3d923c84e012a2716aa428d624ec70c519c3a))
* **ws-router:** strip timings from chat snapshot dedup signature ([#90](https://github.com/cuongtranba/kanna/issues/90)) ([ee3548a](https://github.com/cuongtranba/kanna/commit/ee3548a9ece5c4785aeaaed5e4d9de465fb00668))

## [0.50.0](https://github.com/cuongtranba/kanna/compare/v0.49.0...v0.50.0) (2026-05-14)


### Features

* model-independent chat phase 2 (subagent CRUD + [@agent](https://github.com/agent) mentions) ([#81](https://github.com/cuongtranba/kanna/issues/81)) ([07955a8](https://github.com/cuongtranba/kanna/commit/07955a81ad07f16a24bbf69f0c325a7f21999337))

## [0.49.0](https://github.com/cuongtranba/kanna/compare/v0.48.0...v0.49.0) (2026-05-13)


### Features

* model-independent chat phase 1 (provider-switching) ([#77](https://github.com/cuongtranba/kanna/issues/77)) ([075000b](https://github.com/cuongtranba/kanna/commit/075000be0201cc59194a76415213784cec0f6db1))
* **sidebar:** add stack delete via dropdown + context menu ([#79](https://github.com/cuongtranba/kanna/issues/79)) ([f4843a1](https://github.com/cuongtranba/kanna/commit/f4843a1fc987cc05986fdfcb7fc276bb2c4a4702))

## [0.48.0](https://github.com/cuongtranba/kanna/compare/v0.47.2...v0.48.0) (2026-05-13)


### Features

* **chat-navbar:** show worktree dir in branch label ([#69](https://github.com/cuongtranba/kanna/issues/69)) ([6dca7cc](https://github.com/cuongtranba/kanna/commit/6dca7cc70e3a950bf88713fe95add172ce00644e))
* star projects in sidebar ([#74](https://github.com/cuongtranba/kanna/issues/74)) ([65c1b33](https://github.com/cuongtranba/kanna/commit/65c1b330b88c3c67157b8514b5fc3ae0e59efe60))
* **tunnel:** replace bash-detector with agent-callable expose_port tool ([#70](https://github.com/cuongtranba/kanna/issues/70)) ([24c6233](https://github.com/cuongtranba/kanna/commit/24c6233f3e0594c8ab0543485a312b62661a936b))


### Bug Fixes

* **downloads:** render local-file markdown links as download cards ([#75](https://github.com/cuongtranba/kanna/issues/75)) ([67fb665](https://github.com/cuongtranba/kanna/commit/67fb6651788c5718bae2403e777c5db28d9e1667))
* **oauth-pool:** tear down session on token rotation ([#72](https://github.com/cuongtranba/kanna/issues/72)) ([9f28a71](https://github.com/cuongtranba/kanna/commit/9f28a713bf78657cce14fbbc43cd22db806fb4f0))
* **server:** serve arbitrary local files via /api/local-file ([#66](https://github.com/cuongtranba/kanna/issues/66)) ([dffbf01](https://github.com/cuongtranba/kanna/commit/dffbf0126b0faa49510dcda0a57eb7e7a1683e05))
* **stacks:** render stack chats inside expanded stack section ([#71](https://github.com/cuongtranba/kanna/issues/71)) ([d00f6a5](https://github.com/cuongtranba/kanna/commit/d00f6a555a7e51f03e979c3cb235a3014869e93b))

## [0.47.2](https://github.com/cuongtranba/kanna/compare/v0.47.1...v0.47.2) (2026-05-13)


### Bug Fixes

* **app-settings:** atomic writes prevent OAuth token loss ([#60](https://github.com/cuongtranba/kanna/issues/60)) ([7619fb8](https://github.com/cuongtranba/kanna/commit/7619fb8e7c2d3ec30a1084704decb2db3dad9077))

## [0.47.1](https://github.com/cuongtranba/kanna/compare/v0.47.0...v0.47.1) (2026-05-13)


### Bug Fixes

* **stacks:** stack chat create row layout on narrow widths ([#57](https://github.com/cuongtranba/kanna/issues/57)) ([95d83be](https://github.com/cuongtranba/kanna/commit/95d83bebfb6fbe82a464efe7ce80d68c33dd8888))

## [0.47.0](https://github.com/cuongtranba/kanna/compare/v0.46.1...v0.47.0) (2026-05-13)


### Features

* **stacks:** Phase 3 — sidebar UI, chat creation, peer strip ([#55](https://github.com/cuongtranba/kanna/issues/55)) ([0a680c1](https://github.com/cuongtranba/kanna/commit/0a680c119688a9c069e747c5087df96ebe461645))

## [0.46.1](https://github.com/cuongtranba/kanna/compare/v0.46.0...v0.46.1) (2026-05-12)


### Bug Fixes

* **oauth-pool:** detect SDK-wrapped rate-limit and rotate tokens ([c0a30a9](https://github.com/cuongtranba/kanna/commit/c0a30a90122db3c15fd5c98a0c00d3e44b62f887))

## [0.46.0](https://github.com/cuongtranba/kanna/compare/v0.45.0...v0.46.0) (2026-05-11)


### Features

* OAuth token pool with automatic rotation on rate-limit ([#52](https://github.com/cuongtranba/kanna/issues/52)) ([219ecef](https://github.com/cuongtranba/kanna/commit/219ecefe4fb453525c6e4314413c976235e7806c))
* **stacks:** Phase 1 — server, events, store, ws-router ([#48](https://github.com/cuongtranba/kanna/issues/48)) ([7abeff1](https://github.com/cuongtranba/kanna/commit/7abeff13a6a7293959d712a36b0480b5ea1e6787))
* **stacks:** Phase 2 — chat bindings + agent spawn wiring ([#50](https://github.com/cuongtranba/kanna/issues/50)) ([2295fc8](https://github.com/cuongtranba/kanna/commit/2295fc80f2a24815e9263040ab731d91efce8cab))
* **stacks:** Phase 3 — UI plan (draft, plan-only) ([#51](https://github.com/cuongtranba/kanna/issues/51)) ([4f52dac](https://github.com/cuongtranba/kanna/commit/4f52dace8ddc06f26c879b40a9b0151c0693031a))


### Bug Fixes

* **bg-tasks:** remove duplicate "Background tasks" header ([#53](https://github.com/cuongtranba/kanna/issues/53)) ([029c957](https://github.com/cuongtranba/kanna/commit/029c957f44208df6aa4e85ef7ea4e1a611a4c776))
* **uploads:** raise Bun maxRequestBodySize to upload max ([#45](https://github.com/cuongtranba/kanna/issues/45)) ([68752f4](https://github.com/cuongtranba/kanna/commit/68752f4344c6ecf0dd6d760ef8aa238f4b2bfbf6))

## [0.45.0](https://github.com/cuongtranba/kanna/compare/v0.44.0...v0.45.0) (2026-05-10)


### Features

* **agent:** inline file downloads via offer_download SDK MCP tool ([#42](https://github.com/cuongtranba/kanna/issues/42)) ([20b2d99](https://github.com/cuongtranba/kanna/commit/20b2d998e532860551b22bd7dcd4b30ff1e436ef))
* **bg-tasks:** visibility and stop control for background tasks ([#38](https://github.com/cuongtranba/kanna/issues/38)) ([416bab5](https://github.com/cuongtranba/kanna/commit/416bab580b0cede033f6a16e2bce29026d472e10))
* **worktrees:** server git wrapper (phase 1) ([#44](https://github.com/cuongtranba/kanna/issues/44)) ([8c1553c](https://github.com/cuongtranba/kanna/commit/8c1553c8c8e0b0bb3d64b70b4b23eae4acfb6299))


### Bug Fixes

* **push:** skip push when chat is currently open ([#41](https://github.com/cuongtranba/kanna/issues/41)) ([f6c6bf2](https://github.com/cuongtranba/kanna/commit/f6c6bf23b4ccb658a6ea81c048947bdc3a035050))

## [0.44.0](https://github.com/cuongtranba/kanna/compare/v0.43.2...v0.44.0) (2026-05-08)


### Features

* **uploads:** configurable max file size + upload progress UI ([#37](https://github.com/cuongtranba/kanna/issues/37)) ([220d590](https://github.com/cuongtranba/kanna/commit/220d590f541d7e13bce1499484380f5d9be0c87b))


### Bug Fixes

* **agent:** clear stuck Running state after cancel-then-steer ([#39](https://github.com/cuongtranba/kanna/issues/39)) ([c951f1c](https://github.com/cuongtranba/kanna/commit/c951f1c8e941b300f488bda7db31189a2a36895a))
* **chat-input:** show attach button on desktop ([#35](https://github.com/cuongtranba/kanna/issues/35)) ([40c8c8e](https://github.com/cuongtranba/kanna/commit/40c8c8eb50ba95381a5279f0319b76b5d5c68643))

## [0.43.2](https://github.com/cuongtranba/kanna/compare/v0.43.1...v0.43.2) (2026-05-06)


### Bug Fixes

* **terminals:** stop dev process leaks on project remove, shell exit, SIGHUP, and crash ([#33](https://github.com/cuongtranba/kanna/issues/33)) ([7d872c1](https://github.com/cuongtranba/kanna/commit/7d872c1dbfa967baae5ccae8f390adb23c6753eb))

## [0.43.1](https://github.com/cuongtranba/kanna/compare/v0.43.0...v0.43.1) (2026-05-06)


### Bug Fixes

* **diff-store:** harden git spawns and add CI test workflow ([#31](https://github.com/cuongtranba/kanna/issues/31)) ([fe874fb](https://github.com/cuongtranba/kanna/commit/fe874fbfdaa5c670d2c083c4e044b5984bd21028))

## [0.43.0](https://github.com/cuongtranba/kanna/compare/v0.42.6...v0.43.0) (2026-05-06)


### Features

* **timings:** chat session timings UI ([#28](https://github.com/cuongtranba/kanna/issues/28)) ([2f50b22](https://github.com/cuongtranba/kanna/commit/2f50b22d1f21b1b2760cb02f5af5c5d1a7e885cf))


### Bug Fixes

* **agent:** set claude_code preset with trust context to stop spurious malware refusals ([a38ec31](https://github.com/cuongtranba/kanna/commit/a38ec3113391c4aef22530a0595d195ecc26ef19))

## [0.42.6](https://github.com/cuongtranba/kanna/compare/v0.42.5...v0.42.6) (2026-05-05)


### Bug Fixes

* **quick-response:** unblock Haiku title gen in nested CC sessions ([fff7fa4](https://github.com/cuongtranba/kanna/commit/fff7fa4e21aef17263cddd3506b1776e8a6682a2))

## [0.42.5](https://github.com/cuongtranba/kanna/compare/v0.42.4...v0.42.5) (2026-05-05)


### Bug Fixes

* **push:** use /chat singular route in notification payload ([#24](https://github.com/cuongtranba/kanna/issues/24)) ([f7ee018](https://github.com/cuongtranba/kanna/commit/f7ee01838df257cf6c650f8e96c8c3b2feca1d74))

## [0.42.4](https://github.com/cuongtranba/kanna/compare/v0.42.3...v0.42.4) (2026-05-05)


### Bug Fixes

* **push:** include diagnostic delivery logging in release ([fb549a9](https://github.com/cuongtranba/kanna/commit/fb549a9c6fb2a9ee91c603a797ddcb7dfe31f5b0))

## [0.42.3](https://github.com/cuongtranba/kanna/compare/v0.42.2...v0.42.3) (2026-05-05)


### Bug Fixes

* **test:** make pushClient tests robust to readonly globalThis.window ([#20](https://github.com/cuongtranba/kanna/issues/20)) ([18451f0](https://github.com/cuongtranba/kanna/commit/18451f08d90296c79192300f4dbcd3c68d692cf7))

## [0.42.2](https://github.com/cuongtranba/kanna/compare/v0.42.1...v0.42.2) (2026-05-05)


### Bug Fixes

* **push:** use real mailto for VAPID subject ([#18](https://github.com/cuongtranba/kanna/issues/18)) ([df5fd48](https://github.com/cuongtranba/kanna/commit/df5fd48878368cf4f71219a1d03d2cea11f1f057))

## [0.42.1](https://github.com/cuongtranba/kanna/compare/v0.42.0...v0.42.1) (2026-05-05)


### Bug Fixes

* **settings:** repair push notifications UI overflow ([#16](https://github.com/cuongtranba/kanna/issues/16)) ([ac39fcd](https://github.com/cuongtranba/kanna/commit/ac39fcdc27497e81aa8b36c1d9f95eaf6e1401ec))

## [0.42.0](https://github.com/cuongtranba/kanna/compare/v0.41.0...v0.42.0) (2026-05-04)


### Features

* **agent:** emit session_commands_loaded on Claude session start ([ada47a3](https://github.com/cuongtranba/kanna/commit/ada47a32d962c05b5e1fad141942b7a09915c3f1))
* **agent:** expose getSupportedCommands on Claude harness ([5416847](https://github.com/cuongtranba/kanna/commit/541684778152845408f548a4b184e9fb76d0e6ae))
* always-on sidebar RELOAD button + design polish ([b341e37](https://github.com/cuongtranba/kanna/commit/b341e3783c59ec79bd312c3e209beaf8a28fbcc6))
* **auth:** persist sessions across restart and browser close ([#10](https://github.com/cuongtranba/kanna/issues/10)) ([2734f51](https://github.com/cuongtranba/kanna/commit/2734f51a582ebf2d5895a2f7e8021e8274a99d4e))
* **auto-continue:** auto-resume chats on rate-limit reset ([#2](https://github.com/cuongtranba/kanna/issues/2)) ([bd67cd8](https://github.com/cuongtranba/kanna/commit/bd67cd8f485a7f505f9d99a5c07f2a0c88c4ee87))
* **chat-ui:** @ mention file picker ([7f23523](https://github.com/cuongtranba/kanna/commit/7f23523b4b820f8f57dde45b7b5552b55a2c1832))
* **chat-ui:** add SlashCommandPicker component ([492a61a](https://github.com/cuongtranba/kanna/commit/492a61a6b3fb53fa6083157262bb93e027a4f92c))
* **chat-ui:** skeleton rows while slash commands load ([b3a4fba](https://github.com/cuongtranba/kanna/commit/b3a4fbab56463255be00e195d707f8ae1c78f52f))
* **chat-ui:** wire slash command picker into ChatInput ([41d1d22](https://github.com/cuongtranba/kanna/commit/41d1d22ba68b76ff1a94ba57277e02da51fbe16e))
* **client:** add slash command filter and picker-open utils ([5ebb58c](https://github.com/cuongtranba/kanna/commit/5ebb58c3fc577b72e86a9f731ce78b5a3290c6dc))
* **client:** add slash commands store ([e7af522](https://github.com/cuongtranba/kanna/commit/e7af5220fae38fb21a42e4b05eb1611c4f3d38d1))
* **client:** add useSlashCommands hook ([fc213ed](https://github.com/cuongtranba/kanna/commit/fc213ede672168c702e76c8649816e40efc04f68))
* **client:** populate slash commands store from chat snapshot ([65c2510](https://github.com/cuongtranba/kanna/commit/65c2510ed50d7e36e2729e2bb68f26dd0615b790))
* **event-store:** record session_commands_loaded events ([4415aab](https://github.com/cuongtranba/kanna/commit/4415aab1eff13a92ba895c87f9f41e07c8b593d5))
* **events:** add session_commands_loaded turn event ([374e550](https://github.com/cuongtranba/kanna/commit/374e5506b63125921b0d81a27a7809c8854a5674))
* **import:** add Claude Code session record types ([f5e1f64](https://github.com/cuongtranba/kanna/commit/f5e1f64efccd605572813e0aef93b801c1b79eba))
* **import:** add Import button to sidebar header ([0759563](https://github.com/cuongtranba/kanna/commit/075956393c9d0a3345c7dc4e8f357007f0633d7b))
* **import:** add importClaudeSessions state hook ([5e7e491](https://github.com/cuongtranba/kanna/commit/5e7e4916b1132d49ba4cb14a06c51f98e48a7b1e))
* **import:** add sessions.importClaude WS command ([83219b1](https://github.com/cuongtranba/kanna/commit/83219b168908af49b3b22e3a75fab6f25ad71865))
* **import:** append new messages when source JSONL changes ([f9fe383](https://github.com/cuongtranba/kanna/commit/f9fe383f246e00576a03b3f1b2759c40cb4279be))
* **import:** handle sessions.importClaude over WebSocket ([52487bc](https://github.com/cuongtranba/kanna/commit/52487bcc8c522dd2fa35d5e5afb7d6ef86d39b15))
* **import:** map Claude session records to Kanna transcript entries ([00706a0](https://github.com/cuongtranba/kanna/commit/00706a0a557bd48708531fd1255eb467b986697e))
* **import:** orchestrate import with dedup and event emission ([f131f69](https://github.com/cuongtranba/kanna/commit/f131f69333870f7c18fd3e248b654f7b490032a3))
* **import:** parse Claude Code session JSONL files ([46b96bb](https://github.com/cuongtranba/kanna/commit/46b96bb94b9114628d2d88785678d586016abba4))
* **import:** scan ~/.claude/projects for session files ([c6e369f](https://github.com/cuongtranba/kanna/commit/c6e369f5ac88e744bf9147b1ebd64236d2a0d119))
* **import:** surface updated count in import result alert ([2529569](https://github.com/cuongtranba/kanna/commit/252956994b353786ffb80d708793936c294d79e6))
* **import:** track source file md5 on chats for change detection ([02ad85d](https://github.com/cuongtranba/kanna/commit/02ad85d48ac0bbfd95da0072f510e65c7acbb962))
* pm2 update reloader + swappable update strategy ([4a36d0b](https://github.com/cuongtranba/kanna/commit/4a36d0befb71bd07cb4fe86fed2a941003a5d02f))
* **pm2:** forward cloudflared token + password via scripts/pm2.env ([3c7a250](https://github.com/cuongtranba/kanna/commit/3c7a2506d394487f5666a07e42120ba2957fe569))
* **push:** web push notifications for chat state changes ([#11](https://github.com/cuongtranba/kanna/issues/11)) ([8ecb9d1](https://github.com/cuongtranba/kanna/commit/8ecb9d1b76674a22482b086af033c6e2196bec1c))
* **read-models:** expose slashCommands on ChatSnapshot ([2846ffb](https://github.com/cuongtranba/kanna/commit/2846ffb4c109f784b5e6727bff37ff3215dec218))
* support serving kanna from a subpath ([72ead70](https://github.com/cuongtranba/kanna/commit/72ead70599bfc99e7b1f4e5a4f9369eed570dd94))
* **tunnel:** cloudflare quick-tunnel auto-expose ([#3](https://github.com/cuongtranba/kanna/issues/3)) ([7a3d365](https://github.com/cuongtranba/kanna/commit/7a3d3653230a98131e30b7d765b3b3c73bd18348))
* **types:** add SlashCommand type and ChatSnapshot.slashCommands ([e432971](https://github.com/cuongtranba/kanna/commit/e4329711c371360bff5c29a29cb50498baa3a2f4))
* **user-message:** render steer icon left of bubble for mid-turn messages ([e251047](https://github.com/cuongtranba/kanna/commit/e251047ba5a1cb8541436c9865173b79cdf40e3e))


### Bug Fixes

* add chat auto-scroll setting ([d314796](https://github.com/cuongtranba/kanna/commit/d3147969201af2b6b5b323f9cfc3b21b670e6587))
* **agent:** pre-warm slash commands on chat subscribe ([4c4ee81](https://github.com/cuongtranba/kanna/commit/4c4ee81d007c9a1b87e3ba085c5bbca3b45b9637))
* **auto-continue:** detect rate-limit from stream result text ([29ae73c](https://github.com/cuongtranba/kanna/commit/29ae73cd35da5018d2d0e4af3a9a1c1ebbd7327a))
* **auto-continue:** parse minutes in rate-limit reset text ([bf0f33e](https://github.com/cuongtranba/kanna/commit/bf0f33e97ea9319343374a0f9ec336e6e9161377))
* avoid autofocus for existing chat history ([8a98fd5](https://github.com/cuongtranba/kanna/commit/8a98fd59c0590d489d7f0c9754578e66659fc763))
* **chat-ui:** align slash picker columns, prevent wrap ([0da17a1](https://github.com/cuongtranba/kanna/commit/0da17a15ceb1ee0a343033a983f0379a65430856))
* **chat-ui:** dismiss picker after accepting a command ([321823a](https://github.com/cuongtranba/kanna/commit/321823a66cd4a0eaa5c1eb6f0617fead2afd98ec))
* **chat-ui:** show full slash command name, responsive picker ([31f2aa5](https://github.com/cuongtranba/kanna/commit/31f2aa5fad120be039de2acadb19e72702b58a51))
* **chat:** surface tool and action card errors in UI ([8533147](https://github.com/cuongtranba/kanna/commit/85331479c26018a5c07871ed0b3ffcf1fffc204a))
* close mobile sidebar after chat selection ([b4b5c6f](https://github.com/cuongtranba/kanna/commit/b4b5c6fe10e3f7f4737369bbd52bf84924d6b418))
* **diff-store:** use main as default branch and support Git &lt; 2.38 ([c22f2a7](https://github.com/cuongtranba/kanna/commit/c22f2a796fd8253bf3a24652e6430c4198a44232))
* **import:** extract title from array-form user content ([026ac34](https://github.com/cuongtranba/kanna/commit/026ac34c2150dede9fabd30efc4be6e4214232bb))
* **import:** harden parser against stat errors and use symmetric timestamp sentinels ([18cd8d0](https://github.com/cuongtranba/kanna/commit/18cd8d0674f7b49fdd5f017cab12b2b8b853d7e9))
* keep chat switches pinned to latest message ([ad73460](https://github.com/cuongtranba/kanna/commit/ad73460990d3b0db932ea2f4c8fd16227ca05b2b))
* **npm:** rename package scope to [@cuongtran001](https://github.com/cuongtran001) to match npm account ([bd2c0d0](https://github.com/cuongtranba/kanna/commit/bd2c0d0e3d6df02712017a0facd023a463412b87))
* **pm2:** use ./bin/kanna shebang to bypass pm2 require-based fork wrapper ([13a6e0c](https://github.com/cuongtranba/kanna/commit/13a6e0c690f664ac23c2320de8f0e4362fca5d85))
* restore chat title fallback generation ([40bc694](https://github.com/cuongtranba/kanna/commit/40bc69461418462710b96b7a4e38582e9d2320c7))
* restore kanna client bundle build ([38dc79b](https://github.com/cuongtranba/kanna/commit/38dc79b5d3f7049c9d814ae2adc6793ce607a022))
* **server:** fall back to bundled cloudflared binary ([d539bae](https://github.com/cuongtranba/kanna/commit/d539bae7d87ccb3c7e8490dc1ac03d4b12e7dd07))
* **sidebar:** allow touch scroll past project headers ([ecb97d8](https://github.com/cuongtranba/kanna/commit/ecb97d80ba4f1a637adecd3c33533032f0d3e8dd))
* stop forcing transcript autoscroll ([cc39984](https://github.com/cuongtranba/kanna/commit/cc39984f4b6ca6281b566bcfe6d7aa4ca48886a3))
* **terminal-manager:** prevent zsh-newuser-install dialog in tests ([ac22810](https://github.com/cuongtranba/kanna/commit/ac22810cc57f70124189f16c34a807c3f2d9a9ff))
* **tests:** use Object.defineProperty to override read-only globalThis props ([aea7eba](https://github.com/cuongtranba/kanna/commit/aea7eba77461bfc3225dd1f7cd99e8c7a5cf3520))
* **tunnel:** hide card when dismissing a proposed tunnel ([097cc23](https://github.com/cuongtranba/kanna/commit/097cc2323e6cdea8bf2ec4ebebbd2513141d209b))
* **update:** drop pm2 IPC reload to avoid "Reload in progress" error ([0629f04](https://github.com/cuongtranba/kanna/commit/0629f04f7b02615297dac67fb530c64c3843a394))
* **update:** re-deploy installs current version when latest is stale ([7deece0](https://github.com/cuongtranba/kanna/commit/7deece0e12556ce4f252d3e16acd6a3963a43980))

## [0.41.0](https://github.com/cuongtranba/kanna/compare/v0.40.1...v0.41.0) (2026-05-04)


### Features

* **push:** web push notifications for chat state changes ([#11](https://github.com/cuongtranba/kanna/issues/11)) ([8ecb9d1](https://github.com/cuongtranba/kanna/commit/8ecb9d1b76674a22482b086af033c6e2196bec1c))

## [0.40.1](https://github.com/cuongtranba/kanna/compare/v0.40.0...v0.40.1) (2026-04-30)


### Bug Fixes

* **tunnel:** hide card when dismissing a proposed tunnel ([097cc23](https://github.com/cuongtranba/kanna/commit/097cc2323e6cdea8bf2ec4ebebbd2513141d209b))

## [0.40.0](https://github.com/cuongtranba/kanna/compare/v0.39.2...v0.40.0) (2026-04-29)


### Features

* **auth:** persist sessions across restart and browser close ([#10](https://github.com/cuongtranba/kanna/issues/10)) ([2734f51](https://github.com/cuongtranba/kanna/commit/2734f51a582ebf2d5895a2f7e8021e8274a99d4e))


### Bug Fixes

* **chat:** surface tool and action card errors in UI ([8533147](https://github.com/cuongtranba/kanna/commit/85331479c26018a5c07871ed0b3ffcf1fffc204a))
* **server:** fall back to bundled cloudflared binary ([d539bae](https://github.com/cuongtranba/kanna/commit/d539bae7d87ccb3c7e8490dc1ac03d4b12e7dd07))

## [0.39.2](https://github.com/cuongtranba/kanna/compare/v0.39.1...v0.39.2) (2026-04-29)


### Bug Fixes

* **npm:** rename package scope to [@cuongtran001](https://github.com/cuongtran001) to match npm account ([bd2c0d0](https://github.com/cuongtranba/kanna/commit/bd2c0d0e3d6df02712017a0facd023a463412b87))

## [0.39.1](https://github.com/cuongtranba/kanna/compare/v0.39.0...v0.39.1) (2026-04-29)


### Bug Fixes

* **update:** re-deploy installs current version when latest is stale ([7deece0](https://github.com/cuongtranba/kanna/commit/7deece0e12556ce4f252d3e16acd6a3963a43980))

## [0.39.0](https://github.com/cuongtranba/kanna/compare/v0.38.0...v0.39.0) (2026-04-29)


### Features

* **agent:** emit session_commands_loaded on Claude session start ([ada47a3](https://github.com/cuongtranba/kanna/commit/ada47a32d962c05b5e1fad141942b7a09915c3f1))
* **agent:** expose getSupportedCommands on Claude harness ([5416847](https://github.com/cuongtranba/kanna/commit/541684778152845408f548a4b184e9fb76d0e6ae))
* always-on sidebar RELOAD button + design polish ([b341e37](https://github.com/cuongtranba/kanna/commit/b341e3783c59ec79bd312c3e209beaf8a28fbcc6))
* **auto-continue:** auto-resume chats on rate-limit reset ([#2](https://github.com/cuongtranba/kanna/issues/2)) ([bd67cd8](https://github.com/cuongtranba/kanna/commit/bd67cd8f485a7f505f9d99a5c07f2a0c88c4ee87))
* **chat-ui:** @ mention file picker ([7f23523](https://github.com/cuongtranba/kanna/commit/7f23523b4b820f8f57dde45b7b5552b55a2c1832))
* **chat-ui:** add SlashCommandPicker component ([492a61a](https://github.com/cuongtranba/kanna/commit/492a61a6b3fb53fa6083157262bb93e027a4f92c))
* **chat-ui:** skeleton rows while slash commands load ([b3a4fba](https://github.com/cuongtranba/kanna/commit/b3a4fbab56463255be00e195d707f8ae1c78f52f))
* **chat-ui:** wire slash command picker into ChatInput ([41d1d22](https://github.com/cuongtranba/kanna/commit/41d1d22ba68b76ff1a94ba57277e02da51fbe16e))
* **client:** add slash command filter and picker-open utils ([5ebb58c](https://github.com/cuongtranba/kanna/commit/5ebb58c3fc577b72e86a9f731ce78b5a3290c6dc))
* **client:** add slash commands store ([e7af522](https://github.com/cuongtranba/kanna/commit/e7af5220fae38fb21a42e4b05eb1611c4f3d38d1))
* **client:** add useSlashCommands hook ([fc213ed](https://github.com/cuongtranba/kanna/commit/fc213ede672168c702e76c8649816e40efc04f68))
* **client:** populate slash commands store from chat snapshot ([65c2510](https://github.com/cuongtranba/kanna/commit/65c2510ed50d7e36e2729e2bb68f26dd0615b790))
* **event-store:** record session_commands_loaded events ([4415aab](https://github.com/cuongtranba/kanna/commit/4415aab1eff13a92ba895c87f9f41e07c8b593d5))
* **events:** add session_commands_loaded turn event ([374e550](https://github.com/cuongtranba/kanna/commit/374e5506b63125921b0d81a27a7809c8854a5674))
* **import:** add Claude Code session record types ([f5e1f64](https://github.com/cuongtranba/kanna/commit/f5e1f64efccd605572813e0aef93b801c1b79eba))
* **import:** add Import button to sidebar header ([0759563](https://github.com/cuongtranba/kanna/commit/075956393c9d0a3345c7dc4e8f357007f0633d7b))
* **import:** add importClaudeSessions state hook ([5e7e491](https://github.com/cuongtranba/kanna/commit/5e7e4916b1132d49ba4cb14a06c51f98e48a7b1e))
* **import:** add sessions.importClaude WS command ([83219b1](https://github.com/cuongtranba/kanna/commit/83219b168908af49b3b22e3a75fab6f25ad71865))
* **import:** append new messages when source JSONL changes ([f9fe383](https://github.com/cuongtranba/kanna/commit/f9fe383f246e00576a03b3f1b2759c40cb4279be))
* **import:** handle sessions.importClaude over WebSocket ([52487bc](https://github.com/cuongtranba/kanna/commit/52487bcc8c522dd2fa35d5e5afb7d6ef86d39b15))
* **import:** map Claude session records to Kanna transcript entries ([00706a0](https://github.com/cuongtranba/kanna/commit/00706a0a557bd48708531fd1255eb467b986697e))
* **import:** orchestrate import with dedup and event emission ([f131f69](https://github.com/cuongtranba/kanna/commit/f131f69333870f7c18fd3e248b654f7b490032a3))
* **import:** parse Claude Code session JSONL files ([46b96bb](https://github.com/cuongtranba/kanna/commit/46b96bb94b9114628d2d88785678d586016abba4))
* **import:** scan ~/.claude/projects for session files ([c6e369f](https://github.com/cuongtranba/kanna/commit/c6e369f5ac88e744bf9147b1ebd64236d2a0d119))
* **import:** surface updated count in import result alert ([2529569](https://github.com/cuongtranba/kanna/commit/252956994b353786ffb80d708793936c294d79e6))
* **import:** track source file md5 on chats for change detection ([02ad85d](https://github.com/cuongtranba/kanna/commit/02ad85d48ac0bbfd95da0072f510e65c7acbb962))
* pm2 update reloader + swappable update strategy ([4a36d0b](https://github.com/cuongtranba/kanna/commit/4a36d0befb71bd07cb4fe86fed2a941003a5d02f))
* **pm2:** forward cloudflared token + password via scripts/pm2.env ([3c7a250](https://github.com/cuongtranba/kanna/commit/3c7a2506d394487f5666a07e42120ba2957fe569))
* **read-models:** expose slashCommands on ChatSnapshot ([2846ffb](https://github.com/cuongtranba/kanna/commit/2846ffb4c109f784b5e6727bff37ff3215dec218))
* support serving kanna from a subpath ([72ead70](https://github.com/cuongtranba/kanna/commit/72ead70599bfc99e7b1f4e5a4f9369eed570dd94))
* **tunnel:** cloudflare quick-tunnel auto-expose ([#3](https://github.com/cuongtranba/kanna/issues/3)) ([7a3d365](https://github.com/cuongtranba/kanna/commit/7a3d3653230a98131e30b7d765b3b3c73bd18348))
* **types:** add SlashCommand type and ChatSnapshot.slashCommands ([e432971](https://github.com/cuongtranba/kanna/commit/e4329711c371360bff5c29a29cb50498baa3a2f4))
* **user-message:** render steer icon left of bubble for mid-turn messages ([e251047](https://github.com/cuongtranba/kanna/commit/e251047ba5a1cb8541436c9865173b79cdf40e3e))


### Bug Fixes

* add chat auto-scroll setting ([d314796](https://github.com/cuongtranba/kanna/commit/d3147969201af2b6b5b323f9cfc3b21b670e6587))
* **agent:** pre-warm slash commands on chat subscribe ([4c4ee81](https://github.com/cuongtranba/kanna/commit/4c4ee81d007c9a1b87e3ba085c5bbca3b45b9637))
* **auto-continue:** detect rate-limit from stream result text ([29ae73c](https://github.com/cuongtranba/kanna/commit/29ae73cd35da5018d2d0e4af3a9a1c1ebbd7327a))
* **auto-continue:** parse minutes in rate-limit reset text ([bf0f33e](https://github.com/cuongtranba/kanna/commit/bf0f33e97ea9319343374a0f9ec336e6e9161377))
* avoid autofocus for existing chat history ([8a98fd5](https://github.com/cuongtranba/kanna/commit/8a98fd59c0590d489d7f0c9754578e66659fc763))
* **chat-ui:** align slash picker columns, prevent wrap ([0da17a1](https://github.com/cuongtranba/kanna/commit/0da17a15ceb1ee0a343033a983f0379a65430856))
* **chat-ui:** dismiss picker after accepting a command ([321823a](https://github.com/cuongtranba/kanna/commit/321823a66cd4a0eaa5c1eb6f0617fead2afd98ec))
* **chat-ui:** show full slash command name, responsive picker ([31f2aa5](https://github.com/cuongtranba/kanna/commit/31f2aa5fad120be039de2acadb19e72702b58a51))
* close mobile sidebar after chat selection ([b4b5c6f](https://github.com/cuongtranba/kanna/commit/b4b5c6fe10e3f7f4737369bbd52bf84924d6b418))
* **diff-store:** use main as default branch and support Git &lt; 2.38 ([c22f2a7](https://github.com/cuongtranba/kanna/commit/c22f2a796fd8253bf3a24652e6430c4198a44232))
* **import:** extract title from array-form user content ([026ac34](https://github.com/cuongtranba/kanna/commit/026ac34c2150dede9fabd30efc4be6e4214232bb))
* **import:** harden parser against stat errors and use symmetric timestamp sentinels ([18cd8d0](https://github.com/cuongtranba/kanna/commit/18cd8d0674f7b49fdd5f017cab12b2b8b853d7e9))
* keep chat switches pinned to latest message ([ad73460](https://github.com/cuongtranba/kanna/commit/ad73460990d3b0db932ea2f4c8fd16227ca05b2b))
* **pm2:** use ./bin/kanna shebang to bypass pm2 require-based fork wrapper ([13a6e0c](https://github.com/cuongtranba/kanna/commit/13a6e0c690f664ac23c2320de8f0e4362fca5d85))
* restore chat title fallback generation ([40bc694](https://github.com/cuongtranba/kanna/commit/40bc69461418462710b96b7a4e38582e9d2320c7))
* restore kanna client bundle build ([38dc79b](https://github.com/cuongtranba/kanna/commit/38dc79b5d3f7049c9d814ae2adc6793ce607a022))
* **sidebar:** allow touch scroll past project headers ([ecb97d8](https://github.com/cuongtranba/kanna/commit/ecb97d80ba4f1a637adecd3c33533032f0d3e8dd))
* stop forcing transcript autoscroll ([cc39984](https://github.com/cuongtranba/kanna/commit/cc39984f4b6ca6281b566bcfe6d7aa4ca48886a3))
* **terminal-manager:** prevent zsh-newuser-install dialog in tests ([ac22810](https://github.com/cuongtranba/kanna/commit/ac22810cc57f70124189f16c34a807c3f2d9a9ff))
* **tests:** use Object.defineProperty to override read-only globalThis props ([aea7eba](https://github.com/cuongtranba/kanna/commit/aea7eba77461bfc3225dd1f7cd99e8c7a5cf3520))

## [0.35.0](https://github.com/cuongtranba/kanna/compare/v0.34.2...v0.35.0) (2026-04-28)


### Features

* **agent:** emit session_commands_loaded on Claude session start ([ada47a3](https://github.com/cuongtranba/kanna/commit/ada47a32d962c05b5e1fad141942b7a09915c3f1))
* **agent:** expose getSupportedCommands on Claude harness ([5416847](https://github.com/cuongtranba/kanna/commit/541684778152845408f548a4b184e9fb76d0e6ae))
* always-on sidebar RELOAD button + design polish ([b341e37](https://github.com/cuongtranba/kanna/commit/b341e3783c59ec79bd312c3e209beaf8a28fbcc6))
* **auto-continue:** auto-resume chats on rate-limit reset ([#2](https://github.com/cuongtranba/kanna/issues/2)) ([bd67cd8](https://github.com/cuongtranba/kanna/commit/bd67cd8f485a7f505f9d99a5c07f2a0c88c4ee87))
* **chat-ui:** @ mention file picker ([7f23523](https://github.com/cuongtranba/kanna/commit/7f23523b4b820f8f57dde45b7b5552b55a2c1832))
* **chat-ui:** add SlashCommandPicker component ([492a61a](https://github.com/cuongtranba/kanna/commit/492a61a6b3fb53fa6083157262bb93e027a4f92c))
* **chat-ui:** skeleton rows while slash commands load ([b3a4fba](https://github.com/cuongtranba/kanna/commit/b3a4fbab56463255be00e195d707f8ae1c78f52f))
* **chat-ui:** wire slash command picker into ChatInput ([41d1d22](https://github.com/cuongtranba/kanna/commit/41d1d22ba68b76ff1a94ba57277e02da51fbe16e))
* **client:** add slash command filter and picker-open utils ([5ebb58c](https://github.com/cuongtranba/kanna/commit/5ebb58c3fc577b72e86a9f731ce78b5a3290c6dc))
* **client:** add slash commands store ([e7af522](https://github.com/cuongtranba/kanna/commit/e7af5220fae38fb21a42e4b05eb1611c4f3d38d1))
* **client:** add useSlashCommands hook ([fc213ed](https://github.com/cuongtranba/kanna/commit/fc213ede672168c702e76c8649816e40efc04f68))
* **client:** populate slash commands store from chat snapshot ([65c2510](https://github.com/cuongtranba/kanna/commit/65c2510ed50d7e36e2729e2bb68f26dd0615b790))
* **event-store:** record session_commands_loaded events ([4415aab](https://github.com/cuongtranba/kanna/commit/4415aab1eff13a92ba895c87f9f41e07c8b593d5))
* **events:** add session_commands_loaded turn event ([374e550](https://github.com/cuongtranba/kanna/commit/374e5506b63125921b0d81a27a7809c8854a5674))
* **import:** add Claude Code session record types ([f5e1f64](https://github.com/cuongtranba/kanna/commit/f5e1f64efccd605572813e0aef93b801c1b79eba))
* **import:** add Import button to sidebar header ([0759563](https://github.com/cuongtranba/kanna/commit/075956393c9d0a3345c7dc4e8f357007f0633d7b))
* **import:** add importClaudeSessions state hook ([5e7e491](https://github.com/cuongtranba/kanna/commit/5e7e4916b1132d49ba4cb14a06c51f98e48a7b1e))
* **import:** add sessions.importClaude WS command ([83219b1](https://github.com/cuongtranba/kanna/commit/83219b168908af49b3b22e3a75fab6f25ad71865))
* **import:** append new messages when source JSONL changes ([f9fe383](https://github.com/cuongtranba/kanna/commit/f9fe383f246e00576a03b3f1b2759c40cb4279be))
* **import:** handle sessions.importClaude over WebSocket ([52487bc](https://github.com/cuongtranba/kanna/commit/52487bcc8c522dd2fa35d5e5afb7d6ef86d39b15))
* **import:** map Claude session records to Kanna transcript entries ([00706a0](https://github.com/cuongtranba/kanna/commit/00706a0a557bd48708531fd1255eb467b986697e))
* **import:** orchestrate import with dedup and event emission ([f131f69](https://github.com/cuongtranba/kanna/commit/f131f69333870f7c18fd3e248b654f7b490032a3))
* **import:** parse Claude Code session JSONL files ([46b96bb](https://github.com/cuongtranba/kanna/commit/46b96bb94b9114628d2d88785678d586016abba4))
* **import:** scan ~/.claude/projects for session files ([c6e369f](https://github.com/cuongtranba/kanna/commit/c6e369f5ac88e744bf9147b1ebd64236d2a0d119))
* **import:** surface updated count in import result alert ([2529569](https://github.com/cuongtranba/kanna/commit/252956994b353786ffb80d708793936c294d79e6))
* **import:** track source file md5 on chats for change detection ([02ad85d](https://github.com/cuongtranba/kanna/commit/02ad85d48ac0bbfd95da0072f510e65c7acbb962))
* pm2 update reloader + swappable update strategy ([4a36d0b](https://github.com/cuongtranba/kanna/commit/4a36d0befb71bd07cb4fe86fed2a941003a5d02f))
* **pm2:** forward cloudflared token + password via scripts/pm2.env ([3c7a250](https://github.com/cuongtranba/kanna/commit/3c7a2506d394487f5666a07e42120ba2957fe569))
* **read-models:** expose slashCommands on ChatSnapshot ([2846ffb](https://github.com/cuongtranba/kanna/commit/2846ffb4c109f784b5e6727bff37ff3215dec218))
* support serving kanna from a subpath ([72ead70](https://github.com/cuongtranba/kanna/commit/72ead70599bfc99e7b1f4e5a4f9369eed570dd94))
* **tunnel:** cloudflare quick-tunnel auto-expose ([#3](https://github.com/cuongtranba/kanna/issues/3)) ([7a3d365](https://github.com/cuongtranba/kanna/commit/7a3d3653230a98131e30b7d765b3b3c73bd18348))
* **types:** add SlashCommand type and ChatSnapshot.slashCommands ([e432971](https://github.com/cuongtranba/kanna/commit/e4329711c371360bff5c29a29cb50498baa3a2f4))
* **user-message:** render steer icon left of bubble for mid-turn messages ([e251047](https://github.com/cuongtranba/kanna/commit/e251047ba5a1cb8541436c9865173b79cdf40e3e))


### Bug Fixes

* add chat auto-scroll setting ([d314796](https://github.com/cuongtranba/kanna/commit/d3147969201af2b6b5b323f9cfc3b21b670e6587))
* **agent:** pre-warm slash commands on chat subscribe ([4c4ee81](https://github.com/cuongtranba/kanna/commit/4c4ee81d007c9a1b87e3ba085c5bbca3b45b9637))
* **auto-continue:** detect rate-limit from stream result text ([29ae73c](https://github.com/cuongtranba/kanna/commit/29ae73cd35da5018d2d0e4af3a9a1c1ebbd7327a))
* **auto-continue:** parse minutes in rate-limit reset text ([bf0f33e](https://github.com/cuongtranba/kanna/commit/bf0f33e97ea9319343374a0f9ec336e6e9161377))
* avoid autofocus for existing chat history ([8a98fd5](https://github.com/cuongtranba/kanna/commit/8a98fd59c0590d489d7f0c9754578e66659fc763))
* **chat-ui:** align slash picker columns, prevent wrap ([0da17a1](https://github.com/cuongtranba/kanna/commit/0da17a15ceb1ee0a343033a983f0379a65430856))
* **chat-ui:** dismiss picker after accepting a command ([321823a](https://github.com/cuongtranba/kanna/commit/321823a66cd4a0eaa5c1eb6f0617fead2afd98ec))
* **chat-ui:** show full slash command name, responsive picker ([31f2aa5](https://github.com/cuongtranba/kanna/commit/31f2aa5fad120be039de2acadb19e72702b58a51))
* close mobile sidebar after chat selection ([b4b5c6f](https://github.com/cuongtranba/kanna/commit/b4b5c6fe10e3f7f4737369bbd52bf84924d6b418))
* **diff-store:** use main as default branch and support Git &lt; 2.38 ([c22f2a7](https://github.com/cuongtranba/kanna/commit/c22f2a796fd8253bf3a24652e6430c4198a44232))
* **import:** extract title from array-form user content ([026ac34](https://github.com/cuongtranba/kanna/commit/026ac34c2150dede9fabd30efc4be6e4214232bb))
* **import:** harden parser against stat errors and use symmetric timestamp sentinels ([18cd8d0](https://github.com/cuongtranba/kanna/commit/18cd8d0674f7b49fdd5f017cab12b2b8b853d7e9))
* keep chat switches pinned to latest message ([ad73460](https://github.com/cuongtranba/kanna/commit/ad73460990d3b0db932ea2f4c8fd16227ca05b2b))
* **pm2:** use ./bin/kanna shebang to bypass pm2 require-based fork wrapper ([13a6e0c](https://github.com/cuongtranba/kanna/commit/13a6e0c690f664ac23c2320de8f0e4362fca5d85))
* restore chat title fallback generation ([40bc694](https://github.com/cuongtranba/kanna/commit/40bc69461418462710b96b7a4e38582e9d2320c7))
* restore kanna client bundle build ([38dc79b](https://github.com/cuongtranba/kanna/commit/38dc79b5d3f7049c9d814ae2adc6793ce607a022))
* **sidebar:** allow touch scroll past project headers ([ecb97d8](https://github.com/cuongtranba/kanna/commit/ecb97d80ba4f1a637adecd3c33533032f0d3e8dd))
* stop forcing transcript autoscroll ([cc39984](https://github.com/cuongtranba/kanna/commit/cc39984f4b6ca6281b566bcfe6d7aa4ca48886a3))
* **terminal-manager:** prevent zsh-newuser-install dialog in tests ([ac22810](https://github.com/cuongtranba/kanna/commit/ac22810cc57f70124189f16c34a807c3f2d9a9ff))
* **tests:** use Object.defineProperty to override read-only globalThis props ([aea7eba](https://github.com/cuongtranba/kanna/commit/aea7eba77461bfc3225dd1f7cd99e8c7a5cf3520))
