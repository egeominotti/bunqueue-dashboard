import type { BackupAvailability } from '../domain/backupAvailability';

/** Calm guidance for the two expected backup states (see `classifyBackupErrors`). */
export function BackupSetupNotice({ availability }: { availability: BackupAvailability }) {
  return (
    <div role="status" className="border-b border-line px-4 py-3 text-xs text-muted">
      {availability.kind === 'not-configured' ? (
        <>
          <p className="font-semibold text-fg">S3 backups are not set up on this server yet.</p>
          <p className="mt-1">
            Missing: <code className="text-cyan">{availability.missing.join(', ')}</code>. Fill in
            Connection Settings above, press <strong>Apply configuration</strong>, then restart
            Bunqueue from Control › Server.
          </p>
        </>
      ) : (
        <>
          <p className="font-semibold text-fg">
            This dashboard is attached to a Bunqueue it does not manage.
          </p>
          <p className="mt-1">
            Live backups run the Bunqueue backup CLI next to a broker this dashboard starts. Copy
            the server environment above into your own supervisor (Docker, Kubernetes, systemd)
            instead.
          </p>
        </>
      )}
    </div>
  );
}
