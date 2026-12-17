import { SafeLink } from './SafeLink';

/**
 * Empty-broker message. Bunqueue creates a queue on its first job, so a new
 * install has none: the message says so and links to the screen that adds one.
 */
export function NoQueuesYet() {
  return (
    <>
      No queues yet. A queue appears when its first job is added.{' '}
      <SafeLink
        to="/add-job"
        className="rounded-sm font-semibold text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Add a job
      </SafeLink>
    </>
  );
}
