import type { Meta, StoryObj } from '@storybook/react-vite';
import { BattleScreen } from '@/components/screens/BattleScreen';
import { createInitialGameState } from '@/engine/gameStateMachine';

const meta: Meta<typeof BattleScreen> = {
  title: 'Screens/BattleScreen',
  component: BattleScreen,
};

export default meta;
type Story = StoryObj<typeof BattleScreen>;

export const Default: Story = {
  args: {
    state: createInitialGameState('storybook-battle'),
    showWipFeatures: false,
    onDispatch: () => undefined,
  },
};
