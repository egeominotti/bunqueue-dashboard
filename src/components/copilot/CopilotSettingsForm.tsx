import type { CopilotConfig } from '@/components/dashboard/stores/copilotStore';
import { Field, Input, Select } from '@/components/ui/form';
import { PROVIDERS, providerById } from '@/lib/copilot/providers';

export function CopilotSettingsForm({
  config,
  customBaseValid,
  onChangeProvider,
  onChangeConfig,
}: {
  config: CopilotConfig;
  customBaseValid: boolean;
  onChangeProvider: (id: string) => void;
  onChangeConfig: (patch: Partial<CopilotConfig>) => void;
}) {
  const def = providerById(config.provider);

  return (
    <div className="space-y-3 border-b border-line bg-surface-2/50 px-4 py-3">
      <Field label="Provider">
        <Select
          name="copilot-provider"
          autoComplete="off"
          value={config.provider}
          onChange={(e) => onChangeProvider(e.target.value)}
        >
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
      {def?.id === 'custom' && (
        <Field label="Base URL" htmlFor="copilot-base-url">
          <Input
            id="copilot-base-url"
            name="copilot-base-url"
            value={config.baseURL}
            onChange={(e) => onChangeConfig({ baseURL: e.target.value })}
            placeholder="https://api.example.com/v1"
            autoComplete="off"
            inputMode="url"
            spellCheck={false}
          />
          {!customBaseValid && (
            <span className="text-xs text-warning">
              Enter a full http(s) endpoint without credentials, query, or fragment.
            </span>
          )}
        </Field>
      )}
      <Field label="Model" htmlFor="copilot-model">
        <Input
          id="copilot-model"
          name="copilot-model"
          list="copilot-models"
          value={config.model}
          onChange={(e) => onChangeConfig({ model: e.target.value })}
          placeholder="model id"
          autoComplete="off"
          spellCheck={false}
        />
        <datalist id="copilot-models">
          {(def?.models ?? []).map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </Field>
      <Field label="API key">
        <Input
          name="copilot-api-key"
          type="password"
          value={config.apiKey}
          onChange={(e) => onChangeConfig({ apiKey: e.target.value })}
          placeholder="your provider API key"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <p className="text-xs text-faint">
        Chat and tool results (live queue/job data) are sent directly from your browser to the
        provider you configure.
      </p>
      <p className="text-xs text-faint">
        Key stays in memory for this session only, never saved to disk.{' '}
        {def?.keyUrl && (
          <a
            href={def.keyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            Get a key
          </a>
        )}
      </p>
      {def && !def.browserDirect && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
          {def.note ?? 'This provider may block direct browser calls (CORS).'}
        </p>
      )}
    </div>
  );
}
