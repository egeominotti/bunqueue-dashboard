import { Field, Input } from '@/components/ui/form';
import type { ServerConfig } from '@/lib/bqTypes';
import { dependencies } from '../../../../package.json';
import { EnvVarsEditor } from './EnvVarsEditor';

export function ConfigFormFields({
  value,
  httpPortText,
  tcpPortText,
  envKey,
  busy,
  onPatch,
  onPortChange,
}: {
  value: ServerConfig;
  httpPortText: string;
  tcpPortText: string;
  envKey: string | number;
  busy: boolean;
  onPatch: (patch: Partial<ServerConfig>) => void;
  onPortChange: (field: 'httpPort' | 'tcpPort', text: string) => void;
}) {
  return (
    <>
      <Field
        label="Command"
        hint={`The exact command the agent runs to launch bunqueue. It receives HTTP_PORT and TCP_PORT; BUNQUEUE_DATA_PATH is injected only for SQLite and removed in non-SQLite modes. The default resolves Bunqueue ${dependencies.bunqueue} with bunx; offline installs can point at a local entry.`}
      >
        <Input
          name="server-command"
          autoComplete="off"
          spellCheck={false}
          value={value.command}
          disabled={busy}
          onChange={(e) => onPatch({ command: e.target.value })}
          placeholder={`bunx bunqueue@${dependencies.bunqueue} start`}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="HTTP port" hint="Dashboard API + SSE.">
          <Input
            name="server-http-port"
            autoComplete="off"
            type="number"
            min={1}
            max={65535}
            value={httpPortText}
            disabled={busy}
            onChange={(e) => onPortChange('httpPort', e.target.value)}
          />
        </Field>
        <Field label="TCP port" hint="Binary protocol. Must differ from HTTP.">
          <Input
            name="server-tcp-port"
            autoComplete="off"
            type="number"
            min={1}
            max={65535}
            value={tcpPortText}
            disabled={busy}
            onChange={(e) => onPortChange('tcpPort', e.target.value)}
          />
        </Field>
      </div>
      <Field
        label="Data path"
        hint="Durable SQLite path for the managed broker and Workflow Engine, relative to the agent's working directory. In PostgreSQL mode the agent keeps it for Workflow state but does not pass it to the broker."
      >
        <Input
          name="server-data-path"
          autoComplete="off"
          spellCheck={false}
          value={value.dataPath}
          disabled={busy}
          onChange={(e) => onPatch({ dataPath: e.target.value })}
        />
      </Field>
      <Field
        label="Environment variables"
        hint="Injected on start. Includes Bunqueue 2.9.23 completed-history controls: BUNQUEUE_MAX_COMPLETED_JOBS bounds hot memory, while BUNQUEUE_COMPLETED_RETENTION_MS opts into durable age-based expiry. Memory and PostgreSQL modes remove inherited SQLite path aliases. Applies on the next restart."
      >
        <EnvVarsEditor
          key={envKey}
          value={value.extraEnv ?? {}}
          onChange={(extraEnv) => onPatch({ extraEnv })}
          disabled={busy}
        />
      </Field>
    </>
  );
}
