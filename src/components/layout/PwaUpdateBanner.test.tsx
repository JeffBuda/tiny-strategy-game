import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PwaUpdatePrompt } from '@/components/layout/PwaUpdateBanner';
import { AppUpdateGroupView } from '@/components/layout/drawer/AppUpdateGroup';
import { createPwaUpdateStore } from '@/lib/pwaUpdateStore';

describe('PWA update banner and AppUpdateGroupView', () => {
  it('shows PwaUpdatePrompt when an update is ready and supports Reload and Later', async () => {
    const user = userEvent.setup();
    const store = createPwaUpdateStore();
    const apply = vi.fn();

    const { rerender } = render(<PwaUpdatePrompt store={store} />);
    expect(screen.queryByTestId('pwa-update-banner')).not.toBeInTheDocument();

    store.markUpdateReady(apply);
    rerender(<PwaUpdatePrompt store={store} />);
    expect(screen.getByTestId('pwa-update-banner')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(apply).toHaveBeenCalledTimes(1);

    const store2 = createPwaUpdateStore();
    store2.markUpdateReady(vi.fn());
    rerender(<PwaUpdatePrompt store={store2} />);
    await user.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByTestId('pwa-update-banner')).not.toBeInTheDocument();
  });

  it('renders version facts, update ready button, and Version Picker link', async () => {
    const user = userEvent.setup();
    const onReload = vi.fn();
    const onForce = vi.fn();
    render(
      <AppUpdateGroupView
        version="2.1.0"
        install={{
          channel: 'dev',
          channelLabel: 'Development (main)',
          address: 'https://example.github.io/pwa-game-starter/dev/',
          openedAt: null,
          versionsUrl: '/pwa-game-starter/versions/',
        }}
        installedAt={1_700_000_000_000}
        checkedAt={1_700_000_100_000}
        updateReady
        canCheck
        checkState="idle"
        onCheck={vi.fn()}
        onReload={onReload}
        forceState="idle"
        onForceUpdate={onForce}
      />
    );

    expect(screen.getByText('v2.1.0')).toBeInTheDocument();
    expect(screen.getByTestId('version-picker-link')).toHaveAttribute(
      'href',
      '/pwa-game-starter/versions/'
    );
    await user.click(screen.getByRole('button', { name: 'Reload to update' }));
    expect(onReload).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Force UI Update (Preserve Save)' }));
    await user.click(screen.getByRole('button', { name: 'Force update' }));
    expect(onForce).toHaveBeenCalledTimes(1);
  });
});
