import type { BulkJobBody } from '@/lib/bq';
import type { CloneJobState } from '@/lib/cloneJob';
import { opaqueHttpIdError } from '@/lib/upstreamPaths';
import { parseJobData } from './data';
import {
  addJobCloneDefaults,
  MAX_DELAY_MS,
  numberString,
  parseAddJobNumbers,
  queueNameError,
  resolveBackoff,
  resolveDedupOptions,
} from './options';
import {
  cloneKeepJobsDefaults,
  parseBackoffJitter,
  resolveKeepJobsPair,
  resolveRepeatSubmission,
} from './retentionOptions';

export interface AddJobFormValues {
  queue: string;
  name: string;
  dataText: string;
  count: string;
  priority: string;
  weight: string;
  delay: string;
  runAt: string;
  maxAttempts: string;
  backoff: string;
  backoffMaxDelay: string;
  backoffJitter: string;
  timeout: string;
  ttl: string;
  jobId: string;
  removeOnComplete: boolean;
  removeOnFail: boolean;
  keepCompleteCount: string;
  keepCompleteAge: string;
  keepCompleteLimit?: string;
  keepFailCount: string;
  keepFailAge: string;
  keepFailLimit?: string;
  durable: boolean;
  lifo: boolean;
  backoffType: '' | 'fixed' | 'exponential' | (string & {});
  tags: string;
  groupId: string;
  groupMaxSize: string;
  stallTimeout: string;
  stackTraceLimit: string;
  dependsOn: string;
  uniqueKey: string;
  dedupTtl: string;
  dedupExtend: boolean;
  dedupReplace: boolean;
  dedupKeepLastIfActive: boolean;
  repeatEvery: string;
  repeatPattern: string;
  repeatLimit: string;
  repeatTz: string;
  repeatStartDate: string;
  repeatEndDate: string;
  repeatImmediately: boolean;
  repeatText: string;
}

export type SetAddJobValue = <K extends keyof AddJobFormValues>(
  key: K,
  value: AddJobFormValues[K]
) => void;

export function initialAddJobValues(
  clone?: CloneJobState['clone'],
  initialQueue?: string
): AddJobFormValues {
  const options = clone?.options ?? {};
  const defaults = addJobCloneDefaults(options);
  const embeddedBackoff = typeof options.backoff === 'object' ? options.backoff : undefined;
  const backoffConfig = options.backoffConfig ?? embeddedBackoff;
  const keepComplete = cloneKeepJobsDefaults(options.removeOnComplete);
  const keepFail = cloneKeepJobsDefaults(options.removeOnFail);
  return {
    queue: clone ? clone.queue : (initialQueue ?? ''),
    name: clone?.name ?? 'default',
    dataText: clone?.dataText ?? '{\n  "hello": "world"\n}',
    count: '1',
    priority: numberString(options.priority),
    weight: numberString(options.weight),
    delay: '',
    runAt: '',
    maxAttempts: numberString(options.maxAttempts),
    backoff: defaults.backoff,
    backoffMaxDelay: numberString(backoffConfig?.maxDelay),
    backoffJitter: numberString(backoffConfig?.jitter),
    timeout: numberString(options.timeout),
    ttl: defaults.ttl,
    jobId: '',
    removeOnComplete: keepComplete.remove,
    removeOnFail: keepFail.remove,
    keepCompleteCount: keepComplete.count,
    keepCompleteAge: keepComplete.age,
    keepCompleteLimit: keepComplete.limit,
    keepFailCount: keepFail.count,
    keepFailAge: keepFail.age,
    keepFailLimit: keepFail.limit,
    durable: options.durable === true,
    lifo: options.lifo === true,
    backoffType: defaults.backoffType,
    tags: defaults.tags,
    groupId: defaults.groupId,
    groupMaxSize: '',
    stallTimeout: numberString(options.stallTimeout),
    stackTraceLimit: numberString(options.stackTraceLimit),
    dependsOn: '',
    uniqueKey: '',
    dedupTtl: numberString(options.dedup?.ttl),
    dedupExtend: options.dedup?.extend ?? false,
    dedupReplace: options.dedup?.replace ?? false,
    dedupKeepLastIfActive: options.dedup?.keepLastIfActive ?? false,
    repeatEvery: '',
    repeatPattern: '',
    repeatLimit: '',
    repeatTz: '',
    repeatStartDate: '',
    repeatEndDate: '',
    repeatImmediately: false,
    repeatText: '',
  };
}

type BuildResult =
  | { ok: true; target: string; body: BulkJobBody; count: number }
  | { ok: false; msg: string; field: 'data' | 'result' };

