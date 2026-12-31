import type { Meta, StoryObj } from '@storybook/react-vite';
import { MapEditorScreen } from '@/components/editor/MapEditorScreen';
import { createStarterCustomMap } from '@/game/tacticsAdapter';

const meta: Meta<typeof MapEditorScreen> = {
  title: 'Screens/MapEditorScreen',
  component: MapEditorScreen,
};

export default meta;
type Story = StoryObj<typeof MapEditorScreen>;

export const Default: Story = {
  args: {
    themeId: 'us-forces',
    initialMap: createStarterCustomMap('storybook-map', { name: 'Island Outpost' }),
    onPlayCustomMap: () => undefined,
    onClose: () => undefined,
  },
};
