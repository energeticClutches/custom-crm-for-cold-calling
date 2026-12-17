import { useState } from 'react';
import { Button, Card, ErrorState, LoadingState, useToast } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';
import { AppInfoList } from './AppInfoList';
import { BackupCard } from './BackupCard';
import { DataCard } from './DataCard';
import { ListsCards } from './ListsCards';
import { PreferencesCards } from './PreferencesCards';

export function SettingsPage() {
  const settings = useAsync(api.settings.getAll);
  const lists = useAsync(api.settings.getLists);
  const toast = useToast();
  const [opening, setOpening] = useState(false);

  function reload() {
    settings.reload();
    lists.reload();
  }

  async function openDataFolder() {
    setOpening(true);
    try {
      await api.app.openDataFolder();
    } catch (err) {
      toast.error('Folder not opened', errorMessage(err));
    } finally {
      setOpening(false);
    }
  }

  const error = settings.error ?? lists.error;
  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <ErrorState message={error} action={<Button onClick={reload}>Try again</Button>} />
      ) : !settings.data || !lists.data ? (
        <LoadingState />
      ) : (
        <>
          <PreferencesCards settings={settings.data} onChanged={reload} />
          <ListsCards lists={lists.data} onChanged={reload} />
        </>
      )}

      <BackupCard />

      <DataCard />

      <Card
        title="Application"
        description="Where your data is stored and what this build contains."
        actions={
          <Button variant="secondary" size="sm" loading={opening} onClick={() => void openDataFolder()}>
            Open data folder
          </Button>
        }
      >
        <AppInfoList />
      </Card>
    </div>
  );
}
