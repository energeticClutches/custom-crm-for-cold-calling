import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Info, MoreVertical } from 'lucide-react';
import { AboutDialog } from './AboutDialog';
import { useToast } from '../components/ui';
import { api, errorMessage } from '../services/api';

/** App menu in the top bar: data folder and About. */
export function AppMenu() {
  const [open, setOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function openDataFolder() {
    setOpen(false);
    try {
      await api.app.openDataFolder();
    } catch (err) {
      toast.error('Could not open the data folder', errorMessage(err));
    }
  }

  const itemClass =
    'flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="App menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
      >
        <MoreVertical size={18} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1 w-52 rounded-md border border-slate-200 bg-surface p-1 shadow-lg">
          <button role="menuitem" type="button" className={itemClass} onClick={openDataFolder}>
            <FolderOpen size={16} aria-hidden="true" /> Open data folder
          </button>
          <button
            role="menuitem"
            type="button"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              setAboutOpen(true);
            }}
          >
            <Info size={16} aria-hidden="true" /> About AI Lead Desk
          </button>
        </div>
      )}
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
