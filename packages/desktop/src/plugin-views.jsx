import React from 'react';
import { Button, IconButton } from '@/components/ui/form/Button';
import { Input, Textarea } from '@/components/ui/form/Field';
import { Switch } from '@/components/ui/form/Switch';
import { renderQuickCommands } from '../.data/quick-commands/render.mjs';
import { commandLabels } from './command-labels.mjs';
import '../.data/quick-commands/index.css';
import { session } from './data.mjs';

export function Commands() {
  const t = commandLabels(document.documentElement.lang);
  return (
    <div className="plugin-view-root">
      {renderQuickCommands({
        React,
        components: { Button, IconButton, Input, Switch, Textarea },
        t,
        commands: [
          { id: 'logs', name: t.logs, description: 'journalctl -u atlas -n 80', hostId: 'atlas' },
          { id: 'disk', name: t.disk, description: 'df -h /srv', hostId: null },
        ],
        terminals: [{ ...session, isActive: true }],
        hostChoices: [session],
        selectedId: session.id,
        query: '',
        followActive: true,
      })}
    </div>
  );
}
