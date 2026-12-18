# Release notes: Domains

PRs #126 to #131 and the phase E release check. The design is `docs/product/domains-architecture-spec-v1.md`, and the full guide is the wiki's [Domains](../wiki/Domains.md) page.

## What's new

- **Domains.** A Domain groups preparations into a learning area, such as an ADF skill and a certification. Make them on the new **Domains** screen (from My Preparations). Nothing is grouped for you: every preparation stays standalone until you put it in a Domain.
- **Choose a Domain to learn in it.** The header picker lists your Domains with their preparations. In a Domain, its roadmaps, guides, scenarios, labs and Say-it answers keep their own progress, apart from its preparations'. A Domain has its own Home and a **Say-it answers** screen. It has no question bank, mocks or readiness, and nothing is added up across its preparations.
- **A certification can read a guide.** Guides used to attach only to skills, so a certification such as CCDAK or the Databricks exams had no guide, scenarios or lab of its own. Now a Domain pins guides, and a certification in that Domain reads them.
- **Each preparation has its own progress on a shared roadmap.** A roadmap is one definition that several preparations, or a Domain, can start separately. Each keeps its own progress, notes, demonstrations and plan sheets. Shared edits say who else uses the roadmap, and a change someone made in the meantime is refused rather than overwritten.
- **Retire instead of delete.** A roadmap or topic can be retired: it is kept, read-only, and leaves your lists and schedules until you restore it. Deleting one that holds work asks you to type its name, and offers Retire instead.
- **Deleting a preparation** first shows what will be deleted, and offers Archive instead.
- **Mark a guide chapter read**, per preparation or Domain. It is a note for you, never evidence.

## What happens the first time you start it

1. Before anything changes, your database is copied to `backend/data/backups/pre-domains-pins-v1-<date and time>.db`.
2. The new tables are added.
3. Your data is moved into the new shape, once:
   - each preparation's attached guides become its pins;
   - each roadmap you had linked to a preparation becomes available there and is started there, with its progress, notes and plan sheets;
   - nothing is put in a Domain.

This was rehearsed on a copy of your own database on 2026-12-10: every table and row came through, the integrity checks passed, and every preparation's roadmaps, Workspace and Evidence opened. Your database was not changed by the rehearsal.

The old tables and columns the move replaced are kept, unused, until a later clean-up release.

## If something goes wrong: going back

There is no undo inside the app, so going back means restoring the backup:

1. Stop PrepBench.
2. Move `exam_simulator.db`, `exam_simulator.db-wal` and `exam_simulator.db-shm` out of `backend/data/`, to somewhere safe.
3. Copy the **first** backup this upgrade took, `backend/data/backups/pre-domains-pins-v1-<date and time>.db`, to `backend/data/exam_simulator.db` (the time is UTC). If there are several with that name, take the earliest one from this upgrade: the one taken the first time you started the new release. A later one was taken after a start that failed and may already hold part of its changes, so restoring it can bring the problem back. If you restored once before and upgraded again, this upgrade's first backup is the earliest dated after that restore. If you can't tell which one it is, stop and restore nothing until you know.

   A later upgrade takes backups of its own, named after its own first step (for Domain Home's release, `pre-domains-order-v1-<date and time>.db`): to undo only that upgrade, restore that upgrade's first backup instead, by the same rule. Never restore a backup named after another step: an older one undoes the upgrades since too.
4. Start the release you had before that upgrade (for this one, the `main` branch before PR #126).

This upgrade's first backup is your database from before the upgrade, so anything you did after upgrading is not in it. A later backup of the same name is not that: it was taken after a failed start. Keep the files you moved aside in step 2 until you're sure you don't need them. The backup is kept until you delete it.
