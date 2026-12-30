export const backupScriptHeadings = {
  backups: {
    depth: 2,
    slug: "backups",
    text: "Backups",
  },
  backup: {
    depth: 3,
    slug: "backup",
    text: "Backup",
  },
  backupMakeExecutable: {
    depth: 4,
    slug: "backup-make-executable",
    text: "Make executable",
  },
  backupManualRun: {
    depth: 4,
    slug: "backup-manual-run",
    text: "Manual run",
  },
  backupAutomateCron: {
    depth: 4,
    slug: "backup-automate-cron",
    text: "Automate with cron job",
  },
  restore: {
    depth: 3,
    slug: "restore",
    text: "Restore",
  },
  restoreMakeExecutable: {
    depth: 4,
    slug: "restore-make-executable",
    text: "Make executable",
  },
  restoreManualRun: {
    depth: 4,
    slug: "restore-manual-run",
    text: "Manual run",
  },
} as const;

export const conditionalBackupScriptHeadings = {
  postgres: {
    pgRestore: {
      depth: 3,
      slug: "pg-restore",
      text: "pg-restore",
    },
    pgRestoreMakeExecutable: {
      depth: 4,
      slug: "pg-restore-make-executable",
      text: "Make executable",
    },
    pgRestoreManualRun: {
      depth: 4,
      slug: "pg-restore-manual-run",
      text: "Manual run",
    },
    pgRestoreDryRun: {
      depth: 4,
      slug: "pg-restore-dry-run",
      text: "Dry run",
    },
  },
} as const;

type BackupScriptFeatures = {
  postgres?: boolean;
};

export function getBackupScriptHeadings(features: BackupScriptFeatures = {}) {
  return [
    ...Object.values(backupScriptHeadings),
    ...(features.postgres ? Object.values(conditionalBackupScriptHeadings.postgres) : []),
  ];
}
