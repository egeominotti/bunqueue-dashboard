import { Link, type LinkProps, useInRouterContext } from 'react-router-dom';

function toHref(to: LinkProps['to']): string {
  if (typeof to === 'string') return to;
  return `${to.pathname ?? ''}${to.search ?? ''}${to.hash ?? ''}`;
}

/**
 * Router-aware link that renders a React Router `<Link>` inside a `<Router>`
 * and gracefully falls back to a plain `<a>` in isolated routerless renders.
 */
export function SafeLink({
  to,
  children,
  replace,
  state,
  preventScrollReset,
  relative,
  reloadDocument,
  viewTransition,
  discover,
  ...rest
}: LinkProps) {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link
        to={to}
        replace={replace}
        state={state}
        preventScrollReset={preventScrollReset}
        relative={relative}
        reloadDocument={reloadDocument}
        viewTransition={viewTransition}
        discover={discover}
        {...rest}
      >
        {children}
      </Link>
    );
  }
  return (
    <a href={toHref(to)} {...rest}>
      {children}
    </a>
  );
}
