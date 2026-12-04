import React from 'react';
import { AppShell } from './app/AppShell';
import { AppProviders } from './app/providers';
import { AppRouter } from './app/router';

export const App: React.FC = () => {
  return (
    <AppProviders>
      <AppShell>
        <AppRouter />
      </AppShell>
    </AppProviders>
  );
};

export default App;
