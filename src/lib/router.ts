import { useEffect, useState } from 'react';

export const ROUTES = ['overview', 'lab', 'experiment', 'results', 'diagnostics', 'methodology'] as const;
export type Route = (typeof ROUTES)[number];

function parse(): Route {
  const h = window.location.hash.replace(/^#\/?/, '') as Route;
  return (ROUTES as readonly string[]).includes(h) ? h : 'overview';
}

export function useRoute(): Route {
  const [r, setR] = useState<Route>(parse);
  useEffect(() => {
    const on = () => {
      setR(parse());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

export const href = (r: Route) => `#/${r === 'overview' ? '' : r}`;