export function buildAddJobSubmission(values: AddJobFormValues, now = Date.now()): BuildResult {
  const target = values.queue.trim();
  const invalidQueue = queueNameError(target);
  if (invalidQueue) return failure(invalidQueue);

  const jobName = values.name.trim();
  if (!jobName || jobName.length > 256) {
    return failure('Job name must be a non-empty string of at most 256 characters');
  }
  const parsedData = parseJobData(values.dataText);
  if (!parsedData.ok) {
    return {
      ok: false,
      msg: parsedData.msg,
      field: parsedData.kind === 'json' ? 'data' : 'result',
    };
  }

  const groupId = values.groupId.trim();
  if (groupId.length > 256 || groupId.includes('\0')) {
    return failure('Group ID must contain 1–256 characters and no NUL');
  }
  const numeric = parseAddJobNumbers(
    {
      priority: values.priority,
      weight: values.weight,
      delay: values.runAt.trim() ? '' : values.delay,
      maxAttempts: values.maxAttempts,
      backoff: values.backoff,
      backoffMaxDelay: values.backoffMaxDelay,
      timeout: values.timeout,
      ttl: values.ttl,
      groupMaxSize: values.groupMaxSize,
      stallTimeout: values.stallTimeout,
      stackTraceLimit: values.stackTraceLimit,
      dedupTtl: values.dedupTtl,
    },
    Boolean(groupId)
  );
  if (!numeric.ok) return failure(numeric.msg);
  if (numeric.options.groupMaxSize !== undefined && !groupId) {
    return failure('Group max size requires a Group ID');
  }

  let effectiveDelay = numeric.options.delay;
  if (values.runAt.trim()) {
    const targetMs = new Date(values.runAt).getTime();
    if (!Number.isFinite(targetMs)) return failure('Run at is not a valid date/time');
    effectiveDelay = Math.max(0, targetMs - now);
    if (effectiveDelay > MAX_DELAY_MS) {
      return failure('Run at must be within the next 365 days');
    }
  }
  const jitter = parseBackoffJitter(values.backoffJitter);
  if (!jitter.ok) return failure(jitter.msg);
  const backoff = resolveBackoff(
    numeric.options.backoff,
    values.backoffType,
    numeric.options.backoffMaxDelay,
    jitter.jitter
  );
  if (!backoff.ok) return failure(backoff.msg);
  const keep = resolveKeepJobsPair(values);
  if (!keep.ok) return failure(keep.msg);

  const tags = commaList(values.tags);
  const dependencies = commaList(values.dependsOn);
  const requestedJobId = values.jobId.trim();
  if (requestedJobId) {
    const idError = opaqueHttpIdError(requestedJobId);
    if (idError) return failure(`Job ID: ${idError}`);
  }
  for (const dependency of dependencies) {
    const idError = opaqueHttpIdError(dependency);
    if (idError) return failure(`Dependency ID "${dependency}": ${idError}`);
  }

  const repeat = resolveRepeatSubmission(
    {
      every: values.repeatEvery,
      pattern: values.repeatPattern,
      limit: values.repeatLimit,
      tz: values.repeatTz,
      startDate: values.repeatStartDate,
      endDate: values.repeatEndDate,
      immediately: values.repeatImmediately,
    },
    values.repeatText
  );
  if (!repeat.ok) return failure(repeat.msg);
  if (repeat.repeat) {
    if (requestedJobId) return failure('Repeat jobs cannot use Custom job ID; use repeat.jobId');
    if (dependencies.length) return failure('Repeat jobs cannot participate in Depends on');
  }

  const uniqueKey = values.uniqueKey.trim();
  const dedup = resolveDedupOptions(
    numeric.options.dedupTtl,
    values.dedupExtend,
    values.dedupReplace,
    uniqueKey,
    values.dedupKeepLastIfActive
  );
  if (!dedup.ok) return failure(dedup.msg);

  const count = Number(values.count);
  if (!Number.isSafeInteger(count) || count < 1 || count > 10000) {
    return failure('Count must be a whole number from 1 to 10000');
  }
  return {
    ok: true,
    target,
    count,
    body: {
      name: jobName,
      data: parsedData.data,
      priority: numeric.options.priority,
      weight: numeric.options.weight,
      delay: effectiveDelay,
      maxAttempts: numeric.options.maxAttempts,
      backoff: backoff.backoff,
      timeout: numeric.options.timeout,
      ttl: numeric.options.ttl,
      jobId: requestedJobId || undefined,
      removeOnComplete: keep.complete,
      removeOnFail: keep.fail,
      durable: values.durable || undefined,
      lifo: values.lifo || undefined,
      tags: tags.length ? tags : undefined,
      groupId: groupId || undefined,
      groupMaxSize: numeric.options.groupMaxSize,
      stallTimeout: numeric.options.stallTimeout,
      stackTraceLimit: numeric.options.stackTraceLimit,
      dependsOn: dependencies.length ? dependencies : undefined,
      uniqueKey: uniqueKey || undefined,
      dedup: dedup.dedup,
      repeat: repeat.repeat,
    },
  };
}

const failure = (msg: string): BuildResult => ({ ok: false, msg, field: 'result' });
const commaList = (text: string): string[] =>
  text
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
