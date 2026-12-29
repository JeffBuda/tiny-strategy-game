import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { ConfirmAction } from '@/components/elements/ConfirmAction';
import { FactList } from '@/components/elements/FactList';
import { InputControls } from '@/components/elements/InputControlsNamespace';
import { ProgressMeter } from '@/components/elements/ProgressMeter';
import { StatTiles } from '@/components/elements/StatTiles';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { noop } from '@/lib/noop';

function ElementalShowcase() {
  const [checked, setChecked] = useState(true);
  const [selectValue, setSelectValue] = useState('all');
  const [text, setText] = useState('help');

  return (
    <div className="space-y-5 bg-background p-4 text-foreground">
      <div className="flex flex-wrap gap-2">
        <ActionButton variant="default" onClick={noop}>
          Primary
        </ActionButton>
        <ActionButton variant="secondary" onClick={noop}>
          Secondary
        </ActionButton>
        <ActionButton variant="outline" onClick={noop}>
          Outline
        </ActionButton>
        <ActionButton variant="ghost" onClick={noop}>
          Ghost
        </ActionButton>
        <ActionButton variant="destructive" onClick={noop}>
          Destructive
        </ActionButton>
      </div>

      <div className="flex flex-wrap gap-2">
        <StatusBadge tone="neutral">Neutral</StatusBadge>
        <StatusBadge tone="action">Action</StatusBadge>
        <StatusBadge tone="success">Success</StatusBadge>
        <StatusBadge tone="caution">Caution</StatusBadge>
        <StatusBadge tone="danger">Danger</StatusBadge>
      </div>

      <ProgressMeter value={65} max={100} label="Sample Progress" />

      <StatTiles
        ariaLabel="Sample metrics"
        items={[
          { label: 'Counter', value: '42' },
          { label: 'Seed', value: 'demo-1' },
          { label: 'Elapsed', value: '120s' },
        ]}
      />

      <FactList
        ariaLabel="Build facts"
        facts={[
          { label: 'Version', value: 'v1.0.0' },
          { label: 'Channel', value: 'Evergreen' },
        ]}
      />

      <InputControls.ToggleSwitch checked={checked} onChange={setChecked} label="Sample Toggle" />
      <InputControls.SelectField
        ariaLabel="Sample filter"
        value={selectValue}
        onChange={setSelectValue}
        options={[
          { value: 'all', label: 'All items' },
          { value: 'active', label: 'Active only' },
        ]}
      />
      <InputControls.TextField
        ariaLabel="Sample text input"
        value={text}
        onChange={setText}
        placeholder="Type command"
      />

      <ConfirmAction
        label="Confirm Destructive Action"
        title="Confirm action?"
        description="Demonstrates two-step confirmation via ModalSheet."
        confirmLabel="Confirm"
        onConfirm={noop}
      />
    </div>
  );
}

const meta: Meta<typeof ElementalShowcase> = {
  title: 'Elemental UI/Primitives',
  component: ElementalShowcase,
};

export default meta;

export const Default: StoryObj<typeof ElementalShowcase> = {};
