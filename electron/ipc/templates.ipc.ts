import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import {
  createTemplate,
  duplicateTemplate,
  editTemplate,
  listTemplates,
  removeTemplate,
} from '../services/templates.service';
import type { createIpcRegistry } from './registry';

/**
 * Templates, and copying filled text to the clipboard (the page itself has no clipboard
 * permission). Nothing here sends anything.
 */
export function registerTemplatesIpc(
  registry: ReturnType<typeof createIpcRegistry>,
  db: Db,
  writeClipboard: (text: string) => void,
): void {
  registry.register(IPC_CHANNELS.templatesList, (query) => listTemplates(db, query));
  registry.register(IPC_CHANNELS.templatesCreate, (fields) => createTemplate(db, fields, new Date()));
  registry.register(IPC_CHANNELS.templatesUpdate, ({ id, template }) => editTemplate(db, id, template, new Date()));
  registry.register(IPC_CHANNELS.templatesDuplicate, (ref) => duplicateTemplate(db, ref, new Date()));
  registry.register(IPC_CHANNELS.templatesDelete, (ref) => removeTemplate(db, ref));
  registry.register(IPC_CHANNELS.clipboardWriteText, ({ text }) => {
    writeClipboard(text);
    return null;
  });
}
