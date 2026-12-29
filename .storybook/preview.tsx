import type { Decorator, Preview } from '@storybook/react';
import '../src/index.css';

const MOBILE_VIEWPORT = 'iphone15';

/** Phone frame: only the iPhone viewport gets the 430px column + iOS safe-area insets. */
const withPhoneFrame: Decorator = (Story, context) => {
  const viewport = context.globals.viewport as string | undefined;
  if (viewport && viewport !== MOBILE_VIEWPORT) return <Story />;
  return (
    <div
      style={{
        maxWidth: '430px',
        margin: '0 auto',
        minHeight: '100dvh',
        overflowX: 'hidden',
        paddingTop: 'env(safe-area-inset-top, 44px)',
        paddingBottom: 'env(safe-area-inset-bottom, 34px)',
        paddingLeft: 'env(safe-area-inset-left, 16px)',
        paddingRight: 'env(safe-area-inset-right, 16px)',
      }}
    >
      <Story />
    </div>
  );
};

const preview: Preview = {
  parameters: {
    viewport: {
      viewports: {
        [MOBILE_VIEWPORT]: {
          name: 'iPhone 15',
          styles: { width: '393px', height: '852px' },
          type: 'mobile',
        },
        desktop1440: {
          name: 'Desktop 1440x900',
          styles: { width: '1440px', height: '900px' },
          type: 'desktop',
        },
        desktop1280: {
          name: 'Desktop 1280x800',
          styles: { width: '1280px', height: '800px' },
          type: 'desktop',
        },
      },
      defaultViewport: MOBILE_VIEWPORT,
    },
    backgrounds: {
      default: 'dark',
      values: [{ name: 'dark', value: 'hsl(var(--background))' }],
    },
    layout: 'fullscreen',
    a11y: { manual: true },
  },
  initialGlobals: {
    viewport: MOBILE_VIEWPORT,
    viewportRotated: false,
  },
  decorators: [withPhoneFrame],
};

export default preview;
