import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getVisitorIdentity } from '../src/experiment/identity';

// jsdom lacks ResizeObserver / matchMedia (used by Recharts and the playback hook).
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  window.location.hash = '';
});

const go = async (hash: string) => {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
};

describe('identity persistence', () => {
  it('returns the same anonymous id across calls', () => {
    localStorage.clear();
    const a = getVisitorIdentity();
    expect(a.id).toMatch(/^zh-web-/);
    expect(getVisitorIdentity().id).toBe(a.id);
  });
});

describe('app smoke', () => {
  it('renders overview from the committed official run and navigates to every page', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /Recover faster/i })).toBeInTheDocument();
    // Deterministic: wait for the committed official run (500 units) to load, not a transient loading state.
    expect(await screen.findByText(/eligible official units · 1 run\(s\)/i)).toBeInTheDocument();
    expect(screen.getByText('500')).toBeInTheDocument();
    expect(screen.getAllByText(/Flagsmith not configured/i).length).toBeGreaterThan(0);

    for (const [hash, heading] of [
      ['#/lab', 'Incident Lab'],
      ['#/experiment', 'Experiment Center'],
      ['#/results', 'Results & Intelligence'],
      ['#/diagnostics', 'Activity & Diagnostics'],
      ['#/methodology', 'Methodology & About'],
    ] as const) {
      await go(hash);
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    }
  });

  it('runs an Explore incident and a counterfactual replay without Flagsmith', async () => {
    render(<App />);
    await go('#/lab');
    await screen.findByRole('heading', { level: 1, name: 'Incident Lab' });
    expect(screen.getByRole('tab', { name: 'Explore' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Inject incident/i }));
    // reduced motion → playback jumps to end
    expect(await screen.findByText(/Explore outcome/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Counterfactual replay/i }));
    expect(await screen.findByText(/Counterfactual \(same seed\)/i)).toBeInTheDocument();
    expect(screen.getAllByText(/never sent to Flagsmith/i).length).toBeGreaterThan(0);
  });
});
