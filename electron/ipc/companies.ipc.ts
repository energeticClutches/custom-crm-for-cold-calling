import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import {
  companyOptions,
  createCompany,
  getCompanyDetail,
  listCompanies,
  setCompanyArchived,
  updateCompany,
} from '../services/companies.service';
import type { createIpcRegistry } from './registry';

export function registerCompaniesIpc(registry: ReturnType<typeof createIpcRegistry>, db: Db): void {
  registry.register(IPC_CHANNELS.companiesList, (query) => listCompanies(db, query));
  registry.register(IPC_CHANNELS.companiesOptions, () => companyOptions(db));
  registry.register(IPC_CHANNELS.companiesGet, ({ id }) => getCompanyDetail(db, id));
  registry.register(IPC_CHANNELS.companiesCreate, (input) => createCompany(db, input));
  registry.register(IPC_CHANNELS.companiesUpdate, ({ id, company }) => updateCompany(db, id, company));
  registry.register(IPC_CHANNELS.companiesSetArchived, ({ id, archived }) => {
    setCompanyArchived(db, id, archived);
    return null;
  });
}
