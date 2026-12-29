import type { Meta, StoryObj } from '@storybook/react';
import { HelloWorldScreen } from '@/components/screens/HelloWorldScreen';
import { createInitialGameState } from '@/engine/gameStateMachine';
import { noop } from '@/lib/noop';

const meta: Meta<typeof HelloWorldScreen> = {
  title: 'Screens/HelloWorldScreen',
  component: HelloWorldScreen,
};

export default meta;

export const Default: StoryObj<typeof HelloWorldScreen> = {
  args: {
    state: {
      ...createInitialGameState('story-seed'),
      counter: 12,
      lastRoll: 73,
      elapsedSeconds: 45,
      debugCommandsRun: 3,
    },
    showWipFeatures: false,
    onDispatch: noop,
    onEmitDebugLog: noop,
    onEmitConsoleWarn: noop,
    onEmitConsoleError: noop,
  },
};

export const WithWipFeatures: StoryObj<typeof HelloWorldScreen> = {
  args: {
    ...Default.args,
    showWipFeatures: true,
  },
};
