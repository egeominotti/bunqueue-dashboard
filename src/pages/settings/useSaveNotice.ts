import { useCallback, useEffect, useRef, useState } from 'react';

export type Notice = { ok: boolean; msg: string } | null;

const NOTICE_MS = 4000;

/** `Saved ✓`, or why the change lasts only for this browser session. */
export function persistenceNotice(
  verb: 'Saved' | 'Added',
  outcome: { persisted: boolean; error?: string }
): NonNullable<Notice> {
  return outcome.persisted
    ? { ok: true, msg: `${verb} ✓` }
    : {
        ok: false,
        msg: `${verb} for this session only — browser storage unavailable${outcome.error ? `: ${outcome.error}` : '.'}`,
      };
}

/** A short-lived Save notice, scoped to the profile it was raised for. */
export function useSaveNotice(activeProfileId: string) {
  const [noticeState, setNoticeState] = useState<{ profileId: string; notice: Notice } | null>(
    null
  );
  const mounted = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, []);

  const clearSaveNotice = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    if (mounted.current) setNoticeState(null);
  }, []);

  const showSaveNotice = useCallback(
    (notice: NonNullable<Notice>, profileId = activeProfileId) => {
      clearSaveNotice();
      setNoticeState({ profileId, notice });
      timer.current = setTimeout(() => {
        timer.current = null;
        if (mounted.current) {
          setNoticeState((prev) => (prev?.profileId === profileId ? null : prev));
        }
      }, NOTICE_MS);
    },
    [activeProfileId, clearSaveNotice]
  );

  const saveNotice = noticeState?.profileId === activeProfileId ? noticeState.notice : null;
  return { saveNotice, showSaveNotice, clearSaveNotice };
}
