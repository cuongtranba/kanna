---
target: c3-242
scope: block
base: c3-242#n14920@v1:sha256:c1e7503e4c2e6a7a183b1eb8a7f13f3ef2a09d6a46926f7578fe52b7f649db4a
---
| ref-ws-subscription | ref | Tools reuse router topics and commands instead of reading the store | must follow | upload\_attachment, read\_project\_file and the skill:// files are the documented exceptions (skill files are read from disk through nodeSkillFiles, which refuses symlinks and dot-dot paths, within the SDK limit of 512 files and 16 MiB per skill), and get\_chat reads an older page through the same store method chat.loadHistory calls; readOperation pages the transcript through getRecentMessagesPage and getMessagesPageBefore, the same store reads get\_chat paging uses, because the prompt carrying the operation's origin may be older than any snapshot window |
