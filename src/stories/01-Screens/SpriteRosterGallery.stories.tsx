import type { Meta, StoryObj } from '@storybook/react-vite';
import { SpriteRosterGallery } from '@/components/battle/SpriteRosterGallery';

const meta: Meta<typeof SpriteRosterGallery> = {
  title: 'Screens/SpriteRosterGallery',
  component: SpriteRosterGallery,
};

export default meta;
type Story = StoryObj<typeof SpriteRosterGallery>;

export const Default: Story = {
  args: {},
};
